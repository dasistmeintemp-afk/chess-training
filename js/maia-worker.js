// Maia im Hintergrund rechnen, damit das Brett beim Bot-Zug nicht ruckelt.
import { maiaPolicy } from './maia.js';

self.onmessage = async (e) => {
  const { id, level, startFen, ucis } = e.data;
  try { self.postMessage({ id, moves: await maiaPolicy(level, startFen, ucis) }); } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
