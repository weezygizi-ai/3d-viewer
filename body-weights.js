// Automatische Hautgewichte (Skin Weights) für das Körper-Rig.
// Reine Funktion ohne DOM, läuft im Web Worker (body-weights-worker.js) oder im Hauptthread.
// Verfahren: Abstand zu den Knochen-Segmenten + "Innen-Test" über die Oberflächennormale
// (verhindert, dass Arm-Vertices vom Rumpf-Knochen gezogen werden), danach Glättung über
// die Mesh-Nachbarschaft (Nähte werden verschweißt), max. 4 Einflüsse, normalisiert.

export function computeSkinWeights(input) {
  const { positions, indices, bones, smoothIters = 4, power = 3.2 } = input;
  const total = positions.length / 3;
  const nb = bones.length;

  // ---- Bounding-Box / Skala
  let minx = 1e30, miny = 1e30, minz = 1e30, maxx = -1e30, maxy = -1e30, maxz = -1e30;
  for (let i = 0; i < total; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
    if (z < minz) minz = z; if (z > maxz) maxz = z;
  }
  const diag = Math.hypot(maxx - minx, maxy - miny, maxz - minz) || 1;

  // ---- Vertices verschweißen (UV-Nähte dürfen die Gewichte nicht zerreißen)
  const q = diag * 2e-5;
  const map = new Map();
  const uid = new Int32Array(total);
  let nu = 0;
  for (let i = 0; i < total; i++) {
    const key = Math.round(positions[i * 3] / q) + ',' + Math.round(positions[i * 3 + 1] / q) + ',' + Math.round(positions[i * 3 + 2] / q);
    let u = map.get(key);
    if (u === undefined) { u = nu++; map.set(key, u); }
    uid[i] = u;
  }
  map.clear();
  const P = new Float32Array(nu * 3);
  for (let i = 0; i < total; i++) { const u = uid[i]; P[u * 3] = positions[i * 3]; P[u * 3 + 1] = positions[i * 3 + 1]; P[u * 3 + 2] = positions[i * 3 + 2]; }

  // ---- Normalen (flächengewichtet) und Nachbarschaft
  const N = new Float32Array(nu * 3);
  const ntri = indices ? indices.length / 3 : total / 3;
  const ia = (t, k) => uid[indices ? indices[t * 3 + k] : t * 3 + k];
  const deg = new Uint32Array(nu + 1);
  for (let t = 0; t < ntri; t++) {
    const a = ia(t, 0), b = ia(t, 1), c = ia(t, 2);
    if (a === b || b === c || a === c) continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
    const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; }
    deg[a]++; deg[b]++; deg[c]++;
  }
  for (let v = 0; v < nu; v++) {
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    if (l > 0) { N[v * 3] /= l; N[v * 3 + 1] /= l; N[v * 3 + 2] /= l; }
  }
  // CSR (je Dreieck zwei Nachbarn pro Ecke; Duplikate sind unkritisch)
  const start = new Uint32Array(nu + 1);
  for (let v = 0; v < nu; v++) start[v + 1] = start[v] + deg[v] * 2;
  const fill = new Uint32Array(nu);
  const nbr = new Uint32Array(start[nu]);
  for (let t = 0; t < ntri; t++) {
    const a = ia(t, 0), b = ia(t, 1), c = ia(t, 2);
    if (a === b || b === c || a === c) continue;
    const tri = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const v = tri[k], o1 = tri[(k + 1) % 3], o2 = tri[(k + 2) % 3];
      nbr[start[v] + fill[v]++] = o1; nbr[start[v] + fill[v]++] = o2;
    }
  }

  // ---- Abstand pro Knochen (mit Innen-Test)
  const eps = Math.pow(diag * 0.0015, power);
  const B = bones.map((b) => {
    const dx = b.tx - b.hx, dy = b.ty - b.hy, dz = b.tz - b.hz;
    return { hx: b.hx, hy: b.hy, hz: b.hz, dx, dy, dz, l2: dx * dx + dy * dy + dz * dz || 1e-12, mult: b.mult || 1, k: b.k === undefined ? 2.5 : b.k, headChain: !!b.headChain };
  });
  const blob = input.blob || null;
  const inBlob = new Uint8Array(nu);
  if (blob) {
    for (let v = 0; v < nu; v++) {
      if (P[v * 3 + 1] > blob.y0 && Math.abs(P[v * 3] - blob.cx) < blob.halfX) inBlob[v] = 1;
    }
  }
  function effDist(bi, v) {
    const b = B[bi];
    if (inBlob[v] && !b.headChain) return Infinity;
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
    let t = ((px - b.hx) * b.dx + (py - b.hy) * b.dy + (pz - b.hz) * b.dz) / b.l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = b.hx + b.dx * t - px, cy = b.hy + b.dy * t - py, cz = b.hz + b.dz * t - pz;
    const d = Math.sqrt(cx * cx + cy * cy + cz * cz);
    let pen = 1;
    if (d > 1e-9) {
      const s = (N[v * 3] * cx + N[v * 3 + 1] * cy + N[v * 3 + 2] * cz) / d;
      if (s > -0.05) pen = 1 + b.k * (s + 0.05);
    }
    return d * pen * b.mult;
  }
  const cutK = input.cutK || 2.6;
  const dmin = new Float32Array(nu);
  for (let v = 0; v < nu; v++) { let m = Infinity; for (let bi = 0; bi < nb; bi++) { const d = effDist(bi, v); if (d < m) m = d; } dmin[v] = m === Infinity ? 1 : m; }
  function fval(bi, v) {
    const d = effDist(bi, v);
    if (d > cutK * dmin[v]) return 0;
    return 1 / (Math.pow(d, power) + eps);
  }
  const Z = new Float32Array(nu);
  for (let v = 0; v < nu; v++) { let s = 0; for (let bi = 0; bi < nb; bi++) s += fval(bi, v); Z[v] = s || 1; }

  // ---- Kanal für Kanal: glätten und die 6 stärksten Einflüsse je Vertex merken
  const K = 6;
  const topI = new Uint8Array(nu * K).fill(255);
  const topW = new Float32Array(nu * K);
  let cur = new Float32Array(nu), tmp = new Float32Array(nu);
  for (let bi = 0; bi < nb; bi++) {
    let any = false;
    for (let v = 0; v < nu; v++) { const w = fval(bi, v) / Z[v]; cur[v] = w; if (w > 0.02) any = true; }
    if (!any) continue;
    for (let it = 0; it < smoothIters; it++) {
      for (let v = 0; v < nu; v++) {
        const s = start[v], e = start[v + 1];
        if (e === s) { tmp[v] = cur[v]; continue; }
        let sum = 0;
        for (let j = s; j < e; j++) sum += cur[nbr[j]];
        tmp[v] = cur[v] * 0.5 + 0.5 * sum / (e - s);
      }
      const sw = cur; cur = tmp; tmp = sw;
    }
    for (let v = 0; v < nu; v++) {
      const w = cur[v];
      if (w < 0.01) continue;
      const o = v * K;
      if (w <= topW[o + K - 1]) continue;
      let j = K - 1;
      while (j > 0 && topW[o + j - 1] < w) { topW[o + j] = topW[o + j - 1]; topI[o + j] = topI[o + j - 1]; j--; }
      topW[o + j] = w; topI[o + j] = bi;
    }
  }

  // ---- max. 4 Einflüsse, normalisieren
  const uIdx = new Uint16Array(nu * 4), uW = new Float32Array(nu * 4);
  for (let v = 0; v < nu; v++) {
    const o = v * K;
    let s = 0;
    for (let j = 0; j < 4; j++) if (topI[o + j] !== 255) s += topW[o + j];
    if (s <= 0) {
      // Notfall: nächster Knochen
      let best = 0, bf = -1;
      for (let bi = 0; bi < nb; bi++) { const f = fval(bi, v); if (f > bf) { bf = f; best = bi; } }
      uIdx[v * 4] = best; uW[v * 4] = 1;
      continue;
    }
    for (let j = 0; j < 4; j++) {
      if (topI[o + j] === 255) continue;
      uIdx[v * 4 + j] = topI[o + j];
      uW[v * 4 + j] = topW[o + j] / s;
    }
  }
  const skinIndex = new Uint16Array(total * 4), skinWeight = new Float32Array(total * 4);
  for (let i = 0; i < total; i++) {
    const u = uid[i];
    for (let j = 0; j < 4; j++) { skinIndex[i * 4 + j] = uIdx[u * 4 + j]; skinWeight[i * 4 + j] = uW[u * 4 + j]; }
  }
  return { skinIndex, skinWeight, uniqueVertices: nu };
}
