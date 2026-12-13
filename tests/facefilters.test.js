import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FACE_FILTERS,
  getFaceFilter,
  faceFilterPlacement,
  blendFacePose,
  FACE_ANCHORS
} from '../src/facefilters.js';

function face(cx, cy, iw, rollDeg = 0, aspect = 1.3) {
  const r = (rollDeg * Math.PI) / 180;
  const hw = 0.18;
  const lx = cx - hw * Math.cos(r), ly = cy - hw * Math.sin(r);
  const rx = cx + hw * Math.cos(r), ry = cy + hw * Math.sin(r);
  const lm = Array.from({ length: 478 }, () => ({ x: 0, y: 0, z: 0 }));
  lm[FACE_ANCHORS.leftEye] = { x: lx, y: ly, z: 0 };
  lm[FACE_ANCHORS.rightEye] = { x: rx, y: ry, z: 0 };
  lm[FACE_ANCHORS.nose] = { x: cx, y: cy + 0.10 * aspect, z: 0 };
  lm[FACE_ANCHORS.chin] = { x: cx, y: cy + 0.34 * aspect, z: 0 };
  lm[FACE_ANCHORS.mouthLeft] = { x: cx - 0.09, y: cy + 0.20 * aspect, z: 0 };
  lm[FACE_ANCHORS.mouthRight] = { x: cx + 0.09, y: cy + 0.20 * aspect, z: 0 };
  lm[FACE_ANCHORS.forehead] = { x: cx, y: cy - 0.22 * aspect, z: 0 };
  return lm;
}

test('catalog has named filters across eyewear, headwear, mouth groups', () => {
  const groups = new Set(FACE_FILTERS.map((f) => f.group));
  assert.ok(groups.has('eyewear') && groups.has('headwear') && groups.has('mouth'), [...groups].join(','));
  assert.ok(FACE_FILTERS.length >= 20, `expected >=20 filters, got ${FACE_FILTERS.length}`);
  for (const f of FACE_FILTERS) {
    assert.ok(f.id && f.label, JSON.stringify(f));
    if (f.id !== 'none') assert.ok(f.artId, JSON.stringify(f));
    assert.ok(getFaceFilter(f.id) === f);
  }
  assert.equal(getFaceFilter('none').id, 'none');
  assert.equal(getFaceFilter('bogus'), null);
});

test('anchors cover eyes, nose, chin, mouth', () => {
  for (const k of ['leftEye', 'rightEye', 'nose', 'chin', 'mouthLeft', 'mouthRight']) {
    assert.ok(Number.isInteger(FACE_ANCHORS[k]), k);
  }
});

test('placement: eyewear sits on eyes, width spans 1.65x eye distance, no roll', () => {
  const lm = face(0.5, 0.4);
  const p = faceFilterPlacement(lm, { id: 'wayfarer', group: 'eyewear' }, 1280, 720);
  assert.ok(p, 'placement expected');
  // eye midpoint in pixels: x 640, y 288; eyes at 1280*0.32=409.6 and 870.4
  assert.ok(Math.abs(p.x - 640) < 1, `x=${p.x}`);
  assert.ok(Math.abs(p.y - 288) < 1, `y=${p.y}`);
  assert.ok(Math.abs(p.width - 461 * 1.65) < 2, `width=${p.width} (eyeDist 461 * 1.65)`);
  assert.equal(p.rotation, 0);
});

test('placement: roll follows the eye line', () => {
  const lm = face(0.5, 0.4, 0, 20);
  const p = faceFilterPlacement(lm, { id: 'wayfarer', group: 'eyewear' }, 1280, 720);
  // Eye-line angle in frame pixels (x*1280, y*720): the normalized roll
  // steepens because the frame is wider than tall. Assert direction+range.
  assert.ok(p.rotation > 0.15 && p.rotation < 0.55, `rotation=${p.rotation}`);
});

test('placement: headwear sits on the crown, mouth sits below the nose', () => {
  const lm = face(0.5, 0.4);
  const hat = faceFilterPlacement(lm, { id: 'crown', group: 'headwear' }, 1280, 720);
  // crown: above eye line by 0.55*eyeDistPx = 253 -> y ~ 288-253 = 35
  assert.ok(hat.y < 288 - 150, `hat y=${hat.y}`);
  const mouth = faceFilterPlacement(lm, { id: 'handlebar', group: 'mouth' }, 1280, 720);
  assert.ok(mouth.y > 288, `mouth y=${mouth.y} should be below eyes`);
  assert.ok(mouth.width < hat.width, 'mouth narrower than hat');
});

test('placement returns null for degenerate landmarks', () => {
  assert.equal(faceFilterPlacement(null, { group: 'eyewear' }, 1280, 720), null);
  assert.equal(faceFilterPlacement([{}, {}], { group: 'eyewear' }, 1280, 720), null);
  const sameEyes = face(0.5, 0.4);
  sameEyes[FACE_ANCHORS.rightEye] = { ...sameEyes[FACE_ANCHORS.leftEye] };
  assert.equal(faceFilterPlacement(sameEyes, { group: 'eyewear' }, 1280, 720), null);
});

test('blendFacePose eases toward target and snaps on big jumps', () => {
  const a = { x: 100, y: 50, width: 200, rotation: 0 };
  const b = { x: 160, y: 110, width: 300, rotation: 0.4 };
  const mid = blendFacePose(a, b);
  assert.ok(mid.x > 100 && mid.x < 160, `x=${mid.x}`);
  assert.ok(mid.rotation > 0 && mid.rotation < 0.4, `rotation=${mid.rotation}`);
  const far = { x: 900, y: 600, width: 200, rotation: 0 };
  const snapped = blendFacePose(a, far);
  assert.equal(snapped.x, 900, 'big jump snaps, no slide across the frame');
  assert.equal(blendFacePose(a, null), null);
  assert.deepEqual(blendFacePose(null, b), b);
});
