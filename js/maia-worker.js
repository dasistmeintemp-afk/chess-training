// Maia-3 im Hintergrund rechnen, damit das Brett beim Bot-Zug nicht ruckelt (ein Zug dauert einige hundert ms).
import { maia3Policy } from './maia3.js';

self.onmessage = async (e) => {
  const { id, selfElo, oppoElo, startFen, ucis } = e.data;
  try { self.postMessage({ id, moves: await maia3Policy(selfElo, oppoElo, startFen, ucis) }); } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
