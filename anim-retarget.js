// Animation laden: Clips aus Tripo-, Meshy- oder Mixamo-Dateien per Knochenname auf das aktuelle Rig übertragen.
// Arbeitet in Weltrotationen (Delta zur Ruhepose) und gleicht T-/A-Pose-Unterschiede pro Knochen aus.
import * as THREE from 'three';

const SIDES = [['Left', 'L_'], ['Right', 'R_']];
// Tripo-eigene Namen -> Mixamo-Schlüssel
const TRIPO = { Hip: 'Hips', Waist: 'Spine', Spine01: 'Spine1', Spine02: 'Spine2', NeckTwist01: 'Neck', Head: 'Head' };
const TRIPO_SIDE = { Clavicle: 'Shoulder', Upperarm: 'Arm', Forearm: 'ForeArm', Hand: 'Hand', Thigh: 'UpLeg', Calf: 'Leg', Foot: 'Foot', ToeBase: 'ToeBase' };
const TRIPO_FINGER = { Index: 'Index', Mid: 'Middle', Ring: 'Ring', Pinky: 'Pinky', Thumb: 'Thumb' };
// Unity-/VRM-Humanoid (z. B. Meshy „unity_humanoid“) -> Mixamo-Schlüssel
const UNITY = { Hips: 'Hips', Spine: 'Spine', Chest: 'Spine1', UpperChest: 'Spine2', Neck: 'Neck', Head: 'Head' };
const UNITY_SIDE = { Shoulder: 'Shoulder', UpperArm: 'Arm', LowerArm: 'ForeArm', Hand: 'Hand', UpperLeg: 'UpLeg', LowerLeg: 'Leg', Foot: 'Foot', Toes: 'ToeBase' };
const UNITY_FINGER = { Index: 'Index', Middle: 'Middle', Ring: 'Ring', Little: 'Pinky', Thumb: 'Thumb' };
const UNITY_PHASE = { Proximal: 1, Intermediate: 2, Distal: 3 };
const MIXAMO_KEYS = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']);
for (const [S] of SIDES) {
  for (const k of ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase']) MIXAMO_KEYS.add(S + k);
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) MIXAMO_KEYS.add(S + 'Hand' + f + i);
}

// Knochenname (beliebige Konvention) -> Mixamo-Schlüssel oder null
export function canonicalKey(rawName) {
  if (!rawName) return null;
  let n = String(rawName).replace(/^.*[|\/]/, '');
  n = n.replace(/^mixamorig\d*[:_]?/i, '').replace(/^Armature[_:]/i, '');
  if (MIXAMO_KEYS.has(n)) return n;
  const lc = n.toLowerCase();
  for (const k of MIXAMO_KEYS) if (k.toLowerCase() === lc) return k;
  if (TRIPO[n]) return TRIPO[n];
  let m = /^([LR])_(\w+?)(\d)?$/.exec(n);
  if (m) {
    const S = m[1] === 'L' ? 'Left' : 'Right';
    if (m[3] && TRIPO_FINGER[m[2]]) return +m[3] <= 3 ? S + 'Hand' + TRIPO_FINGER[m[2]] + m[3] : null;
    if (!m[3] && TRIPO_SIDE[m[2]]) return S + TRIPO_SIDE[m[2]];
    return null;
  }
  if (UNITY[n]) return UNITY[n];
  m = /^(Left|Right)(\w+)$/.exec(n);
  if (m) {
    if (UNITY_SIDE[m[2]]) return m[1] + UNITY_SIDE[m[2]];
    const f = /^(Index|Middle|Ring|Little|Thumb)(Proximal|Intermediate|Distal)$/.exec(m[2]);
    if (f) return m[1] + 'Hand' + UNITY_FINGER[f[1]] + UNITY_PHASE[f[2]];
  }
  return null;
}

// Hauptkind (für die Knochenrichtung beim Ausgleich der Ruhepose)
function mainChild(key) {
  const m = /^(Left|Right)(.+)$/.exec(key);
  if (!m) return { Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' }[key] || null;
  const S = m[1], k = m[2];
  const map = { Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandMiddle1', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase' };
  if (map[k]) return S + map[k];
  const f = /^Hand(\w+?)(\d)$/.exec(k);
  if (f && +f[2] < 3) return S + 'Hand' + f[1] + (+f[2] + 1);
  return null;
}

function boneName(b) { return (b.userData && b.userData.name) || b.name; }

// Knochen eines Objekts nach Mixamo-Schlüssel (ohne Gesichtsknochen)
export function mapBones(root) {
  const out = new Map();
  const skinned = new Set();
  root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.bones.forEach((b) => skinned.add(b)); });
  const cand = [];
  root.traverse((o) => { if ((o.isBone || skinned.has(o)) && !o.userData?.faceBone) cand.push(o); });
  for (const b of cand) {
    const k = canonicalKey(boneName(b)) || canonicalKey(b.name);
    if (k && !out.has(k)) out.set(k, b);
  }
  return out;
}

// Ruhepose (Weltmatrix relativ zu root) aus den Bind-Matrizen; sonst aktuelle Knotenpose
function restWorlds(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rest = new Map();
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton) return;
    const sk = o.skeleton;
    sk.bones.forEach((b, i) => {
      if (!b || rest.has(b) || !sk.boneInverses[i]) return;
      rest.set(b, new THREE.Matrix4().copy(sk.boneInverses[i]).invert());
    });
  });
  // Knochen ohne Skin: Knotenpose relativ zu root
  root.traverse((o) => { if (o.isBone && !rest.has(o)) rest.set(o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); });
  return rest;
}

const _v = new THREE.Vector3(), _s = new THREE.Vector3();
function rotOf(m) { const q = new THREE.Quaternion(); m.decompose(_v, q, _s); return q; }
function posOf(m) { return new THREE.Vector3().setFromMatrixPosition(m); }

// Hauptfunktion: liefert neue Clips für target (Tracks per UUID gebunden, damit „mixamorig:…“-Namen gehen)
export function retarget({ source, clips, target, fps = 30 }) {
  const srcMap = mapBones(source), tgtMap = mapBones(target);
  const keys = [...tgtMap.keys()].filter((k) => srcMap.has(k));
  if (!srcMap.has('Hips') || !tgtMap.has('Hips')) {
    const err = new Error(!srcMap.has('Hips') ? 'In der Animationsdatei wurde kein Skelett mit Hüftknochen (Hips/Hip) gefunden.' : 'Das aktuelle Modell hat kein erkanntes Skelett mit Hüftknochen. Bitte zuerst mit „Körper“ riggen.');
    err.code = 'nohips'; throw err;
  }
  // Ruheposen
  source.position.set(0, 0, 0); source.quaternion.identity(); source.scale.set(1, 1, 1);
  const srcRest = restWorlds(source);
  const tgtRest = restWorlds(target);
  target.updateMatrixWorld(true);
  const tInv = new THREE.Matrix4().copy(target.matrixWorld).invert();

  // Ausgleichsrotation C (Zielrichtung -> Quellrichtung) je Knochen
  const C = new Map();
  for (const k of keys) {
    const ck = mainChild(k);
    let q = new THREE.Quaternion();
    if (k !== 'Hips' && ck && srcMap.has(ck) && tgtMap.has(ck)) {
      const ds = posOf(srcRest.get(srcMap.get(ck))).sub(posOf(srcRest.get(srcMap.get(k))));
      const dt = posOf(tgtRest.get(tgtMap.get(ck))).sub(posOf(tgtRest.get(tgtMap.get(k))));
      if (ds.lengthSq() > 1e-12 && dt.lengthSq() > 1e-12) q = new THREE.Quaternion().setFromUnitVectors(dt.normalize(), ds.normalize());
    }
    C.set(k, q);
  }
  const keyOfTgt = new Map(keys.map((k) => [tgtMap.get(k), k]));
  // Zielknochen in Hierarchie-Reihenfolge (nur Knochen mit Ruhepose)
  const order = [];
  target.traverse((o) => { if (tgtRest.has(o)) order.push(o); });
  // lokale Ruhe-Transformationen der Zielknochen
  const restLocal = new Map();
  for (const b of order) {
    const pm = b.parent && tgtRest.has(b.parent) ? tgtRest.get(b.parent) : new THREE.Matrix4().multiplyMatrices(tInv, b.parent ? b.parent.matrixWorld : new THREE.Matrix4());
    const lm = new THREE.Matrix4().copy(pm).invert().multiply(tgtRest.get(b));
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    lm.decompose(p, q, s);
    restLocal.set(b, { p, q, s });
  }
  // Hüfthöhe für Verschiebungen
  const sH = posOf(srcRest.get(srcMap.get('Hips'))), tH = posOf(tgtRest.get(tgtMap.get('Hips')));
  const ratio = Math.abs(sH.y) > 1e-6 && Math.abs(tH.y) > 1e-6 ? tH.y / sH.y : 1;

  const mixer = new THREE.AnimationMixer(source);
  const out = [];
  const srcRestQ = new Map(keys.map((k) => [k, rotOf(srcRest.get(srcMap.get(k)))]));
  const tgtRestQ = new Map(keys.map((k) => [k, rotOf(tgtRest.get(tgtMap.get(k)))]));
  const hipsT = tgtMap.get('Hips');
  for (const clip of clips) {
    if (!clip || !(clip.duration > 0)) continue;
    const n = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(n);
    const qv = new Map(keys.map((k) => [k, new Float32Array(n * 4)]));
    const hp = new Float32Array(n * 3);
    mixer.stopAllAction();
    const act = mixer.clipAction(clip);
    act.reset(); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
    const sInv = new THREE.Matrix4();
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      mixer.setTime(t);
      source.updateMatrixWorld(true);
      sInv.copy(source.matrixWorld).invert();
      const W = new Map(); // Zielknochen -> gewünschte Weltmatrix (rel. target)
      for (const b of order) {
        const rl = restLocal.get(b);
        const pW = b.parent && W.has(b.parent) ? W.get(b.parent) : (b.parent && tgtRest.has(b.parent) ? tgtRest.get(b.parent) : new THREE.Matrix4().multiplyMatrices(tInv, b.parent ? b.parent.matrixWorld : new THREE.Matrix4()));
        const k = keyOfTgt.get(b);
        let lq = rl.q, lp = rl.p;
        if (k) {
          const sb = srcMap.get(k);
          const sW = new THREE.Matrix4().multiplyMatrices(sInv, sb.matrixWorld);
          const D = rotOf(sW).multiply(srcRestQ.get(k).clone().invert());
          const desired = D.multiply(C.get(k)).multiply(tgtRestQ.get(k));
          lq = rotOf(pW).invert().multiply(desired).normalize();
          if (b === hipsT) {
            const d = posOf(sW).sub(posOf(srcRest.get(sb))).multiplyScalar(ratio);
            const wp = posOf(tgtRest.get(b)).add(d);
            lp = wp.applyMatrix4(new THREE.Matrix4().copy(pW).invert());
          }
          const a = qv.get(k);
          // Vorzeichen stetig halten
          if (f > 0) { const o = (f - 1) * 4; if (a[o] * lq.x + a[o + 1] * lq.y + a[o + 2] * lq.z + a[o + 3] * lq.w < 0) lq.set(-lq.x, -lq.y, -lq.z, -lq.w); }
          a.set([lq.x, lq.y, lq.z, lq.w], f * 4);
          if (b === hipsT) hp.set([lp.x, lp.y, lp.z], f * 3);
        }
        W.set(b, new THREE.Matrix4().multiplyMatrices(pW, new THREE.Matrix4().compose(lp, lq, rl.s)));
      }
    }
    act.stop(); mixer.uncacheAction(clip);
    const tracks = [];
    for (const k of keys) tracks.push(new THREE.QuaternionKeyframeTrack(tgtMap.get(k).uuid + '.quaternion', times, qv.get(k)));
    tracks.push(new THREE.VectorKeyframeTrack(hipsT.uuid + '.position', times, hp));
    const name = (clip.name || 'Animation').replace(/\.\d{3}$/, '');
    out.push(new THREE.AnimationClip(name, clip.duration, tracks));
  }
  mixer.uncacheRoot(source);
  const missing = [...tgtMap.keys()].filter((k) => !srcMap.has(k));
  return { clips: out, matched: keys.length, targetBones: tgtMap.size, sourceBones: srcMap.size, missing };
}
