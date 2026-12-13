import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMaskPixels,
  drawableSize,
  fitCover,
  personMaskToImageData,
  MASK_NOISE_FLOOR
} from '../src/compositor.js';
import {
  BACKGROUNDS,
  DEFAULT_BACKGROUND,
  getBackgroundById
} from '../src/backgrounds.js';

test('fitCover scales to cover and centers', () => {
  // wider source than destination: height drives the scale
  const r1 = fitCover(1600, 900, 640, 360);
  assert.equal(r1.w, 640);
  assert.equal(r1.h, 360);
  assert.equal(r1.x, 0);
  assert.equal(r1.y, 0);

  // taller source: width drives the scale, vertical overflow is centered
  const r2 = fitCover(100, 200, 100, 100);
  assert.equal(r2.w, 100);
  assert.equal(r2.h, 200);
  assert.equal(r2.x, 0);
  assert.equal(r2.y, -50);

  // narrow source: horizontal overflow centered
  const r3 = fitCover(50, 50, 200, 100);
  assert.equal(r3.w, 200);
  assert.equal(r3.h, 200);
  assert.equal(r3.x, 0);
  assert.equal(r3.y, -50);
});

function alphaAt(rgba, size, x, y) {
  return rgba[(y * size + x) * 4 + 3];
}

test('drawableSize reads image and canvas dimensions', () => {
  // <img> elements expose natural size; <canvas> exposes width/height.
  assert.deepEqual(drawableSize({ naturalWidth: 1920, naturalHeight: 1080 }), {
    width: 1920,
    height: 1080
  });
  assert.deepEqual(drawableSize({ width: 1280, height: 720 }), {
    width: 1280,
    height: 720
  });
  // Painted backdrops are canvases and previously produced NaN geometry.
  assert.deepEqual(drawableSize({ naturalWidth: 0, width: 1280, height: 720 }), {
    width: 1280,
    height: 720
  });
});

test('personMaskToImageData maps confidence to alpha', () => {
  // interior pixels of a solid block are unaffected by edge feathering
  const size = 9;
  const mask = new Float32Array(size * size).fill(0);
  for (let y = 3; y <= 5; y++) {
    for (let x = 3; x <= 5; x++) mask[y * size + x] = 1;
  }
  const rgba = personMaskToImageData(mask, size, size);
  assert.equal(alphaAt(rgba, size, 4, 4), 255);
});

test('personMaskToImageData drops noise below the floor', () => {
  const size = 9;
  const mask = new Float32Array(size * size).fill(0);
  mask[4 * size + 4] = MASK_NOISE_FLOOR - 0.01; // lone low-confidence speck
  const rgba = personMaskToImageData(mask, size, size);
  assert.equal(alphaAt(rgba, size, 4, 4), 0);
});

test('personMaskToImageData keeps confidence at the floor', () => {
  const size = 9;
  const mask = new Float32Array(size * size).fill(0);
  for (let y = 3; y <= 5; y++) {
    for (let x = 3; x <= 5; x++) mask[y * size + x] = MASK_NOISE_FLOOR;
  }
  const rgba = personMaskToImageData(mask, size, size);
  // at-floor pixels survive (interior stays >0 after feathering)...
  assert.ok(alphaAt(rgba, size, 4, 4) > 0);
  // ...and the solid core of an opaque block is unaffected
  const solid = new Float32Array(size * size).fill(1);
  const rgbaSolid = personMaskToImageData(solid, size, size);
  assert.equal(alphaAt(rgbaSolid, size, 4, 4), 255);
});

test('personMaskToImageData feathers edges into transparency', () => {
  const size = 9;
  const mask = new Float32Array(size * size).fill(0);
  for (let y = 3; y <= 5; y++) {
    for (let x = 3; x <= 5; x++) mask[y * size + x] = 1;
  }
  const rgba = personMaskToImageData(mask, size, size);
  // far corner untouched by feathering
  assert.equal(alphaAt(rgba, size, 0, 0), 0);
  // pixel adjacent to the block edge is partially blended
  const edge = alphaAt(rgba, size, 2, 4);
  assert.ok(edge > 0 && edge < 255, `edge alpha should be partial: ${edge}`);
});

test('personMaskToImageData maps empty masks to full transparency', () => {
  const size = 5;
  const mask = new Float32Array(size * size).fill(0);
  const rgba = personMaskToImageData(mask, size, size);
  let maxAlpha = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] > maxAlpha) maxAlpha = rgba[i];
  }
  assert.equal(maxAlpha, 0);
});

test('background presets are well-formed', () => {
  const ids = new Set();
  for (const bg of BACKGROUNDS) {
    assert.ok(bg.id && !ids.has(bg.id), 'ids must be unique');
    ids.add(bg.id);
    if (bg.type === 'color') {
      assert.match(bg.value, /^#[0-9a-f]{6}$/i);
    } else if (bg.type === 'procedural') {
      assert.ok(bg.label && bg.label.length > 0, 'procedural backdrops need labels');
    } else {
      assert.fail(`unknown type ${bg.type}`);
    }
  }
});

test('getBackgroundById falls back to null for unknown ids', () => {
  assert.equal(getBackgroundById(BACKGROUNDS[0].id), BACKGROUNDS[0]);
  assert.equal(getBackgroundById('nope'), null);
  assert.ok(getBackgroundById(DEFAULT_BACKGROUND));
});

test('buildMaskPixels feathers exactly once (matches personMaskToImageData)', () => {
  const size = 8;
  const mask = new Float32Array(size * size).fill(0.9);
  const expected = personMaskToImageData(mask, size, size);
  assert.deepEqual(buildMaskPixels(mask, size, size, false), expected);
  assert.deepEqual(buildMaskPixels(mask, size, size, true), expected);
});


test('mask noise floor keeps faint hair-edge confidence', () => {
  assert.ok(MASK_NOISE_FLOOR <= 0.15, `floor too high: ${MASK_NOISE_FLOOR}`);
  const solid = new Float32Array(25).fill(0.18);
  const rgba = buildMaskPixels(solid, 5, 5, false);
  assert.ok(alphaAt(rgba, 5, 2, 2) > 0, '0.18 confidence should not be discarded');
});

import { mapPoseToRect } from '../src/compositor.js';

test('mapPoseToRect maps source pose through the cover-fit rect', () => {
  // source 1280x720 into 640x360 slot: scale 0.5, no offset
  const p = mapPoseToRect({ x: 640, y: 288, width: 760, rotation: 0.1 }, 1280, 720, 640, 360);
  assert.equal(p.x, 320);
  assert.equal(p.y, 144);
  assert.equal(p.width, 380);
  assert.equal(p.rotation, 0.1);
  // source taller than slot: cover crops vertically (offset negative)
  const q = mapPoseToRect({ x: 50, y: 100, width: 100, rotation: 0 }, 100, 200, 100, 100);
  assert.equal(q.x, 50);
  assert.equal(q.y, 50); // centered cover crop: offset -50, so 100-50=50
});
