// Knochen-Kategorisierung, deutsche Bezeichnungen und L↔R-Spiegelung
// für Tripo (79 Knochen), Mixamo (65 Knochen), Meshy/Unity (28 Knochen), VRM und eigene Rigs.

export const CATEGORIES = [
  { id: 'head', label: 'Kopf & Hals' },
  { id: 'torso', label: 'Rumpf' },
  { id: 'armL', label: 'Linker Arm' },
  { id: 'armR', label: 'Rechter Arm' },
  { id: 'handL', label: 'Linke Hand / Finger' },
  { id: 'handR', label: 'Rechte Hand / Finger' },
  { id: 'legL', label: 'Linkes Bein' },
  { id: 'legR', label: 'Rechtes Bein' },
  { id: 'other', label: 'Sonstige' },
];

const FINGER_DE = {
  thumb: 'Daumen',
  index: 'Zeigefinger',
  middle: 'Mittelfinger',
  mid: 'Mittelfinger',
  ring: 'Ringfinger',
  pinky: 'Kleinfinger',
  little: 'Kleinfinger',
};

const PHASE_NUM = { proximal: '1', intermediate: '2', distal: '3' };

function stripPrefix(raw) {
  let n = String(raw || '').replace(/^.*[|\/]/, '');
  n = n.replace(/^mixamorig\d*[:_]?/i, '').replace(/^Armature[_:]/i, '');
  return n;
}

function detectSide(n) {
  if (/^(Left|L_|l_)/i.test(n) || /([._-]L|[._-]Left)$/i.test(n)) return 'L';
  if (/^(Right|R_|r_)/i.test(n) || /([._-]R|[._-]Right)$/i.test(n)) return 'R';
  if (/left/i.test(n) && !/right/i.test(n)) return 'L';
  if (/right/i.test(n) && !/left/i.test(n)) return 'R';
  return 'C';
}

function cleanStem(n) {
  return n
    .replace(/^(Left|Right)/i, '')
    .replace(/^[LR]_/i, '')
    .replace(/([._-][LR]|[._-](Left|Right))$/i, '')
    .replace(/^Hand(?=(Thumb|Index|Middle|Mid|Ring|Pinky|Little))/i, '');
}

const HELPER_RE = /(twist|sharebone|neutral_bone|headfront|facialbone|top_end|_end$|\.end$|nub$|tip$|target$|ik$|pole$|root_motion)/i;

export function classifyBone(rawName) {
  const raw = String(rawName || '');
  const n = stripPrefix(raw);
  const lc = n.toLowerCase();
  const side = detectSide(n);
  const S = side === 'L' ? 'Link' : side === 'R' ? 'Recht' : '';
  const isHelper = HELPER_RE.test(lc) || /^boneroot$/i.test(lc);

  // Gesichtsknochen aus dem Gesichts-Rig
  if (/^face_/i.test(lc)) {
    const faceMap = {
      face_jaw: 'Kiefer',
      face_eye: 'Auge',
      face_brow: 'Augenbraue',
      face_upperlip: 'Oberlippe',
      face_lowerlip: 'Unterlippe',
      face_mouthcorner: 'Mundwinkel',
      face_nose: 'Nase',
      face_cheek: 'Wange',
      face_eyelid: 'Augenlid',
    };
    const base = lc.replace(/_[lr]$/, '');
    const lbl = faceMap[base] || n.replace(/^Face_/i, '');
    return { category: 'head', label: side === 'C' ? lbl : lbl + ' (' + side + ')', rawName: raw, side, isMain: false, isHelper: false };
  }

  // Twist / Share / Spezialknochen
  if (/^(necktwist01)$/i.test(lc)) return { category: 'head', label: 'Hals', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/^(necktwist02)$/i.test(lc)) return { category: 'head', label: 'Hals (oben)', rawName: raw, side: 'C', isMain: false, isHelper: true };
  if (/^boneroot$/i.test(lc)) return { category: 'torso', label: 'Skelett-Wurzel', rawName: raw, side: 'C', isMain: false, isHelper: true };
  if (/^neutral_bone$/i.test(lc)) return { category: 'other', label: 'Hilfsknochen', rawName: raw, side: 'C', isMain: false, isHelper: true };
  if (/^headfront$/i.test(lc)) return { category: 'head', label: 'Kopf (Vorne)', rawName: raw, side: 'C', isMain: false, isHelper: true };
  if (/^headtop_end$|^head_end$/i.test(lc)) return { category: 'head', label: 'Kopfspitze', rawName: raw, side: 'C', isMain: false, isHelper: true };
  if (/^facialbone$/i.test(lc)) return { category: 'head', label: 'Gesicht', rawName: raw, side: 'C', isMain: false, isHelper: true };

  // Finger erkennen
  const stem = cleanStem(n);
  const fMatch = /^(Thumb|Index|Middle|Mid|Ring|Pinky|Little)(Proximal|Intermediate|Distal|\d)?(_?end)?$/i.exec(stem);
  if (fMatch && side !== 'C') {
    const fName = FINGER_DE[fMatch[1].toLowerCase()] || fMatch[1];
    const pRaw = (fMatch[2] || '').toLowerCase();
    const num = PHASE_NUM[pRaw] || pRaw;
    const isEnd = !!fMatch[3] || num === '4';
    const label = S + 'er ' + fName + (num ? ' ' + num : '') + (isEnd ? ' (Spitze)' : '');
    return { category: side === 'L' ? 'handL' : 'handR', label, rawName: raw, side, isMain: false, isHelper: isEnd };
  }

  // Kopf & Hals
  if (/^(head|kopf)$/i.test(lc)) return { category: 'head', label: 'Kopf', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/^(neck|hals)/i.test(lc)) return { category: 'head', label: 'Hals', rawName: raw, side: 'C', isMain: !isHelper, isHelper };
  if (/eye/i.test(lc)) return { category: 'head', label: side === 'C' ? 'Auge' : S + 'es Auge', rawName: raw, side, isMain: false, isHelper: false };
  if (/jaw|kiefer/i.test(lc)) return { category: 'head', label: 'Kiefer', rawName: raw, side: 'C', isMain: false, isHelper: false };

  // Rumpf
  if (/^(hips|hip|hüfte)$/i.test(lc)) return { category: 'torso', label: 'Hüfte', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/^pelvis$/i.test(lc)) return { category: 'torso', label: 'Becken', rawName: raw, side: 'C', isMain: false, isHelper: false };
  if (/^(spine|waist)$/i.test(lc)) return { category: 'torso', label: 'Unterer Rücken', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/^(spine0?1|chest)$/i.test(lc)) return { category: 'torso', label: 'Brustkorb', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/^(spine0?2|upperchest)$/i.test(lc)) return { category: 'torso', label: 'Oberer Brustkorb', rawName: raw, side: 'C', isMain: true, isHelper: false };
  if (/spine|chest|torso|breast|rib/i.test(lc)) return { category: 'torso', label: n, rawName: raw, side, isMain: !isHelper, isHelper };

  // Arme, Hände, Beine
  const slc = stem.toLowerCase();
  if (side !== 'C') {
    const armCat = side === 'L' ? 'armL' : 'armR';
    const handCat = side === 'L' ? 'handL' : 'handR';
    const legCat = side === 'L' ? 'legL' : 'legR';

    if (/^(shoulder|clavicle|collar)$/.test(slc)) return { category: armCat, label: S + 'e Schulter', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(arm|upperarm)$/.test(slc)) return { category: armCat, label: S + 'er Oberarm', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(forearm|lowerarm)$/.test(slc)) return { category: armCat, label: S + 'er Unterarm', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(hand|wrist)$/.test(slc)) return { category: handCat, label: S + 'e Hand', rawName: raw, side, isMain: true, isHelper: false };
    if (/^hand_?end$/.test(slc)) return { category: handCat, label: S + 'e Hand (Spitze)', rawName: raw, side, isMain: false, isHelper: true };
    if (/upperarm|shoulder|clavicle|elbow|forearm|lowerarm|arm/.test(slc)) {
      return { category: armCat, label: S + 'er Arm (' + stem + ')', rawName: raw, side, isMain: false, isHelper: true };
    }
    if (/hand|wrist|finger|thumb|index|mid|ring|pinky|little/.test(slc)) {
      return { category: handCat, label: S + 'e Hand (' + stem + ')', rawName: raw, side, isMain: false, isHelper: true };
    }

    if (/^(upleg|upperleg|thigh)$/.test(slc)) return { category: legCat, label: S + 'er Oberschenkel', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(leg|lowerleg|calf|shin)$/.test(slc)) return { category: legCat, label: S + 'er Unterschenkel', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(foot|ankle)$/.test(slc)) return { category: legCat, label: S + 'er Fuß', rawName: raw, side, isMain: true, isHelper: false };
    if (/^(toebase|toes|toe)$/.test(slc)) return { category: legCat, label: S + 'e Zehen', rawName: raw, side, isMain: true, isHelper: false };
    if (/^toe_?end$/.test(slc)) return { category: legCat, label: S + 'e Zehen (Spitze)', rawName: raw, side, isMain: false, isHelper: true };
    if (/thigh|upleg|calf|knee|leg|foot|toe|heel/.test(slc)) {
      return { category: legCat, label: S + 'es Bein (' + stem + ')', rawName: raw, side, isMain: false, isHelper: true };
    }
  }

  return { category: 'other', label: n || raw || 'Knochen', rawName: raw, side, isMain: !isHelper, isHelper };
}

// Findet den passenden L↔R-Spiegelknochen im selben Skelett
export function findMirrorBone(bone, allBones) {
  if (!bone || !allBones || !allBones.length) return null;
  const raw = (bone.userData && bone.userData.name) || bone.name || '';
  if (!raw) return null;

  const swaps = [
    [/Left/g, 'Right'], [/Right/g, 'Left'],
    [/left/g, 'right'], [/right/g, 'left'],
    [/^L_/, 'R_'], [/^R_/, 'L_'],
    [/([._-])L$/, '$1R'], [/([._-])R$/, '$1L'],
    [/([._-])l$/, '$1r'], [/([._-])r$/, '$1l'],
    [/([._-])L([._-])/, '$1R$2'], [/([._-])R([._-])/, '$1L$2'],
  ];

  const candidates = new Set();
  for (const [re, rep] of swaps) {
    if (re.test(raw)) {
      const m = raw.replace(re, rep);
      if (m !== raw) candidates.add(m);
    }
  }
  if (!candidates.size) return null;

  for (const b of allBones) {
    if (b === bone) continue;
    const bn = (b.userData && b.userData.name) || b.name || '';
    if (candidates.has(bn) || candidates.has(b.name)) return b;
  }
  const lower = new Set([...candidates].map((c) => c.toLowerCase()));
  for (const b of allBones) {
    if (b === bone) continue;
    const bn = ((b.userData && b.userData.name) || b.name || '').toLowerCase();
    if (lower.has(bn) || lower.has((b.name || '').toLowerCase())) return b;
  }
  return null;
}
