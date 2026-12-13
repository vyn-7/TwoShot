import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MASK_PARITY_MARGIN,
  MOTION_BLEND_DIFF,
  blendMasks,
  computeBlendAlpha,
  extractPersonMask,
  getMaskDebug,
  meanAbsDiff,
  pickMaskIndex,
  guidedFilterMask,
  keepLargestPersonComponent,
  pruneThinAppendages,
  resampleMask,
  restoreThinBridges,
  preserveEnclosedHoles,
  refineMask,
  resetMaskParityForTests,
  segmentationCanvasSize,
  suppressBackgroundColoredFringe,
  sharpenConfidenceMask,
  videoFrameCount
} from '../src/segmentation.js';

function fakeMask(fill, n = 100, w = 10, h = 10) {
  return {
    getAsFloat32Array() {
      return new Float32Array(n).fill(fill);
    },
    width: w,
    height: h
  };
}

test('pickMaskIndex returns 0 for a single mask', () => {
  assert.equal(pickMaskIndex([0.3], -1, 0, 100), 0);
});

test('pickMaskIndex picks the sparser mask on a decisive margin', () => {
  assert.equal(pickMaskIndex([0.2, 0.6], -1, 0, 100), 0);
  assert.equal(pickMaskIndex([0.6, 0.2], -1, 0, 100), 1);
});

test('pickMaskIndex holds previous parity through a near-tie', () => {
  const tie = [0.5, 0.5 + MASK_PARITY_MARGIN / 2];
  assert.equal(pickMaskIndex(tie, 1, 100, 100), 1);
  assert.equal(pickMaskIndex(tie, 0, 100, 100), 0);
});

test('pickMaskIndex re-evaluates on resolution change even in a tie', () => {
  const tie = [0.5, 0.5 + MASK_PARITY_MARGIN / 2];
  assert.equal(pickMaskIndex(tie, 1, 64, 100), 0);
});

test('pickMaskIndex ignores an out-of-range previous pick', () => {
  assert.equal(pickMaskIndex([0.2, 0.6], 7, 100, 100), 0);
});

test('extractPersonMask passes a single mask through', () => {
  resetMaskParityForTests();
  const out = extractPersonMask({ confidenceMasks: [fakeMask(0.75)] });
  assert.equal(out.width, 10);
  assert.equal(out.height, 10);
  assert.ok(out.data.every((v) => v === 0.75));
});

test('extractPersonMask returns null with no masks', () => {
  assert.equal(extractPersonMask({ confidenceMasks: [] }), null);
  assert.equal(extractPersonMask({}), null);
});

test('extractPersonMask holds parity through ties across consecutive frames', () => {
  resetMaskParityForTests();
  // First frame is decisive: person (0.25) vs background (0.75).
  const first = extractPersonMask({ confidenceMasks: [fakeMask(0.25), fakeMask(0.75)] });
  assert.ok(first.data.every((v) => v === 0.25));
  // Next frames are near-ties (diff 1/64 < margin) — the pick must not
  // flap to index 1 even though the background mean wobbles.
  for (const bg of [0.515625, 0.484375, 0.53125, 0.5]) {
    const out = extractPersonMask({ confidenceMasks: [fakeMask(0.5), fakeMask(bg)] });
    assert.ok(out.data.every((v) => v === 0.5), `flapped on bg=${bg}`);
  }
});

test('meanAbsDiff is 0 for identical masks', () => {
  const a = new Float32Array([0.1, 0.5, 0.9]);
  assert.equal(meanAbsDiff(a, a.slice()), 0);
});

test('meanAbsDiff measures average change', () => {
  const a = new Float32Array([0, 0, 0, 0]);
  const b = new Float32Array([1, 1, 0, 0]);
  assert.equal(meanAbsDiff(a, b), 0.5);
});

test('meanAbsDiff on empty masks is 0', () => {
  assert.equal(meanAbsDiff(new Float32Array(0), new Float32Array(0)), 0);
});

test('computeBlendAlpha trusts the new mask in motion, smooths when static', () => {
  const n = 100;
  const prev = new Float32Array(n).fill(0);
  const moved = new Float32Array(n).fill(0);
  for (let i = 0; i < 20; i++) moved[i] = 1; // 20% of pixels flipped
  assert.ok(meanAbsDiff(prev, moved) > MOTION_BLEND_DIFF);
  assert.equal(computeBlendAlpha(prev, moved), 0.96);

  const jitter = new Float32Array(n).fill(0);
  jitter[0] = 0.05; // sub-threshold noise on one pixel
  assert.ok(meanAbsDiff(prev, jitter) < MOTION_BLEND_DIFF);
  assert.equal(computeBlendAlpha(prev, jitter), 0.82);
});

test('computeBlendAlpha is 1 with no usable history', () => {
  const cur = new Float32Array([0.5]);
  assert.equal(computeBlendAlpha(null, cur), 1);
  assert.equal(computeBlendAlpha(undefined, cur), 1);
  assert.equal(computeBlendAlpha(new Float32Array([0.1, 0.2]), cur), 1);
});

test('videoFrameCount prefers the decoded-frame counter', () => {
  const video = {
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 42 }),
    currentTime: 1.5
  };
  assert.equal(videoFrameCount(video), 42);
});

test('videoFrameCount is null without a decoded-frame counter', () => {
  // currentTime is deliberately NOT consulted (implementation-defined
  // granularity) — a missing counter means "always eligible".
  assert.equal(videoFrameCount({ currentTime: 2.25 }), null);
  assert.equal(videoFrameCount({ getVideoPlaybackQuality: () => ({}), currentTime: 3 }), null);
  assert.equal(videoFrameCount({}), null);
});

test('videoFrameCount survives a throwing quality getter', () => {
  const video = {
    getVideoPlaybackQuality: () => { throw new Error('gone'); },
    currentTime: 4.5
  };
  assert.equal(videoFrameCount(video), null);
});

test('getMaskDebug reflects the latest extraction', () => {
  resetMaskParityForTests();
  extractPersonMask({ confidenceMasks: [fakeMask(0.75)] });
  let dbg = getMaskDebug();
  assert.equal(dbg.maskCount, 1);
  assert.equal(dbg.means.length, 1);
  assert.ok(Math.abs(dbg.means[0] - 0.75) < 1e-6);

  extractPersonMask({ confidenceMasks: [fakeMask(0.25), fakeMask(0.75)] });
  dbg = getMaskDebug();
  assert.equal(dbg.maskCount, 2);
  assert.equal(dbg.parity, 0);
  assert.equal(dbg.means.length, 2);
});


test('GPU latch: markGpuBroken persists until test reset', async () => {
  const seg = await import('../src/segmentation.js');
  seg.resetGpuLatchForTests();
  const { isGpuBroken, markGpuBroken } = seg;
  assert.equal(isGpuBroken(), false);
  markGpuBroken();
  assert.equal(isGpuBroken(), true);
  seg.resetGpuLatchForTests();
  assert.equal(isGpuBroken(), false);
});

test('probe timestamp invariant: room clock starts at 1, probe uses 0 (regression)', async () => {
  // MediaPipe VIDEO timestamps must strictly increase PER GRAPH.
  // Old probe used performance.now() (~4.18M per user log), poisoning
  // every real frame (segClock 1..N) until watchdog recovery.
  const room = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/room.js', import.meta.url), 'utf8'));
  assert.match(room, /let segClock = 1/);
  const segSrc = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/segmentation.js', import.meta.url), 'utf8'));
  assert.ok(!segSrc.includes('segmentForVideo(probe, performance.now()'), 'probe must not use performance.now()');
  assert.ok(segSrc.includes('segmentForVideo(probe, 0,'), 'probe must use timestamp 0');
});


test('sharpenConfidenceMask suppresses fringe and solidifies core', () => {
  const src = new Float32Array([0, 0.03, 0.08, 0.25, 0.43, 0.65, 0.8, 1]);
  const out = sharpenConfidenceMask(src, 8, 1);
  assert.equal(out[0], 0);
  assert.equal(out[1], 0);
  assert.ok(out[2] >= 0 && out[2] < 0.02, `deep fringe should be ~0, got ${out[2]}`);
  assert.ok(out[4] > 0.55 && out[4] < 0.68, `0.43 should map into the upper-middle band, got ${out[4]}`);
  assert.ok(out[5] > 0.82, `core should solidify, got ${out[5]}`);
  assert.equal(out[6], 1);
  assert.equal(out[7], 1);
  for (let i = 1; i < out.length; i++) assert.ok(out[i] >= out[i - 1], 'must be monotonic');
});

test('refineMask trims edge fringe next to background', () => {
  const w = 5;
  const h = 5;
  const d = new Float32Array(w * h);
  d[2 * w + 2] = 1; // solid core
  d[2 * w + 1] = 0.5; // edge fringe touching background above/below
  const out = refineMask(d, w, h);
  assert.equal(out.data[2 * w + 2], 1);
  assert.ok(out.data[2 * w + 1] > 0, 'fringe should survive faintly, not vanish');
  assert.ok(out.data[2 * w + 1] > 0.3 && out.data[2 * w + 1] < 0.45, `fringe should be trimmed from ~0.77, got ${out.data[2 * w + 1]}`);
});


test('keepLargestPersonComponent removes stray background islands', () => {
  const w = 9; const h = 5;
  const d = new Float32Array(w * h);
  const set = (x, y, v) => { d[y * w + x] = v; };
  // main person block x=1..3, y=1..3
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) set(x, y, 1);
  // stray island x=7, y=1..2 (background object misclassified)
  set(7, 1, 0.9); set(7, 2, 0.9); set(8, 2, 0.8);
  // tiny speck tied weakly near person must also die (smaller component)
  set(5, 3, 0.6);
  const out = keepLargestPersonComponent(d, w, h);
  assert.equal(out[1 * w + 1], 1, 'person core kept');
  assert.equal(out[1 * w + 7], 0, 'stray island removed');
  assert.equal(out[2 * w + 8], 0, 'stray island removed');
  assert.equal(out[3 * w + 5], 0, 'small speck removed');
  assert.equal(out[0], 0);
});

test('keepLargestPersonComponent keeps diagonal body parts connected', () => {
  const w = 5; const h = 5;
  const d = new Float32Array(w * h);
  d[1 * w + 1] = 1; d[2 * w + 2] = 1; d[3 * w + 3] = 1; // diagonal chain (8-connected)
  const out = keepLargestPersonComponent(d, w, h);
  assert.equal(out[1 * w + 1], 1);
  assert.equal(out[2 * w + 2], 1);
  assert.equal(out[3 * w + 3], 1);
});

test('keepLargestPersonComponent is identity when mask is already one blob', () => {
  const d = new Float32Array(16).fill(0.9);
  const out = keepLargestPersonComponent(d, 4, 4);
  assert.ok(out.every((v) => Math.abs(v - 0.9) < 1e-6));
});


test('pruneThinAppendages keeps two-pixel wrist, drops one-pixel spike', () => {
  const w = 11; const h = 9;
  const d = new Float32Array(w * h);
  const set = (x, y, v=1) => { d[y*w+x]=v; };
  // torso/shoulder block
  for (let y=2;y<=6;y++) for(let x=1;x<=4;x++) set(x,y);
  // two-pixel-wide wrist reaching toward shoulder
  set(5,4); set(6,4); set(5,5); set(6,5); set(7,4); set(7,5);
  // hand/shoulder target block
  set(8,2); set(9,2); set(8,3); set(9,3);
  // one-pixel spike off torso
  set(3,1); set(3,0);
  const out = pruneThinAppendages(d,w,h);
  assert.equal(out[4*w+6],1,'two-wide wrist kept');
  assert.equal(out[5*w+7],1,'two-wide wrist end kept');
  assert.equal(out[2*w+8],1,'shoulder target kept');
  assert.equal(out[0*w+3],0,'one-pixel spike pruned');
  assert.equal(out[1*w+3],0,'one-pixel spike base pruned');
  assert.equal(out[4*w+2],1,'torso kept');
});

test('preserveEnclosedHoles keeps wrist-bicep gap transparent', () => {
  const w = 9; const h = 7;
  const d = new Float32Array(w*h);
  // ring: arm outline enclosing a hole at (4,3),(5,3)
  for(let x=2;x<=6;x++){ d[1*w+x]=1; d[5*w+x]=1; }
  for(let y=1;y<=5;y++){ d[y*w+2]=1; d[y*w+6]=1; }
  const out = preserveEnclosedHoles(d,w,h);
  assert.equal(out[3*w+4],0,'enclosed gap remains transparent');
  assert.equal(out[3*w+5],0,'enclosed gap remains transparent');
  assert.equal(out[1*w+4],1,'outline kept');
});

test('refineMask preserves enclosed hole and prunes spike', () => {
  const w=11,h=9; const d=new Float32Array(w*h);
  const set=(x,y,v=1)=>{d[y*w+x]=v;};
  for(let y=2;y<=6;y++) for(let x=1;x<=4;x++) set(x,y);
  set(5,4); set(6,4); set(5,5); set(6,5);
  // create enclosed hole: fill around (7,3)
  set(7,2); set(8,2); set(7,3,0); set(8,3); set(7,4); set(8,4);
  // ensure hole pixel currently 0
  d[3*w+7]=0;
  set(3,1); // spike-ish top pixel connected
  const out=refineMask(d,w,h);
  assert.equal(out.data[3*w+7],0,'hole not filled by refine');
  assert.equal(out.data[4*w+6],1,'wrist kept by refine');
});


test('blendMasks rescues flickering arm bridge, drops moved-away ghost', () => {
  const w = 7; const h = 3;
  const prev = new Float32Array(w*h);
  const cur = new Float32Array(w*h);
  // arm row y=1, x=1..5 solid in prev; cur loses x=3 (flicker) but neighbours remain
  for (let x=1;x<=5;x++) { prev[1*w+x]=1; cur[1*w+x]=1; }
  cur[1*w+3]=0;
  const out = blendMasks(prev, cur, w, h);
  assert.ok(out[1*w+3] >= 0.4, `flicker bridge should survive, got ${out[1*w+3]}`);
  // ghost: prev arm at x=5 only, cur empty everywhere near it
  const prev2 = new Float32Array(w*h); prev2[1*w+5]=1;
  const cur2 = new Float32Array(w*h);
  const out2 = blendMasks(prev2, cur2, w, h);
  assert.ok(out2[1*w+5] <= 0.12, `moved-away ghost should drop fast, got ${out2[1*w+5]}`);
});

test('suppressBackgroundColoredFringe kills wall-coloured tendril, keeps skin edge', () => {
  const w=7,h=3;
  const rgb=new Uint8ClampedArray(w*h*4);
  const mask=new Float32Array(w*h);
  const px=(x,y,r,g,b,a,m)=>{const i=(y*w+x)*4;rgb[i]=r;rgb[i+1]=g;rgb[i+2]=b;rgb[i+3]=a;mask[y*w+x]=m;};
  // solid body left block (skin tone), wall background top/right (pale grey)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) px(x,y,210,210,210,255,0);
  for(let y=0;y<2;y++) for(let x=0;x<3;x++) px(x,y,190,140,110,255,1);
  // tendril: wall-coloured fringe sticking right from body at y=1,x=3..4
  px(3,1,205,205,205,255,0.4); px(4,1,208,208,208,255,0.35);
  // skin fringe below body at y=2,x=1
  px(1,2,185,135,105,255,0.4);
  const out=suppressBackgroundColoredFringe(rgb, mask, w, h);
  assert.ok(out[1*w+3] < 0.2, `wall tendril should be suppressed, got ${out[1*w+3]}`);
  assert.ok(out[2*w+1] >= 0.3, `skin fringe should survive, got ${out[2*w+1]}`);
  assert.equal(out[0*w+1], 1, 'solid body untouched');
});

test('segmentationCanvasSize preserves camera aspect', () => {
  assert.deepEqual(segmentationCanvasSize(1280,720,512), {width:512,height:288});
  assert.deepEqual(segmentationCanvasSize(640,480,512), {width:512,height:384});
  assert.deepEqual(segmentationCanvasSize(720,1280,512), {width:288,height:512});
  assert.deepEqual(segmentationCanvasSize(320,240,512), {width:320,height:240});
  assert.deepEqual(segmentationCanvasSize(0,0,512), {width:512,height:288});
});

test('refineMask keeps soft two-wide arm above the matte floor', () => {
  const w=11,h=9; const d=new Float32Array(w*h);
  const set=(x,y,v=1)=>{d[y*w+x]=v;};
  for(let y=2;y<=6;y++) for(let x=1;x<=4;x++) set(x,y);
  // soft wrist 0.35 confidence, two pixels wide
  set(5,4,0.35); set(6,4,0.35); set(5,5,0.35); set(6,5,0.35); set(7,4,0.35); set(7,5,0.35);
  const out=refineMask(d,w,h);
  assert.ok(out.data[4*w+6] > 0.12, `soft wrist should survive refine, got ${out.data[4*w+6]}`);
  assert.ok(out.data[4*w+2] > 0.8, 'torso solid');
});


test('guidedFilterMask sharpens alpha at a real colour edge', () => {
  const w=5,h=1;
  // mask blurry across edge x=2; RGB jumps dark->bright at x=3
  const mask=new Float32Array([1,0.85,0.45,0.15,0]);
  const rgb=new Uint8ClampedArray([
    20,20,20,255, 20,20,20,255, 20,20,20,255, 230,230,230,255, 230,230,230,255
  ]);
  const out=guidedFilterMask(mask,rgb,w,h,{radius:1,eps:0.01});
  assert.ok(out[1] > 0.75, `body side should snap up, got ${out[1]}`);
  assert.ok(out[3] < 0.25, `wall side should snap down, got ${out[3]}`);
});

test('restoreThinBridges keeps 0.35 wrist, drops isolated 0.35 speck', () => {
  const w=11,h=9; const d=new Float32Array(w*h);
  const set=(x,y,v=1)=>{d[y*w+x]=v;};
  for(let y=2;y<=6;y++) for(let x=1;x<=3;x++) set(x,y);
  set(4,4,0.35); set(5,4,0.35); set(6,4,0.35); set(4,5,0.35); set(5,5,0.35); set(6,5,0.35);
  for(let y=2;y<=4;y++) for(let x=7;x<=8;x++) set(x,y);
  set(9,8,0.35); // isolated speck
  const out=restoreThinBridges(d,w,h);
  assert.ok(out[4*w+5] >= 0.34, `bridge restored/kept, got ${out[4*w+5]}`);
  assert.equal(out[8*w+9], 0, 'isolated soft speck removed');
});

test('resampleMask bilinearly maps a gradient', () => {
  const src=new Float32Array([0,1]); // 2x1
  const out=resampleMask(src,2,1,4,1);
  assert.ok(Math.abs(out[0]-0)<1e-6);
  assert.ok(Math.abs(out[3]-1)<1e-6);
  assert.ok(out[1]>0.1 && out[1]<0.6, `interior interp, got ${out[1]}`);
});
