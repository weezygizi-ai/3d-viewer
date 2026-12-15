// Automatische Erkennung für das Körper-Rig: Welche Körperteile hat das Mesh,
// wo liegen die Gelenke? Reine Funktion (kein DOM). V = Float32Array xyz, Y oben, +Z vorne.
// Rückgabe: { preset, regions, markers, facing, Hf, ... }

export const PRESETS = {
  full:   { head: true,  armL: true,  armR: true,  legL: true,  legR: true  },
  upper:  { head: true,  armL: true,  armR: true,  legL: false, legR: false },
  headneck: { head: true, armL: false, armR: false, legL: false, legR: false },
  lower:  { head: false, armL: false, armR: false, legL: true,  legR: true  },
};

// Proportionen (Anteil der Gesamthöhe Hf über dem Boden), angelehnt an das Mixamo-Skelett
const F = { hips: 0.545, chest: 0.74, neck: 0.835, head: 0.875, shoulder: 0.815, knee: 0.285, ankle: 0.045 };

function median(a) { const s = Float32Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; }

export function analyze(V, opts = {}) {
  const n = V.length / 3;
  let minx = 1e30, miny = 1e30, minz = 1e30, maxx = -1e30, maxy = -1e30, maxz = -1e30;
  for (let i = 0; i < n; i++) {
    const x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
    if (z < minz) minz = z; if (z > maxz) maxz = z;
  }
  const H = Math.max(1e-6, maxy - miny);
  const xs = new Float32Array(n), zs = new Float32Array(n);
  for (let i = 0; i < n; i++) { xs[i] = V[i * 3]; zs[i] = V[i * 3 + 2]; }
  let cx = median(xs);
  const zMed = median(zs);

  // ---- Breitenprofil
  const NS = 100, dy = H / NS;
  const lo = new Float32Array(NS).fill(1e30), hi = new Float32Array(NS).fill(-1e30), cnt = new Uint32Array(NS);
  for (let i = 0; i < n; i++) {
    const s = Math.min(NS - 1, Math.floor((V[i * 3 + 1] - miny) / dy));
    const x = V[i * 3];
    if (x < lo[s]) lo[s] = x; if (x > hi[s]) hi[s] = x; cnt[s]++;
  }
  const w = new Float32Array(NS);
  for (let s = 0; s < NS; s++) w[s] = cnt[s] > 2 ? hi[s] - lo[s] : 0;
  const ws = new Float32Array(NS);
  for (let s = 0; s < NS; s++) {
    let a = 0, c = 0;
    for (let k = -1; k <= 1; k++) { const t = s + k; if (t >= 0 && t < NS && w[t] > 0) { a += w[t]; c++; } }
    ws[s] = c ? a / c : 0;
  }

  // ---- Hals-Einschnürung (Kopf -> Hals -> deutlich breitere Schultern/Arme)
  let dipS = -1;
  {
    let headMax = 0, phaseB = false, minAfter = 1e30, minS = -1;
    for (let s = NS - 1; s >= 0; s--) {
      const v = ws[s];
      if (v <= 0) continue;
      if (!phaseB) {
        if (v > headMax) headMax = v;
        else if (v < 0.9 * headMax && s < NS - 3) { phaseB = true; minAfter = v; minS = s; }
      } else if (v < minAfter) { minAfter = v; minS = s; }
      else if (v >= 1.6 * headMax && v >= 1.35 * minAfter) {
        const dd = (NS - minS - 0.5) * dy;
        const ratio = headMax / (dd / 0.16);
        if (ratio >= 0.03 && ratio <= 0.35) dipS = minS;
        break;
      }
    }
  }
  const dipY = dipS >= 0 ? miny + (dipS + 0.5) * dy : null;

  // ---- Beine (Lücke zwischen den Beinen) – nur wenn kein Kopf erkannt wurde wichtig
  let gapTop = null;
  {
    let run = 0;
    for (let s = Math.floor(NS * 0.03); s < Math.floor(NS * 0.5); s++) {
      if (cnt[s] < 5) continue;
      const half = 0.1 * ws[s];
      let c = 0;
      for (let i = 0; i < n; i++) {
        const y = V[i * 3 + 1];
        if (Math.min(NS - 1, Math.floor((y - miny) / dy)) !== s) continue;
        if (Math.abs(V[i * 3] - cx) < half) c++;
      }
      if (c < 0.01 * cnt[s]) { run++; gapTop = miny + (s + 1) * dy; } else if (run >= 3) break; else if (run > 0 && run < 3) { run = 0; gapTop = null; }
    }
    if (run < 3) gapTop = null;
  }

  // ---- Klassifizierung
  let preset, Hf, yFloor;
  let hfEst = null;
  if (dipY !== null) {
    hfEst = (maxy - dipY) / 0.16;
    const r = H / hfEst;
    if (r >= 0.75) preset = 'full';
    else if (r >= 0.33) preset = 'upper';
    else preset = 'headneck';
  } else if (gapTop !== null) {
    // Kein Hals gefunden, aber Beine: flache Oberkante = abgeschnittener Unterkörper, spitze Oberkante = Ganzkörper
    let topW = 0, c = 0;
    for (let s = NS - 5; s < NS; s++) if (ws[s] > 0) { topW += ws[s]; c++; }
    topW = c ? topW / c : 0;
    const ref = [];
    for (let s = Math.floor(NS * 0.1); s < Math.floor(NS * 0.5); s++) if (ws[s] > 0) ref.push(ws[s]);
    ref.sort((a, b) => a - b);
    const refW = ref.length ? ref[ref.length >> 1] : 0;
    preset = topW < 0.6 * refW ? 'full' : 'lower';
  } else preset = 'headneck';
  if (opts.forcePreset) preset = opts.forcePreset;

  if (preset === 'full') { Hf = H; yFloor = miny; }
  else if (preset === 'upper' || (preset === 'headneck' && hfEst)) { Hf = hfEst || (preset === 'upper' ? H / 0.5 : H / 0.19); yFloor = maxy - Hf; }
  else if (preset === 'lower') {
    const yc = gapTop !== null ? gapTop : miny + H * 0.7;
    Hf = Math.max(H, (yc - miny) / 0.47, H / 0.6); yFloor = miny;
  } else { Hf = H / 0.19; yFloor = maxy - Hf; }
  if (opts.forcePreset && opts.forcePreset !== 'headneck' && !hfEst && preset !== 'lower') { Hf = H; yFloor = miny; }
  const Y = (f) => yFloor + f * Hf;

  // Kopfmitte für x (robuster als Median, wenn ein Arm fehlt)
  if (preset !== 'lower' && (preset === 'full' || preset === 'upper')) {
    let sx = 0, c = 0;
    for (let i = 0; i < n; i++) if (V[i * 3 + 1] > maxy - 0.06 * Hf) { sx += V[i * 3]; c++; }
    if (c > 5) cx = sx / c;
  }

  const slice = (y0, th, xlo, xhi) => {
    let sx = 0, sz = 0, c = 0, mnz = 1e30, mxz = -1e30;
    for (let i = 0; i < n; i++) {
      const y = V[i * 3 + 1];
      if (Math.abs(y - y0) > th) continue;
      const x = V[i * 3];
      if (x < xlo || x > xhi) continue;
      const z = V[i * 3 + 2];
      sx += x; sz += z; c++;
      if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    return c ? { x: sx / c, z: sz / c, c, zmin: mnz, zmax: mxz } : null;
  };
  const zc = (y) => { const s = slice(y, 0.03 * Hf, cx - 0.12 * Hf, cx + 0.12 * Hf); return s ? s.z : zMed; };

  // ---- Blickrichtung (nur mit Füßen eindeutig): Fuß liegt vor dem Schienbein
  let facing = 0;
  if ((preset === 'full' || preset === 'lower') && !opts.noFacing) {
    let fx = 0, fz = 0;
    for (const sg of [1, -1]) {
      const xl = sg > 0 ? cx + 0.01 * Hf : cx - 0.3 * Hf, xh = sg > 0 ? cx + 0.3 * Hf : cx - 0.01 * Hf;
      const foot = slice(yFloor + 0.025 * Hf, 0.03 * Hf, xl, xh);
      const shin = slice(yFloor + 0.16 * Hf, 0.03 * Hf, xl, xh);
      if (foot && shin) { fx += foot.x - shin.x; fz += foot.z - shin.z; }
    }
    if (Math.hypot(fx, fz) > 0.01 * Hf) {
      if (Math.abs(fz) >= Math.abs(fx)) facing = fz > 0 ? 0 : 180;
      else facing = fx > 0 ? -90 : 90;
    }
  }

  // ---- Marker
  const M = {};
  const hipsY = Math.max(Y(F.hips), miny + 0.04 * Hf);
  let hips, chest;
  const partialRoot = (preset === 'headneck');
  if (partialRoot) {
    hips = [cx, miny + 0.0 * Hf, zc(miny + 0.1 * Hf)];
  } else if (preset === 'lower') {
    const yc = gapTop !== null ? gapTop : miny + 0.47 * Hf;
    const hy = Math.min(Math.max(yc + 0.06 * Hf, maxy - 0.13 * Hf), maxy - 0.03 * Hf);
    hips = [cx, hy, zc(hy)];
  } else hips = [cx, hipsY, zc(hipsY)];
  const neckY = Math.min(Y(F.neck), maxy - 0.02 * Hf);
  if (partialRoot) {
    const ny = Math.max(neckY, miny + 0.03 * Hf);
    M.neck = [cx, ny, zc(ny)];
    chest = [cx, hips[1] + 0.72 * (ny - hips[1]), zc(hips[1] + 0.72 * (ny - hips[1]))];
  } else if (preset === 'lower') {
    const cy = Math.max(hips[1] + 0.03 * Hf, Math.min(Y(F.chest), maxy));
    chest = [cx, cy, zc(Math.min(cy, maxy - 0.01 * Hf))];
  } else {
    const cy = Math.min(Y(F.chest), maxy - 0.05 * Hf);
    chest = [cx, Math.max(cy, hips[1] + 0.05 * Hf), zc(cy)];
    M.neck = [cx, neckY, zc(neckY)];
  }
  M.hips = hips; M.chest = chest;
  if (!M.neck) M.neck = [cx, Y(F.neck), zc(Math.min(Y(F.neck), maxy))];
  const headY = Math.max(Math.min(Y(F.head), maxy - 0.03 * Hf), M.neck[1] + 0.02 * Hf);
  M.head = [cx, headY, zc(Math.min(headY, maxy))];
  M.headTop = [cx, maxy, zc(maxy - 0.05 * Hf)];

  // Arme
  const shY = Y(F.shoulder);
  const sz = zc(Math.min(shY, maxy));
  const latCount = { 1: 0, '-1': 0 };
  for (let i = 0; i < n; i++) {
    const y = V[i * 3 + 1];
    if (y < Y(0.4) || y > Y(0.95)) continue;
    const dx = V[i * 3] - cx;
    if (dx > 0.19 * Hf) latCount[1]++; else if (dx < -0.19 * Hf) latCount[-1]++;
  }
  const thr = 0.004 * n;
  const armPresent = {
    L: !(latCount[1] < 0.2 * latCount[-1] && latCount[-1] > thr),
    R: !(latCount[-1] < 0.2 * latCount[1] && latCount[1] > thr),
  };
  for (const [side, sg] of [['L', 1], ['R', -1]]) {
    const sh = [cx + sg * 0.115 * Hf, shY, sz];
    M['shoulder' + side] = sh;
    let best = null, bd = 0;
    for (let i = 0; i < n; i++) {
      const y = V[i * 3 + 1];
      if (y < Y(0.38) || y > Y(0.93)) continue;
      const dx = (V[i * 3] - cx) * sg;
      if (dx < 0.15 * Hf) continue;
      const d = Math.hypot(V[i * 3] - sh[0], y - sh[1], V[i * 3 + 2] - sh[2]);
      if (d > bd) { bd = d; best = i; }
    }
    let tip;
    if (best !== null && bd > 0.18 * Hf) tip = [V[best * 3], V[best * 3 + 1], V[best * 3 + 2]];
    else tip = [sh[0] + sg * 0.25 * Hf, sh[1] - 0.36 * Hf, sh[2]];
    // Fingerspitze etwas nach innen ziehen und auf Armachse legen (Mittelpunkt der Hand-Scheibe)
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    M['handTip' + side] = tip;
    M['wrist' + side] = lerp(sh, tip, 0.8);
    M['elbow' + side] = lerp(sh, tip, 0.43);
  }

  // Beine
  for (const [side, sg] of [['L', 1], ['R', -1]]) {
    const hipx = cx + sg * 0.052 * Hf, hy = hips[1] - 0.015 * Hf;
    M['hip' + side] = [hipx, hy, hips[2]];
    const xl = sg > 0 ? cx + 0.01 * Hf : cx - 0.22 * Hf, xh = sg > 0 ? cx + 0.22 * Hf : cx - 0.01 * Hf;
    const ky = Y(F.knee);
    const ks = slice(ky, 0.02 * Hf, xl, xh);
    M['knee' + side] = ks ? [ks.x, ky, ks.z] : [hipx, ky, hips[2]];
    const ay = yFloor + F.ankle * Hf;
    const as = slice(yFloor + 0.12 * Hf, 0.025 * Hf, xl, xh);
    const fs = slice(yFloor + 0.03 * Hf, 0.035 * Hf, xl, xh);
    const ax = as ? as.x : (ks ? ks.x : hipx);
    let az = as ? as.z : hips[2], tz = az + 0.12 * Hf, bz = az + 0.07 * Hf;
    if (fs && fs.zmax - fs.zmin > 0.05 * Hf) {
      const len = fs.zmax - fs.zmin;
      az = fs.zmin + 0.22 * len; bz = fs.zmin + 0.72 * len; tz = fs.zmax - 0.01 * Hf;
    }
    M['ankle' + side] = [ax, ay, az];
    M['toe' + side] = [fs ? fs.x : ax, yFloor + 0.025 * Hf, bz];
    M['toeEnd' + side] = [fs ? fs.x : ax, yFloor + 0.014 * Hf, tz];
  }

  const regions = Object.assign({}, PRESETS[preset]);
  if (preset === 'full' || preset === 'upper') { regions.armL = armPresent.L; regions.armR = armPresent.R; }
  return { ws: Array.from(ws), dipS, preset, regions, markers: M, facing, Hf, yFloor, cx, H, dipY, gapTop, bbox: [minx, miny, minz, maxx, maxy, maxz] };
}
