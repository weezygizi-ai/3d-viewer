import { computeSkinWeights } from './body-weights.js';
self.onmessage = (e) => {
  try {
    const r = computeSkinWeights(e.data);
    self.postMessage({ ok: true, skinIndex: r.skinIndex, skinWeight: r.skinWeight, uniqueVertices: r.uniqueVertices }, [r.skinIndex.buffer, r.skinWeight.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.message) || err) });
  }
};
