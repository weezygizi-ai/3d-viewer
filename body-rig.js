// Körper-Rig-Assistent: Mixamo-Skelett (mixamorig:Hips …) für ungeskinnte Modelle,
// auch für Teilkörper (Oberkörper, Kopf & Hals, Unterkörper). Automatische Gewichte.
import * as THREE from 'three';
import { analyze, PRESETS } from './body-analyze.js';

const COL = { torso: '#f0b44c', head: '#b075ff', arm: '#3fc8c8', leg: '#2ecc71' };
const MARKERS = [
  { id: 'hips', label: 'Becken', region: 'torso', col: COL.torso },
  { id: 'chest', label: 'Brust', region: 'torso', col: COL.torso },
  { id: 'neck', label: 'Hals', region: 'head', col: COL.head },
  { id: 'head', label: 'Kopf (Gelenk)', region: 'head', col: COL.head },
  { id: 'headTop', label: 'Kopfspitze', region: 'head', col: COL.head },
];
for (const s of ['L', 'R']) {
  const o = s === 'L' ? 'R' : 'L';
  const add = (id, label, region, col) => MARKERS.push({ id: id + s, label: label + ' ' + s, region: region + s, col, pair: id + o });
  add('shoulder', 'Schulter', 'arm', COL.arm);
  add('elbow', 'Ellbogen', 'arm', COL.arm);
  add('wrist', 'Handgelenk', 'arm', COL.arm);
  add('handTip', 'Fingerspitze', 'arm', COL.arm);
  add('hip', 'Hüfte', 'leg', COL.leg);
  add('knee', 'Knie', 'leg', COL.leg);
  add('ankle', 'Knöchel', 'leg', COL.leg);
  add('toe', 'Zehenballen', 'leg', COL.leg);
  add('toeEnd', 'Zehenspitze', 'leg', COL.leg);
}
const MARK_BY_ID = Object.fromEntries(MARKERS.map((m) => [m.id, m]));
const PRESET_LABEL = { full: 'Ganzkörper', upper: 'Oberkörper', headneck: 'Kopf & Hals', lower: 'Unterkörper', custom: 'Benutzerdefiniert' };
const REGION_LABEL = [['head', 'Kopf'], ['armL', 'Arm L'], ['armR', 'Arm R'], ['legL', 'Bein L'], ['legR', 'Bein R']];

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---- Skelett-Definition (Mixamo-Namen und -Hierarchie) ----
export function boneDefs(M, R, fingers) {
  const defs = [];
  const add = (key, parent, pos, extra) => defs.push(Object.assign({ key, parent, pos, leaf: false }, extra || {}));
  add('Hips', null, M.hips);
  add('Spine', 'Hips', lerp3(M.hips, M.chest, 0.22));
  add('Spine1', 'Spine', lerp3(M.hips, M.chest, 0.58));
  add('Spine2', 'Spine1', M.chest);
  if (R.head) {
    add('Neck', 'Spine2', M.neck);
    add('Head', 'Neck', M.head);
    add('HeadTop_End', 'Head', M.headTop, { leaf: true });
  }
  for (const [side, S] of [['L', 'Left'], ['R', 'Right']]) {
    if (R['arm' + side]) {
      const sh = M['shoulder' + side], el = M['elbow' + side], wr = M['wrist' + side], tip = M['handTip' + side];
      const clav = [M.chest[0] + 0.3 * (sh[0] - M.chest[0]), M.chest[1] + 0.7 * (M.neck[1] - M.chest[1]), M.chest[2]];
      add(S + 'Shoulder', 'Spine2', clav);
      add(S + 'Arm', S + 'Shoulder', sh);
      add(S + 'ForeArm', S + 'Arm', el);
      const hand = { tail: tip };
      add(S + 'Hand', S + 'ForeArm', wr, hand);
      if (fingers) {
        const W = wr, T = tip;
        const L = Math.max(1e-6, len3(sub3(T, W)));
        const d = norm3(sub3(T, W));
        let sp = sub3([0, 0, 1], mul3(d, d[2]));
        if (len3(sp) < 0.3) sp = sub3([1, 0, 0], mul3(d, d[0]));
        sp = norm3(sp);
        hand.tail = add3(W, mul3(d, 0.3 * L));
        const fingersDef = [['Index', 0.15, 0.95], ['Middle', 0.05, 1.0], ['Ring', -0.05, 0.95], ['Pinky', -0.15, 0.8]];
        for (const [nm, off, lf] of fingersDef) {
          const K = add3(add3(W, mul3(d, 0.38 * L)), mul3(sp, off * L));
          const F = 0.6 * L * lf;
          const js = [K, add3(K, mul3(d, 0.45 * F)), add3(K, mul3(d, 0.75 * F)), add3(K, mul3(d, F))];
          for (let i = 0; i < 4; i++) add(S + 'Hand' + nm + (i + 1), i === 0 ? S + 'Hand' : S + 'Hand' + nm + i, js[i], { leaf: i === 3 });
        }
        const tb = norm3(add3(mul3(d, 0.7), mul3(sp, 0.7)));
        const TB = add3(add3(W, mul3(d, 0.12 * L)), mul3(sp, 0.12 * L));
        const tl = 0.5 * L;
        const tj = [TB, add3(TB, mul3(tb, 0.4 * tl)), add3(TB, mul3(tb, 0.7 * tl)), add3(TB, mul3(tb, tl))];
        for (let i = 0; i < 4; i++) add(S + 'HandThumb' + (i + 1), i === 0 ? S + 'Hand' : S + 'HandThumb' + i, tj[i], { leaf: i === 3 });
      }
    }
    if (R['leg' + side]) {
      add(S + 'UpLeg', 'Hips', M['hip' + side]);
      add(S + 'Leg', S + 'UpLeg', M['knee' + side]);
      add(S + 'Foot', S + 'Leg', M['ankle' + side]);
      add(S + 'ToeBase', S + 'Foot', M['toe' + side]);
      add(S + 'Toe_End', S + 'ToeBase', M['toeEnd' + side], { leaf: true });
    }
  }
  // Segmente (für die Gewichte): von diesem Gelenk zum ersten Kind
  const byKey = new Map(defs.map((d) => [d.key, d]));
  for (const d of defs) {
    if (d.leaf) continue;
    let tail = d.tail;
    if (!tail) {
      const kid = defs.find((k) => k.parent === d.key);
      tail = kid ? kid.pos : null;
    }
    if (d.key === 'Spine2' && !R.head) tail = add3(M.chest, sub3(M.chest, byKey.get('Spine1').pos));
    if (!tail) tail = add3(d.pos, [0, 0.02, 0]);
    d.tail = tail;
  }
  return defs;
}

// ---- Skelett-Vorlagen: Namen/Hierarchie wie Tripo ("mixamo"/"tripo"-Spec) und Meshy ("mixamo"/"unity_humanoid") ----
export const SKELETONS = {
  mixamo: { label: 'Mixamo', hint: 'mixamorig:Hips … = Mixamo-Standard (65 Knochen mit Fingern). Identisch zu Tripo „mixamo“ und Meshys Standard-Vorlage „mixamo“. Empfohlen.' },
  unity: { label: 'Unity/VRM', hint: 'Hips, Spine, Chest, UpperChest, LeftUpperArm … = Unity-Humanoid-Namen (wie Meshy „unity_humanoid“, Tripo „unity“/„vrm“).' },
  tripo: { label: 'Tripo', hint: 'Tripos eigenes Skelett: 79 Gelenke (BoneRoot, Hip, Pelvis, Waist, Spine01, L_Thigh, L_Upperarm, Finger …), Achsen wie bei Tripo. Für Tripo-Animationen und KI-Animationen.' },
  mixamoNoColon: { label: 'ohne „:“', hint: 'mixamorigHips … = Mixamo ohne Doppelpunkt, falls ein Programm den Doppelpunkt nicht mag.' },
};
const UNITY_FINGER = { Index: 'Index', Middle: 'Middle', Ring: 'Ring', Pinky: 'Little', Thumb: 'Thumb' };
const UNITY_PHASE = ['Proximal', 'Intermediate', 'Distal'];
const TRIPO_FINGER = { Index: 'Index', Middle: 'Mid', Ring: 'Ring', Pinky: 'Pinky', Thumb: 'Thumb' };
function skelName(key, preset) {
  if (preset === 'mixamo') return 'mixamorig:' + key;
  if (preset === 'mixamoNoColon') return 'mixamorig' + key;
  let side = '', k = key;
  const mm = /^(Left|Right)(.+)$/.exec(key);
  if (mm) { side = mm[1]; k = mm[2]; }
  const fm = /^Hand(Index|Middle|Ring|Pinky|Thumb)(\d)$/.exec(k);
  if (preset === 'unity') {
    const U = { Spine1: 'Chest', Spine2: 'UpperChest', HeadTop_End: 'head_end', Arm: 'UpperArm', ForeArm: 'LowerArm', UpLeg: 'UpperLeg', Leg: 'LowerLeg', ToeBase: 'Toes', Toe_End: 'Toe_end' };
    if (fm) { const i = +fm[2]; return side + UNITY_FINGER[fm[1]] + (i <= 3 ? UNITY_PHASE[i - 1] : 'Distal_end'); }
    return side + (U[k] || U[key] || k);
  }
  if (preset === 'tripo') {
    const sp = side ? (side === 'Left' ? 'L_' : 'R_') : '';
    const T = { Hips: 'Hip', Spine: 'Waist', Spine1: 'Spine01', Spine2: 'Spine02', Neck: 'NeckTwist01', HeadTop_End: 'HeadTop_End', Shoulder: 'Clavicle', Arm: 'Upperarm', ForeArm: 'Forearm', Hand: 'Hand', UpLeg: 'Thigh', Leg: 'Calf', Foot: 'Foot', ToeBase: 'ToeBase', Toe_End: 'ToeEnd' };
    if (fm) return sp + TRIPO_FINGER[fm[1]] + fm[2];
    return sp + (T[k] || T[key] || k);
  }
  return 'mixamorig:' + key;
}
// Setzt d.name an jede Definition und passt für „tripo“ die Hierarchie an (BoneRoot, Pelvis, NeckTwist02; Spitzen-Knochen entfallen).
// Ruhe-Ausrichtung wie bei Tripo: lokale Y-Achse zeigt zum Kind, X nach vorne (+Z), Z = X × Y
function restQuatFor(dir) {
  const Y = norm3(dir);
  let f = [0, 0, 1];
  if (Math.abs(dot3(Y, f)) > 0.95) f = [0, 1, 0];
  const X = norm3(sub3(f, mul3(Y, dot3(f, Y))));
  const Z = cross3(X, Y);
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Y), new THREE.Vector3(...Z));
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  return [q.x, q.y, q.z, q.w];
}
// Tripo-Skelett (79 Gelenke wie Tripos eigenes Rig): BoneRoot › Hip › Pelvis › Beine, Hip › Waist › Spine01 › Spine02 › …,
// Twist-/Share-/Augen-Knochen ohne Gewicht, dazu „neutral_bone“.
function tripoDefs(defs) {
  const by = new Map(defs.map((d) => [d.key, d]));
  const hips = by.get('Hips');
  const out = [];
  const push = (d) => { out.push(d); by.set(d.key, d); return d; };
  const synth = (key, parent, pos, tail) => push({ key, parent, pos, leaf: true, tail: tail || pos, synth: true });
  const up = (p, h) => add3(p, [0, h, 0]);
  const segLen = len3(sub3(hips.tail, hips.pos)) || 0.05;
  synth('BoneRoot', null, up(hips.pos, -0.03 * segLen), hips.pos);
  hips.parent = 'BoneRoot'; push(hips);
  const legs = defs.filter((d) => /^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/.test(d.key));
  if (legs.length) synth('Pelvis', 'Hips', up(hips.pos, 0.15 * segLen), (by.get('LeftUpLeg') || by.get('RightUpLeg') || hips).pos);
  const twist = (seg, base) => {
    if (!seg) return;
    const a = seg.pos, b = seg.tail;
    const t1 = synth(base + 'Twist01', seg.key, lerp3(a, b, 0.5), b);
    synth(base + 'Twist02', t1.key, b.slice(), add3(b, mul3(sub3(b, a), 0.2)));
  };
  for (const S of ['Left', 'Right']) {
    const P = S === 'Left' ? 'L_' : 'R_';
    const th = by.get(S + 'UpLeg');
    if (!th) continue;
    th.parent = 'Pelvis'; push(th);
    const calf = by.get(S + 'Leg'), foot = by.get(S + 'Foot'), toe = by.get(S + 'ToeBase');
    if (calf) push(calf);
    if (foot) push(foot);
    if (toe) push(toe);
    if (calf) { twist(calf, P + 'Calf'); synth(P + 'KneeShareBone', calf.key, calf.pos.slice(), add3(calf.pos, [0, 0, 0.02 * segLen])); }
    twist(th, P + 'Thigh');
  }
  for (const k of ['Spine', 'Spine1', 'Spine2']) if (by.get(k)) push(by.get(k));
  const neck = by.get('Neck'), head = by.get('Head'), top = by.get('HeadTop_End');
  if (neck && head) {
    push(neck);
    synth('NeckTwist02', 'Neck', lerp3(neck.pos, head.pos, 0.5), head.pos);
    head.parent = 'NeckTwist02'; push(head);
    const tp = top ? top.pos : up(head.pos, 0.2);
    const hl = len3(sub3(tp, head.pos)) || 0.1;
    const fb = synth('FacialBone', 'Head', lerp3(head.pos, tp, 0.4), tp);
    synth('R_Eye', 'FacialBone', add3(fb.pos, [-0.2 * hl, 0, 0.3 * hl]), add3(fb.pos, [-0.2 * hl, 0, 0.5 * hl]));
    synth('L_Eye', 'FacialBone', add3(fb.pos, [0.2 * hl, 0, 0.3 * hl]), add3(fb.pos, [0.2 * hl, 0, 0.5 * hl]));
  }
  for (const S of ['Left', 'Right']) {
    const P = S === 'Left' ? 'L_' : 'R_';
    const cl = by.get(S + 'Shoulder');
    if (!cl) continue;
    push(cl);
    const ua = by.get(S + 'Arm'), fa = by.get(S + 'ForeArm'), hand = by.get(S + 'Hand');
    if (ua) push(ua);
    if (fa) { push(fa); twist(fa, P + 'Forearm'); synth(P + 'ElbowShareBone', fa.key, fa.pos.slice(), add3(fa.pos, [0, 0, -0.02 * segLen])); }
    if (hand) {
      push(hand);
      for (const f of ['Pinky', 'Ring', 'Middle', 'Index', 'Thumb']) for (let i = 1; i <= 3; i++) { const d = by.get(S + 'Hand' + f + i); if (d) push(d); }
    }
    twist(ua, P + 'Upperarm');
  }
  push({ key: 'neutral_bone', parent: null, pos: [0, 0, 0], leaf: true, tail: [0, 0, 0], synth: true, qW: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] });
  // Ruhe-Ausrichtung
  for (const d of out) {
    if (d.qW) continue;
    let dir = sub3(d.tail || d.pos, d.pos);
    if (d.key === 'BoneRoot' || d.key === 'FacialBone' || /_Eye$/.test(d.key) || len3(dir) < 1e-6) dir = [0, 1, 0];
    d.qW = restQuatFor(dir);
  }
  return out;
}
export function applySkeleton(defs, preset) {
  if (!SKELETONS[preset]) preset = 'mixamo';
  if (preset === 'tripo') {
    const out = tripoDefs(defs.filter((d) => !d.leaf || d.key === 'HeadTop_End'));
    const keep = out.filter((d) => d.key !== 'HeadTop_End');
    defs.length = 0; defs.push(...keep);
  }
  for (const d of defs) d.name = d.synth ? d.key : skelName(d.key, preset);
  return defs;
}

// ---- Geometrie backen ----
function bakeGeometry(mesh, matrix) {
  const g = mesh.geometry.clone();
  g.applyMatrix4(matrix);
  const lin = new THREE.Matrix4().extractRotation(matrix);
  const sc = new THREE.Vector3().setFromMatrixScale(matrix);
  const m3 = new THREE.Matrix4().copy(matrix); m3.setPosition(0, 0, 0);
  const mp = g.morphAttributes && g.morphAttributes.position;
  if (mp) {
    const v = new THREE.Vector3();
    for (const a of mp) {
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i);
        if (g.morphTargetsRelative) v.applyMatrix4(m3); else v.applyMatrix4(matrix);
        a.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }
  const mn = g.morphAttributes && g.morphAttributes.normal;
  if (mn) {
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3();
    for (const a of mn) for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix3(nm); a.setXYZ(i, v.x, v.y, v.z); }
  }
  void lin; void sc;
  return g;
}

function runWeights(payload) {
  return new Promise((resolve, reject) => {
    let worker = null;
    try { worker = new Worker(new URL('./body-weights-worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
    const fallback = async () => {
      try { const mod = await import('./body-weights.js'); resolve(mod.computeSkinWeights(payload)); } catch (err) { reject(err); }
    };
    if (!worker) { fallback(); return; }
    let done = false;
    worker.onmessage = (e) => {
      done = true; worker.terminate();
      if (e.data.ok) resolve(e.data); else fallback();
    };
    worker.onerror = () => { if (!done) { done = true; worker.terminate(); fallback(); } };
    const copy = { positions: payload.positions, indices: payload.indices, bones: payload.bones, smoothIters: payload.smoothIters, blob: payload.blob };
    worker.postMessage(copy);
  });
}

export function initBody(ctx) {
  const { scene, camera, canvas, controls, holder, $, showToast, showError } = ctx;
  const S = {
    active: false, step: 1, preset: 'full', regions: Object.assign({}, PRESETS.full), fingers: false, mirror: true,
    skel: 'mixamo', facing: 0, markers: {}, selected: null, undo: [], redo: [], built: null, V: null, info: null,
    pose: {}, heat: false, busy: false, cx: 0, modelId: null, poseSel: null,
  };
  const Rm = new THREE.Matrix4();
  const RmInv = new THREE.Matrix4();
  function setFacing(deg) {
    S.facing = ((deg % 360) + 360) % 360;
    Rm.makeRotationY(S.facing * Math.PI / 180);
    RmInv.copy(Rm).invert();
  }
  setFacing(0);
  const panel = $('#body');
  const layer = $('#body-layer');
  const handlesBox = $('#body-handles');
  const linesSvg = $('#body-lines');
  const model = () => ctx.getModel();

  // ---------------------------------------------------------------- Hilfen
  function rigToWorld(p) { return new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(RmInv).applyMatrix4(holder.matrixWorld); }
  function worldToRig(v) { const q = v.clone().applyMatrix4(new THREE.Matrix4().copy(holder.matrixWorld).invert()).applyMatrix4(Rm); return [q.x, q.y, q.z]; }
  function toScreen(world) {
    const t = world.clone().project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: (t.x * 0.5 + 0.5) * r.width + r.left, y: (-t.y * 0.5 + 0.5) * r.height + r.top, ok: t.z > -1 && t.z < 1 };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function snapshot() { return { markers: clone(S.markers), regions: Object.assign({}, S.regions), preset: S.preset, cx: S.cx }; }
  function restoreSnap(s) { S.markers = clone(s.markers); S.regions = Object.assign({}, s.regions); S.preset = s.preset; S.cx = s.cx; }
  function pushUndo() { S.undo.push(snapshot()); if (S.undo.length > 60) S.undo.shift(); S.redo = []; updateUndoButtons(); }
  function undo() { const s = S.undo.pop(); if (!s) return; S.redo.push(snapshot()); restoreSnap(s); updateUndoButtons(); render(); }
  function redo() { const s = S.redo.pop(); if (!s) return; S.undo.push(snapshot()); restoreSnap(s); updateUndoButtons(); render(); }
  function updateUndoButtons() { const u = $('#b-undo'), r = $('#b-redo'); if (u) u.disabled = !S.undo.length || S.step === 3; if (r) r.disabled = !S.redo.length || S.step === 3; }
  function visible(m) {
    if (m.region === 'torso') return true;
    return !!S.regions[m.region];
  }
  function visibleMarkers() { return MARKERS.filter((m) => visible(m) && S.markers[m.id]); }

  // ---------------------------------------------------------------- Mesh-Daten
  function collectMeshes() {
    const m = model();
    const meshes = [], skinned = [];
    m?.traverse((o) => {
      if (o.isSkinnedMesh) skinned.push(o);
      else if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) meshes.push(o);
    });
    return { meshes, skinned };
  }
  function sampleVerts(meshes) {
    holder.updateMatrixWorld(true);
    const hinv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    let total = 0;
    for (const m of meshes) total += m.geometry.attributes.position.count;
    const stride = Math.max(1, Math.ceil(total / 90000));
    const out = [];
    const v = new THREE.Vector3();
    for (const m of meshes) {
      m.updateWorldMatrix(true, false);
      const mat = new THREE.Matrix4().multiplyMatrices(hinv, m.matrixWorld);
      const a = m.geometry.attributes.position;
      for (let i = 0; i < a.count; i += stride) { v.fromBufferAttribute(a, i).applyMatrix4(mat); out.push(v.x, v.y, v.z); }
    }
    return Float32Array.from(out);
  }
  function rotatedV(deg) {
    if (!S.V) return null;
    if (!deg) return S.V;
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    const out = new Float32Array(S.V.length);
    for (let i = 0; i < S.V.length; i += 3) {
      const x = S.V[i], z = S.V[i + 2];
      out[i] = c * x + s * z; out[i + 1] = S.V[i + 1]; out[i + 2] = -s * x + c * z;
    }
    return out;
  }

  // ---------------------------------------------------------------- Erkennung
  function detect(opts) {
    opts = opts || {};
    if (!S.V) return null;
    let r;
    if (opts.keepFacing) {
      r = analyze(rotatedV(S.facing), { forcePreset: opts.forcePreset, noFacing: true });
    } else {
      setFacing(0);
      r = analyze(S.V, { forcePreset: opts.forcePreset });
      if (r.facing) { setFacing(r.facing); r = analyze(rotatedV(S.facing), { forcePreset: opts.forcePreset, noFacing: true }); }
    }
    S.info = r;
    S.markers = clone(r.markers);
    S.cx = r.cx;
    S.preset = r.preset;
    S.regions = Object.assign({}, r.regions);
    return r;
  }
  function applyPreset(p) {
    pushUndo();
    if (p === 'custom') { S.preset = 'custom'; render(); return; }
    detect({ keepFacing: true, forcePreset: p });
    S.preset = p;
    S.regions = Object.assign({}, PRESETS[p]);
    if (p === 'full' || p === 'upper') {
      // fehlende Arme aus der Erkennung übernehmen
      const det = S.info && S.info.regions;
      if (det && (p === (S.info.preset))) { S.regions.armL = det.armL; S.regions.armR = det.armR; }
    }
    render();
    snapView('front');
  }
  function toggleRegion(id) {
    pushUndo();
    S.regions[id] = !S.regions[id];
    S.preset = 'custom';
    for (const [p, r] of Object.entries(PRESETS)) {
      if (REGION_LABEL.every(([k]) => !!r[k] === !!S.regions[k])) { S.preset = p; break; }
    }
    render();
  }

  // ---------------------------------------------------------------- Kamera
  function snapView(kind) {
    const b = S.info && S.info.bbox;
    if (!b) return;
    const sc = new THREE.Vector3().setFromMatrixScale(holder.matrixWorld).x;
    const c = rigToWorld([(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]);
    const hh = 0.5 * (b[4] - b[1]) * sc;
    const hw = 0.5 * (kind === 'side' ? b[5] - b[2] : b[3] - b[0]) * sc;
    const dirRig = kind === 'side' ? [1, 0, 0] : [0, 0, 1];
    const d = new THREE.Vector3(dirRig[0], dirRig[1], dirRig[2]).applyMatrix4(RmInv).normalize();
    // Sichtbarer Bereich: oberhalb des Panels
    const H = window.innerHeight;
    let frac = 0.55;
    if (panel && !panel.classList.contains('hidden')) {
      const top = panel.getBoundingClientRect().top;
      if (top > H * 0.2 && top < H) frac = top / H;
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const dist = Math.max(hh / (0.92 * frac * tan), hw / (0.95 * tan * camera.aspect), 0.01);
    const up = new THREE.Vector3(0, 1, 0);
    camera.position.copy(c).addScaledVector(d, dist);
    camera.up.set(0, 1, 0);
    const yc = 1 - frac; // Modellmitte soll bei dieser NDC-Höhe erscheinen
    const target = c.clone().addScaledVector(up, -yc * dist * tan);
    camera.position.addScaledVector(up, -yc * dist * tan);
    controls.target.copy(target);
    camera.near = Math.min(camera.near, dist / 100); camera.updateProjectionMatrix();
    controls.update();
  }

  // ---------------------------------------------------------------- Bau
  function revert(silent) {
    const b = S.built;
    if (!b) return;
    S.pose = {};
    const m = model();
    for (const sm of b.skinned) { sm.parent?.remove(sm); sm.geometry.dispose(); }
    b.root.parent?.remove(b.root);
    for (const r of b.originals) { r.parent.add(r.mesh); }
    if (m) { m.position.copy(b.t.p); m.quaternion.copy(b.t.q); m.scale.copy(b.t.s); m.updateMatrixWorld(true); }
    S.built = null;
    if (!silent) ctx.afterRigChange();
  }
  async function build() {
    if (S.busy) return false;
    const m = model();
    if (!m) { showError('Bitte zuerst ein Modell öffnen.', 2500); return false; }
    S.busy = true;
    try {
      if (S.built) revert(true);
      const { meshes, skinned } = collectMeshes();
      if (skinned.length) { showError('Dieses Modell hat schon ein Skelett. Das Körper-Rig ist für Modelle ohne Skelett gedacht.', 5000); return false; }
      if (!meshes.length) { showError('Kein Mesh zum Riggen gefunden.', 3500); return false; }
      ctx.setLoading(true, 'Erstelle Skelett …');
      await new Promise((r) => setTimeout(r, 30));
      holder.updateMatrixWorld(true);
      m.updateMatrixWorld(true);
      const hinv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
      const t0 = { p: m.position.clone(), q: m.quaternion.clone(), s: m.scale.clone() };
      // Skelett-Definition
      const defs = applySkeleton(boneDefs(S.markers, S.regions, (S.fingers || S.skel === 'tripo') && (S.regions.armL || S.regions.armR)), S.skel);
      const root = new THREE.Group();
      root.name = 'Armature';
      const boneByKey = new Map();
      const bones = [];
      const posByKey = new Map(defs.map((d) => [d.key, d.pos]));
      for (const d of defs) {
        const b = new THREE.Bone();
        b.name = d.name;
        b.userData.bodyBone = true;
        const pp = d.parent ? posByKey.get(d.parent) : [0, 0, 0];
        const qW = new THREE.Quaternion(...(d.qW || [0, 0, 0, 1]));
        const pd = d.parent ? defs.find((x) => x.key === d.parent) : null;
        const qP = new THREE.Quaternion(...((pd && pd.qW) || [0, 0, 0, 1]));
        const qPi = qP.clone().invert();
        b.position.set(d.pos[0] - pp[0], d.pos[1] - pp[1], d.pos[2] - pp[2]).applyQuaternion(qPi);
        b.quaternion.copy(qPi.multiply(qW));
        b.userData.restQ = b.quaternion.toArray();
        b.userData.restQW = qW.toArray();
        b.updateMatrix();
        (d.parent ? boneByKey.get(d.parent) : root).add(b);
        boneByKey.set(d.key, b);
        bones.push(b);
      }
      // Geometrie backen (Modell-Transform + Blickrichtung) und Gewichte rechnen
      const baked = [];
      let totalV = 0;
      for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        const mat = new THREE.Matrix4().multiplyMatrices(Rm, new THREE.Matrix4().multiplyMatrices(hinv, mesh.matrixWorld));
        const g = bakeGeometry(mesh, mat);
        baked.push({ mesh, g, offset: totalV });
        totalV += g.attributes.position.count;
      }
      const positions = new Float32Array(totalV * 3);
      let nIdx = 0;
      for (const b of baked) { const pa = b.g.attributes.position; for (let i = 0; i < pa.count; i++) { positions[(b.offset + i) * 3] = pa.getX(i); positions[(b.offset + i) * 3 + 1] = pa.getY(i); positions[(b.offset + i) * 3 + 2] = pa.getZ(i); } nIdx += b.g.index ? b.g.index.count : pa.count; }
      const indices = new Uint32Array(nIdx);
      let io = 0;
      for (const b of baked) {
        if (b.g.index) { const ia = b.g.index.array; for (let i = 0; i < ia.length; i++) indices[io++] = ia[i] + b.offset; }
        else { const n = b.g.attributes.position.count; for (let i = 0; i < n; i++) indices[io++] = i + b.offset; }
      }
      const wdefs = defs.filter((d) => !d.leaf);
      const wBones = wdefs.map((d) => ({ hx: d.pos[0], hy: d.pos[1], hz: d.pos[2], tx: d.tail[0], ty: d.tail[1], tz: d.tail[2], mult: 1, headChain: d.key === 'Neck' || d.key === 'Head' }));
      const Hf = S.info ? S.info.Hf : 1.7;
      const blob = S.regions.head ? { y0: S.markers.head[1] - 0.005 * Hf, cx: S.markers.head[0], halfX: 0.32 * Hf } : null;
      ctx.setLoading(true, 'Berechne Gewichte …');
      const res = await runWeights({ positions, indices, bones: wBones, smoothIters: 4, blob });
      const remap = new Uint16Array(wdefs.length);
      wdefs.forEach((d, i) => { remap[i] = defs.indexOf(d); });
      // Skelett binden
      m.add(root);
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
      m.updateMatrixWorld(true);
      const inverses = bones.map((b) => {
        const mm = new THREE.Matrix4();
        for (let o = b; o && o !== m; o = o.parent) mm.premultiply(o.matrix);
        return mm.invert();
      });
      const skeleton = new THREE.Skeleton(bones, inverses);
      const originals = [], skinnedOut = [];
      for (const b of baked) {
        const n = b.g.attributes.position.count;
        const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
        for (let i = 0; i < n * 4; i++) { si[i] = remap[res.skinIndex[b.offset * 4 + i]]; sw[i] = res.skinWeight[b.offset * 4 + i]; }
        b.g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        b.g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        const src = b.mesh;
        const sm = new THREE.SkinnedMesh(b.g, src.material);
        sm.name = src.name;
        sm.castShadow = src.castShadow; sm.receiveShadow = src.receiveShadow;
        sm.frustumCulled = false; sm.visible = src.visible; sm.renderOrder = src.renderOrder;
        sm.userData = Object.assign({}, src.userData, { bodyRig: true });
        if (src.morphTargetInfluences) { sm.morphTargetInfluences = src.morphTargetInfluences; sm.morphTargetDictionary = src.morphTargetDictionary; }
        m.add(sm);
        sm.updateMatrixWorld(true);
        sm.bind(skeleton, new THREE.Matrix4());
        originals.push({ mesh: src, parent: src.parent });
        src.parent.remove(src);
        skinnedOut.push(sm);
      }
      m.updateMatrixWorld(true);
      S.built = { skinned: skinnedOut, bones, boneByKey, defs, root, originals, t: t0, skeleton };
      ctx.afterRigChange();
      if (Math.abs(S.facing) > 0.1 || !t0.p.equals(new THREE.Vector3()) || t0.s.x !== 1) ctx.reframe();
      showToast('Skelett mit ' + bones.length + ' Knochen erstellt und gewichtet.', 3000);
      return true;
    } catch (err) {
      console.error(err);
      showError('Rig erstellen hat nicht geklappt: ' + ((err && err.message) || err), 7000);
      try { revert(true); } catch (e) { /* ok */ }
      return false;
    } finally {
      ctx.setLoading(false);
      S.busy = false;
    }
  }

  // ---------------------------------------------------------------- Pose-Test
  function poseDefs() {
    const b = S.built;
    if (!b) return [];
    const M = S.markers, R = S.regions, out = [];
    const dirOf = (a, c) => norm3(sub3(M[c], M[a]));
    const Z = [0, 0, 1];
    const has = (k) => b.boneByKey.has(k);
    if (R.head && has('Head')) {
      out.push({ id: 'headTurn', label: 'Kopf drehen', key: 'Head', axis: [0, 1, 0], min: -70, max: 70 });
      out.push({ id: 'headTilt', label: 'Kopf nicken', key: 'Head', axis: [1, 0, 0], min: -35, max: 45 });
    }
    if (has('Spine1') && (R.head || R.legL || R.legR)) out.push({ id: 'spine', label: 'Rücken beugen', key: 'Spine1', axis: [1, 0, 0], min: -25, max: 60 });
    for (const [s, S2] of [['L', 'Left'], ['R', 'Right']]) {
      const sg = s === 'L' ? 1 : -1;
      if (R['arm' + s] && has(S2 + 'Arm')) {
        out.push({ id: 'armUp' + s, label: 'Arm heben ' + s, key: S2 + 'Arm', axis: [0, 0, sg], min: -20, max: 90 });
        out.push({ id: 'elbow' + s, label: 'Ellbogen beugen ' + s, key: S2 + 'ForeArm', axis: norm3(cross3(dirOf('elbow' + s, 'wrist' + s), Z)), min: 0, max: 130 });
      }
      if (R['leg' + s] && has(S2 + 'UpLeg')) {
        out.push({ id: 'hipB' + s, label: 'Bein heben ' + s, key: S2 + 'UpLeg', axis: norm3(cross3(dirOf('hip' + s, 'knee' + s), Z)), min: -20, max: 80 });
        out.push({ id: 'knee' + s, label: 'Knie beugen ' + s, key: S2 + 'Leg', axis: norm3(cross3(dirOf('knee' + s, 'ankle' + s), [0, 0, -1])), min: 0, max: 120 });
      }
    }
    return out;
  }
  function applyPose() {
    const b = S.built;
    if (!b) return;
    const defs = poseDefs();
    const touched = new Map();
    for (const d of defs) {
      const q = touched.get(d.key) || new THREE.Quaternion();
      const v = S.pose[d.id] || 0;
      if (v) {
        const bone = b.boneByKey.get(d.key);
        const ax = new THREE.Vector3(...d.axis);
        if (bone && bone.userData.restQW) ax.applyQuaternion(new THREE.Quaternion(...bone.userData.restQW).invert());
        q.multiply(new THREE.Quaternion().setFromAxisAngle(ax, v * Math.PI / 180));
      }
      touched.set(d.key, q);
    }
    for (const [k, q] of touched) {
      const bone = b.boneByKey.get(k);
      if (!bone) continue;
      if (bone.userData.restQ) bone.quaternion.fromArray(bone.userData.restQ).multiply(q); else bone.quaternion.copy(q);
      bone.updateMatrixWorld(true);
    }
  }
  function resetPose() { S.pose = {}; applyPose(); }
  function testPose() {
    S.pose = { armUpL: 55, armUpR: 55, elbowL: 70, elbowR: 70, hipBL: 30, kneeL: 55, headTurn: 35, spine: 15 };
    applyPose();
  }
  function setHeat(on, key) {
    const ed = ctx.editor;
    if (!ed) return;
    S.heat = on;
    if (on) { const bone = S.built?.boneByKey.get(key || 'Hips'); if (bone) ed.selectByName?.(bone.name); }
    ed.setHeat?.(on);
  }

  // ---------------------------------------------------------------- UI
  function pips() {
    document.querySelectorAll('#body .wiz-pip').forEach((p) => {
      const n = +p.dataset.goto;
      p.classList.toggle('active', S.step === n);
      p.classList.toggle('done', S.step > n);
    });
    document.querySelectorAll('#body .wiz-rail').forEach((r) => r.classList.toggle('on', S.step > +r.dataset.rail));
  }
  function setStep(n) {
    if (n === 3 && !S.built) { goBuild(); return; }
    S.step = Math.max(1, Math.min(3, n));
    if (S.step < 3) { if (S.heat) setHeat(false); resetPose(); }
    render();
  }
  async function goBuild() {
    const ok = await build();
    if (ok) { S.step = 3; S.pose = {}; snapView('front'); render(); }
  }
  function sectionShow() {
    for (let i = 1; i <= 3; i++) $('#body-s' + i)?.classList.toggle('hidden', S.step !== i);
  }
  function renderStep1() {
    const info = S.info;
    const det = info ? PRESET_LABEL[info.preset] : '–';
    let h = '';
    h += '<div class="wiz-kicker">Schritt 1 von 3: Körperteile wählen<span class="small">Welche Teile hat dein Modell? Ich habe automatisch „' + det + '“ erkannt. Du kannst es ändern – es werden nur Knochen für vorhandene Teile erstellt.</span></div>';
    h += '<div class="b-presets">';
    for (const k of ['full', 'upper', 'headneck', 'lower', 'custom']) {
      h += '<button type="button" class="ed-btn sm2 b-preset' + (S.preset === k ? ' active' : '') + '" data-bpreset="' + k + '">' + PRESET_LABEL[k] + '</button>';
    }
    h += '</div><div class="b-presets">';
    for (const [k, lab] of REGION_LABEL) {
      h += '<button type="button" class="ed-btn toggle sm2' + (S.regions[k] ? ' active' : '') + '" data-bregion="' + k + '"><span class="dot"></span>' + lab + '</button>';
    }
    h += '<button type="button" class="ed-btn toggle sm2' + (S.fingers ? ' active' : '') + '" id="b-fingers"><span class="dot"></span>Finger</button>';
    h += '</div>';
    h += '<div class="ed-row"><button id="b-auto" class="ed-btn sm2">Auto-Erkennen</button><button id="b-turn" class="ed-btn sm2" title="Falls das Modell nicht nach vorne (+Z) schaut">Drehen ↻</button><button id="b-view" class="ed-btn sm2">Ansicht</button></div>';
    h += '<div class="ed-row"><button id="b-next1" class="ed-btn wide primary-outline">Weiter ›</button></div>';
    const el = $('#body-s1');
    el.innerHTML = h;
    el.querySelectorAll('[data-bpreset]').forEach((b) => b.addEventListener('click', () => applyPreset(b.dataset.bpreset)));
    el.querySelectorAll('[data-bregion]').forEach((b) => b.addEventListener('click', () => toggleRegion(b.dataset.bregion)));
    $('#b-fingers').addEventListener('click', () => { S.fingers = !S.fingers; render(); });
    $('#b-auto').addEventListener('click', () => { pushUndo(); detect(); render(); snapView('front'); showToast('Erkannt: ' + PRESET_LABEL[S.preset], 2500); });
    $('#b-turn').addEventListener('click', () => {
      pushUndo();
      setFacing(S.facing + 90);
      detect({ keepFacing: true, forcePreset: S.preset === 'custom' ? undefined : S.preset });
      render(); snapView('front');
    });
    $('#b-view').addEventListener('click', () => snapView('front'));
    $('#b-next1').addEventListener('click', () => setStep(2));
  }
  function renderStep2() {
    const sel = S.selected && MARK_BY_ID[S.selected] ? MARK_BY_ID[S.selected].label : 'Tippe einen Punkt';
    let h = '';
    h += '<div class="wiz-kicker">Schritt 2 von 3: Gelenke prüfen<span class="small">Ziehe die Punkte genau auf die Gelenke (Becken, Schultern, Ellbogen, Hände, Knie, Füße). Mit „Seite“ prüfst du die Tiefe.</span></div>';
    h += '<div class="ed-row"><button id="b-mirror" class="ed-btn toggle sm2' + (S.mirror ? ' active' : '') + '"><span class="dot"></span>Spiegeln L/R</button><button id="b-front" class="ed-btn sm2">Vorne</button><button id="b-side" class="ed-btn sm2">Seite</button><button id="b-view" class="ed-btn sm2">Ansicht</button></div>';
    h += '<div class="ed-row b-sel"><span class="small" style="flex:1">Ausgewählt: <b>' + sel + '</b></span></div>';
    h += '<div class="ed-row b-nudge"><button class="ed-btn sm2" data-nudge="-1,0,0" aria-label="nach links">◀</button><button class="ed-btn sm2" data-nudge="1,0,0" aria-label="nach rechts">▶</button><button class="ed-btn sm2" data-nudge="0,1,0" aria-label="hoch">▲</button><button class="ed-btn sm2" data-nudge="0,-1,0" aria-label="runter">▼</button><button class="ed-btn sm2" data-nudge="0,0,-1" aria-label="nach hinten">hinten</button><button class="ed-btn sm2" data-nudge="0,0,1" aria-label="nach vorne">vorne</button></div>';
    h += '<div class="wiz-kicker" style="margin-top:6px">Skelett-Standard<span class="small" id="b-skel-hint">' + SKELETONS[S.skel].hint + '</span></div>';
    h += '<div class="ed-row"><div class="seg" id="b-prefix">' + Object.keys(SKELETONS).map((k) => '<button type="button" data-skel="' + k + '" class="' + (S.skel === k ? 'active' : '') + '">' + SKELETONS[k].label + '</button>').join('') + '</div></div>';
    h += '<div class="ed-row"><button id="b-back2" class="ed-btn">‹ Zurück</button><button id="b-make" class="ed-btn wide primary-outline">Knochen erstellen</button></div>';
    $('#body-s2').innerHTML = h;
    $('#b-mirror').addEventListener('click', () => { S.mirror = !S.mirror; render(); });
    $('#b-front').addEventListener('click', () => snapView('front'));
    $('#b-side').addEventListener('click', () => snapView('side'));
    $('#b-view').addEventListener('click', () => snapView('front'));
    document.querySelectorAll('#b-prefix [data-skel]').forEach((b) => b.addEventListener('click', () => { S.skel = b.dataset.skel; render(); }));
    document.querySelectorAll('#body-s2 [data-nudge]').forEach((b) => b.addEventListener('click', () => {
      const d = b.dataset.nudge.split(',').map(Number);
      nudge(d);
    }));
    $('#b-back2').addEventListener('click', () => setStep(1));
    $('#b-make').addEventListener('click', () => goBuild());
  }
  function renderStep3() {
    const defs = poseDefs();
    let rows = '';
    for (const d of defs) {
      const v = S.pose[d.id] || 0;
      rows += '<label class="wiz-srow' + (S.poseSel === d.id ? ' active' : '') + '" data-pid="' + d.id + '"><span class="wiz-sname">' + d.label + '</span><input type="range" min="' + d.min + '" max="' + d.max + '" step="1" value="' + v + '" aria-label="' + d.label + '"><span class="time">' + v + '°</span></label>';
    }
    let h = '';
    h += '<div class="wiz-kicker">Schritt 3 von 3: Testen<span class="small">Bewege die Regler: Arme, Beine, Rücken und Kopf sollten sich sauber biegen.</span></div>';
    h += '<div class="wiz-sliders">' + rows + '</div>';
    h += '<div class="ed-row"><button id="b-heat" class="ed-btn toggle sm2' + (S.heat ? ' active' : '') + '"><span class="dot"></span>Einfluss zeigen</button><button id="b-testpose" class="ed-btn sm2">Testpose</button><button id="b-zero" class="ed-btn sm2">Alle auf 0</button></div>';
    h += '<div class="ed-row"><button id="b-back3" class="ed-btn">‹ Zurück</button><button id="b-done" class="ed-btn wide primary-outline">Fertig ✓</button></div>';
    if (S.regions.head) h += '<div class="ed-row"><button id="b-face" class="ed-btn wide">Fertig + Gesichts-Rig starten ›</button></div>';
    h += '<div class="ed-row"><button id="b-anim" class="ed-btn wide">Fertig + Animation laden ›</button></div>';
    const el = $('#body-s3');
    el.innerHTML = h;
    el.querySelectorAll('.wiz-srow').forEach((row) => {
      const id = row.dataset.pid;
      const input = row.querySelector('input');
      input.addEventListener('input', () => {
        const v = +input.value;
        S.pose[id] = v; S.poseSel = id;
        applyPose();
        row.querySelector('.time').textContent = v + '°';
        el.querySelectorAll('.wiz-srow').forEach((r) => r.classList.toggle('active', r === row));
        if (S.heat) { const d = poseDefs().find((x) => x.id === id); if (d) setHeat(true, d.key); }
      });
    });
    $('#b-zero').addEventListener('click', () => { resetPose(); renderStep3(); });
    $('#b-testpose').addEventListener('click', () => { testPose(); renderStep3(); });
    $('#b-heat').addEventListener('click', () => {
      const d = poseDefs().find((x) => x.id === S.poseSel);
      setHeat(!S.heat, d ? d.key : 'Hips');
      $('#b-heat').classList.toggle('active', S.heat);
    });
    $('#b-back3').addEventListener('click', () => setStep(2));
    $('#b-done').addEventListener('click', () => finish(false));
    $('#b-face')?.addEventListener('click', () => finish(true));
    $('#b-anim')?.addEventListener('click', () => { ctx.loadAnimation?.(); finish(false); });
  }
  function render() {
    if (!S.active) return;
    pips();
    sectionShow();
    if (S.step === 1) renderStep1();
    if (S.step === 2) renderStep2();
    if (S.step === 3) renderStep3();
    updateUndoButtons();
    renderHandles();
  }

  // ---------------------------------------------------------------- Griffe
  let handles = new Map();
  const LINKS = [['hips', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['head', 'headTop']];
  for (const s of ['L', 'R']) {
    LINKS.push(['chest', 'shoulder' + s], ['shoulder' + s, 'elbow' + s], ['elbow' + s, 'wrist' + s], ['wrist' + s, 'handTip' + s],
      ['hips', 'hip' + s], ['hip' + s, 'knee' + s], ['knee' + s, 'ankle' + s], ['ankle' + s, 'toe' + s], ['toe' + s, 'toeEnd' + s]);
  }
  function renderHandles() {
    handlesBox.innerHTML = '';
    handles = new Map();
    if (!S.active || S.step === 3) { layer.classList.add('hidden'); linesSvg.innerHTML = ''; return; }
    layer.classList.remove('hidden');
    for (const m of visibleMarkers()) {
      const el = document.createElement('div');
      const cur = m.id === S.selected;
      el.className = 'wiz-h bone body-h' + (cur ? ' current' : '');
      el.dataset.id = m.id;
      el.innerHTML = '<span class="wiz-dot" style="background:' + m.col + '"></span>' + (cur ? '<span class="wiz-lab" style="transform:translate(0px,-34px)">' + m.label + '</span>' : '');
      handlesBox.appendChild(el);
      handles.set(m.id, el);
    }
    positionHandles();
  }
  function positionHandles() {
    if (!S.active || S.step === 3) return;
    const pts = {};
    for (const m of visibleMarkers()) {
      const s = toScreen(rigToWorld(S.markers[m.id]));
      pts[m.id] = s;
      const el = handles.get(m.id);
      if (el) { el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; el.style.display = s.ok ? '' : 'none'; }
    }
    let svg = '';
    for (const [a, b] of LINKS) {
      if (!pts[a] || !pts[b]) continue;
      svg += '<line x1="' + pts[a].x.toFixed(1) + '" y1="' + pts[a].y.toFixed(1) + '" x2="' + pts[b].x.toFixed(1) + '" y2="' + pts[b].y.toFixed(1) + '" stroke="rgba(255,255,255,.7)" stroke-width="2" stroke-linecap="round"/>';
    }
    linesSvg.setAttribute('viewBox', '0 0 ' + window.innerWidth + ' ' + window.innerHeight);
    linesSvg.innerHTML = svg;
  }
  function setMarker(id, p, mirror) {
    S.markers[id] = p;
    const m = MARK_BY_ID[id];
    if (mirror && S.mirror && m && m.pair && S.markers[m.pair]) S.markers[m.pair] = [2 * S.cx - p[0], p[1], p[2]];
  }
  function selectMarker(id) {
    S.selected = id;
    if (S.step === 2) { const b = $('#body-s2 .b-sel b'); if (b) b.textContent = MARK_BY_ID[id].label; }
    renderHandles();
  }
  function nudge(d) {
    const id = S.selected;
    if (!id || !S.markers[id]) { showToast('Tippe zuerst einen Punkt an.', 2000); return; }
    pushUndo();
    const st = (S.info ? S.info.Hf : 1.7) * 0.004;
    const p = S.markers[id];
    setMarker(id, [p[0] + d[0] * st, p[1] + d[1] * st, p[2] + d[2] * st], true);
    positionHandles();
  }
  let drag = null;
  const ray = new THREE.Raycaster();
  function pointerWorld(e, plane) {
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const out = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, out) ? out : null;
  }
  layer.addEventListener('pointerdown', (e) => {
    const h = e.target.closest && e.target.closest('.wiz-h');
    if (!h || !S.active) return;
    e.preventDefault(); e.stopPropagation();
    const id = h.dataset.id;
    const world = rigToWorld(S.markers[id]);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir, world);
    const hit = pointerWorld(e, plane) || world.clone();
    drag = { id, plane, off: world.clone().sub(hit), snap: snapshot(), moved: false, pid: e.pointerId };
    try { h.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    controls.enabled = false;
    if (S.selected !== id) selectMarker(id);
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const hit = pointerWorld(e, drag.plane);
    if (!hit) return;
    hit.add(drag.off);
    setMarker(drag.id, worldToRig(hit), true);
    drag.moved = true;
    positionHandles();
  });
  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null;
    controls.enabled = true;
    if (d.moved) { S.undo.push(d.snap); S.redo = []; updateUndoButtons(); }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // ---------------------------------------------------------------- Modus
  async function finish(openFace) {
    if (S.busy) return;
    const btn = $('#b-done');
    try {
      S.busy = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Speichere …'; }
      resetPose();
      if (S.heat) setHeat(false);
      let saved = false;
      try {
        const base = ($('#filename')?.textContent || 'Modell').replace(/\.(glb|gltf|fbx|vrm)$/i, '').replace(/-bearbeitet$/, '').trim() || 'Modell';
        const id = await ctx.saveToLibrary(base + ' (Rig)');
        saved = id !== null && id !== undefined;
      } catch (err) {
        console.warn(err);
        showError('Speichern in „Meine Modelle“ ist fehlgeschlagen: ' + ((err && err.message) || err) + '\nDas Rig ist trotzdem fertig – bitte oben auf den Download-Pfeil tippen.');
      }
      S.busy = false;
      exit();
      showToast(saved ? 'Körper-Rig fertig ✓ – in „Meine Modelle“ gespeichert. Oben der Download-Pfeil lädt die GLB.' : 'Körper-Rig fertig ✓ – zum Sichern oben auf den Download-Pfeil tippen.', 4500);
      if (openFace) setTimeout(() => ctx.openFace(), 400);
    } catch (err) {
      console.error(err);
      showError('„Fertig“ hat nicht geklappt: ' + ((err && err.message) || err));
    } finally {
      S.busy = false;
      const b = $('#b-done');
      if (b) { b.disabled = false; b.textContent = 'Fertig ✓'; }
    }
  }
  function enter() {
    const m = model();
    if (!m) { showError('Bitte zuerst ein Modell öffnen.', 2500); return; }
    const { meshes, skinned } = collectMeshes();
    const ours = skinned.length && skinned.every((s) => s.userData.bodyRig);
    if (skinned.length && !ours) { showError('Dieses Modell hat schon ein Skelett. Das Körper-Rig ist für Modelle ohne Skelett gedacht (dafür gibt es das Gelenk- und Gesichts-Werkzeug).', 6000); return; }
    if (!skinned.length && !meshes.length) { showError('Dieses Modell hat keine Meshes.', 2500); return; }
    ctx.closeOthers();
    S.active = true;
    S.selected = null;
    if (!ours && (S.modelId !== m.uuid || !S.V)) {
      S.modelId = m.uuid;
      S.built = null;
      S.undo = []; S.redo = [];
      S.V = sampleVerts(meshes);
      detect();
      S.step = 1;
    } else if (ours && !S.built) {
      S.step = 1; // Rig stammt nicht aus dieser Sitzung -> nur ansehen
    } else if (S.built) S.step = 3;
    document.body.classList.add('editing', 'body-mode');
    panel.classList.remove('hidden', 'collapsed');
    panel.querySelector('.collapse-btn')?.setAttribute('aria-expanded', 'true');
    $('#anim')?.classList.add('hidden');
    ctx.setToolActive('body', true);
    render();
    snapView('front');
  }
  function exit() {
    if (!S.active) return;
    if (S.heat) setHeat(false);
    resetPose();
    S.active = false;
    drag = null; controls.enabled = true;
    document.body.classList.remove('body-mode');
    if (!ctx.editorActive()) document.body.classList.remove('editing');
    panel.classList.add('hidden');
    layer.classList.add('hidden');
    ctx.setToolActive('body', false);
    ctx.refreshInfo?.();
  }
  function onModel() {
    S.built = null; S.V = null; S.info = null; S.markers = {}; S.modelId = null; S.step = 1; S.pose = {}; S.undo = []; S.redo = [];
    setFacing(0);
    if (S.active) exit();
  }
  document.querySelectorAll('#body .wiz-pip').forEach((b) => b.addEventListener('click', () => { if (S.active) setStep(+b.dataset.goto); }));
  $('#b-undo')?.addEventListener('click', undo);
  $('#b-redo')?.addEventListener('click', redo);
  $('#body-close')?.addEventListener('click', () => exit());

  return {
    enter, exit, onModel, update() { if (S.active) positionHandles(); },
    toggle() { S.active ? exit() : enter(); },
    get active() { return S.active; },
    // Tests
    S, build, revert, detect, applyPreset, setStep, finish, snapView, setPose(id, v) { S.pose[id] = v; applyPose(); }, poseDefs, resetPose, testPose, setMarker, boneDefs,
    get built() { return S.built; },
  };
}
