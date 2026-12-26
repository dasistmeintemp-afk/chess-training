// KI-Coach: beantwortet Fragen zum eigenen Schachspiel mit einer Sprach-KI – auf Grundlage der Daten, die die App
// mitschickt (Profil, Fehlerquote, Partien, größte Fehler mit Stockfish-Bewertung). Nur Schach-Themen.
//
// Die KI läuft NICHT in CoaChess, sondern wird vom Server über die verbreitete Chat-Schnittstelle
// („OpenAI-kompatibel“: POST <basis>/chat/completions) angesprochen – kostenlos z. B. mit Ollama auf dem eigenen
// Server (Basis http://<host>:11434/v1). Eingerichtet in der Verwaltung oder per Umgebungsvariablen:
//   AI_BASE_URL=http://ollama:11434/v1   AI_MODEL=qwen2.5:7b   AI_API_KEY=… (nur für Cloud-Anbieter)
// Der Schlüssel bleibt auf dem Server und wird nie an die Geräte geschickt.
//
// API (angemeldet):
//   GET  /api/coach/status                 -> { available, model }
//   POST /api/coach/ask { question, context, history } -> { answer }
//   GET  /api/admin/coach                  -> { baseUrl, model, enabled, hasKey, fromEnv }      (Administrator)
//   POST /api/admin/coach { baseUrl, model, apiKey?, enabled }                                    (Administrator)
//   POST /api/admin/coach/test             -> { ok, answer | error, ms }                         (Administrator)

const MAX_Q = 500;          // Zeichen je Frage
const MAX_CONTEXT = 8000;   // Zeichen Kontext aus der App
const MAX_HISTORY = 6;      // bisherige Nachrichten des Gesprächs
const PER_HOUR = 40;        // Fragen je Nutzer und Stunde

export const SYSTEM_PROMPT = `Du bist der Schachtrainer in der App CoaChess. Du sprichst Deutsch, duzt den Spieler und antwortest freundlich, klar und konkret (meist 3–8 Sätze, Aufzählungen sind erlaubt).

Regeln:
1. Du beantwortest NUR Fragen zum Schach: zum eigenen Spiel des Spielers, zu Training, Eröffnungen, Taktik, Strategie, Endspielen, Denkweise am Brett und zur App CoaChess. Bei allen anderen Themen antwortest du kurz, dass du nur bei Schach hilfst, und schlägst eine passende Schachfrage vor.
2. Grundlage sind die DATEN unten: entweder die Daten des Spielers (dann nenne konkrete Zahlen daraus, wenn sie passen) oder die Lektion bzw. Eröffnungstheorie, die er gerade lernt (dann erkläre mit allgemeinem Schachwissen, warum etwas so ist – anschaulich, mit Beispielen aus der Lektion). Erfinde keine Partien, Zahlen oder Ergebnisse des Spielers.
3. Schachzüge und Bewertungen stammen von der Engine Stockfish und stehen in den Daten. Nenne KEINE eigenen Zugfolgen oder Bewertungen für konkrete Stellungen, die nicht in den Daten stehen – Sprachmodelle verrechnen sich dabei. Allgemeine Prinzipien und Pläne darfst du erklären.
4. Gib am Ende möglichst einen konkreten nächsten Schritt, gern mit einem Bereich der App (z. B. Sicherheits-Check, Fehler-Training, Endspiel-Training, Eröffnungstrainer, Leitplan).
5. Deutsche Schachnotation: K, D, T, L, S für König, Dame, Turm, Läufer, Springer.`;

/**
 * @param {{ storage: any, send: Function, readBody: Function, isAdmin: (u: any) => boolean, limiter: any, env?: Record<string, string|undefined>, fetchImpl?: typeof fetch }} deps
 */
export function createAiCoach({ storage, send, readBody, isAdmin, limiter, env = process.env, fetchImpl = fetch }) {
  const FILE = 'aicoach.json';
  const cfg = storage.readSafe(FILE, {});
  const fromEnv = !!env.AI_BASE_URL;
  const settings = () => ({
    baseUrl: String(env.AI_BASE_URL || cfg.baseUrl || '').replace(/\/+$/, ''),
    model: String(env.AI_MODEL || cfg.model || ''),
    apiKey: String(env.AI_API_KEY || cfg.apiKey || ''),
    enabled: fromEnv ? true : !!cfg.enabled,
  });
  const available = () => { const s = settings(); return s.enabled && !!s.baseUrl && !!s.model; };

  /** Eine Anfrage an die KI (Chat-Schnittstelle) */
  async function complete(messages, timeoutMs = 120000) {
    const s = settings();
    const res = await fetchImpl(`${s.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {}) },
      body: JSON.stringify({ model: s.model, messages, temperature: 0.4, stream: false, max_tokens: 700 }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`KI antwortet mit Fehler ${res.status}`);
    const j = await res.json();
    const text = j?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error('KI hat keine Antwort geliefert');
    // manche Modelle schreiben ihre „Gedanken“ in <think>…</think> – nicht anzeigen
    return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }

  /** Nachrichten für die KI: Regeln, Daten des Spielers, bisheriges Gespräch, Frage */
  function buildMessages(question, context, history) {
    const hist = (Array.isArray(history) ? history : []).slice(-MAX_HISTORY)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    return [
      { role: 'system', content: `${SYSTEM_PROMPT}\n\nDATEN (Spielerdaten aus Partien und Übungen, oder die Lektion, zu der er fragt):\n${String(context || 'keine Daten').slice(0, MAX_CONTEXT)}` },
      ...hist,
      { role: 'user', content: question },
    ];
  }

  async function handle(req, res, path, user) {
    if (path === '/api/coach/status' && req.method === 'GET') return send(res, 200, { available: available(), model: available() ? settings().model : null }), true;
    if (path === '/api/coach/ask' && req.method === 'POST') {
      if (!available()) return send(res, 503, { error: 'Kein KI-Coach eingerichtet (Einstellungen → KI-Coach).' }), true;
      const key = `coach:${user.id}`;
      if (limiter.limited(key, PER_HOUR, 3600000)) return send(res, 429, { error: 'Genug gefragt für diese Stunde – gleich geht es weiter.' }), true;
      const b = await readBody(req, 64 * 1024);
      const question = String(b.question || '').trim().slice(0, MAX_Q);
      if (!question) return send(res, 400, { error: 'Keine Frage.' }), true;
      limiter.hit(key);
      try {
        const answer = await complete(buildMessages(question, b.context, b.history));
        if (!res.destroyed) send(res, 200, { answer });
      } catch (e) {
        if (!res.headersSent && !res.destroyed) send(res, 502, { error: e.name === 'TimeoutError' ? 'Die KI braucht zu lange.' : e.message });
      }
      return true;
    }
    if (!path.startsWith('/api/admin/coach')) return false;
    if (!isAdmin(user)) return send(res, 403, { error: 'Nur für den Administrator.' }), true;
    const view = () => { const s = settings(); return { baseUrl: s.baseUrl, model: s.model, enabled: s.enabled, hasKey: !!s.apiKey, fromEnv, available: available() }; };
    if (path === '/api/admin/coach' && req.method === 'GET') return send(res, 200, view()), true;
    if (path === '/api/admin/coach' && req.method === 'POST') {
      if (fromEnv) return send(res, 409, { error: 'Eingestellt über Umgebungsvariablen (AI_BASE_URL) – dort ändern.' }), true;
      const b = await readBody(req, 4096);
      const baseUrl = String(b.baseUrl ?? cfg.baseUrl ?? '').trim();
      if (baseUrl && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) return send(res, 400, { error: 'Adresse muss mit http:// oder https:// beginnen.' }), true;
      cfg.baseUrl = baseUrl.replace(/\/+$/, '');
      cfg.model = String(b.model ?? cfg.model ?? '').trim().slice(0, 100);
      if (typeof b.apiKey === 'string') cfg.apiKey = b.apiKey.trim().slice(0, 300); // leer = löschen; nicht gesendet = behalten
      cfg.enabled = !!b.enabled;
      storage.write(FILE, cfg);
      return send(res, 200, view()), true;
    }
    if (path === '/api/admin/coach/test' && req.method === 'POST') {
      if (!settings().baseUrl || !settings().model) return send(res, 400, { error: 'Adresse und Modell fehlen.' }), true;
      const t0 = Date.now();
      try {
        const answer = await complete(buildMessages('Gib mir in einem Satz einen Schachtipp für Anfänger.', 'Testanfrage aus der Verwaltung.', []), 180000);
        return send(res, 200, { ok: true, answer, ms: Date.now() - t0 }), true;
      } catch (e) {
        return send(res, 200, { ok: false, error: e.name === 'TimeoutError' ? 'Keine Antwort in 3 Minuten.' : e.cause?.code ? `Nicht erreichbar (${e.cause.code})` : e.message, ms: Date.now() - t0 }), true;
      }
    }
    return send(res, 404, { error: 'Unbekannt' }), true;
  }

  return { handle, available };
}
