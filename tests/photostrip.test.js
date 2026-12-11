import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STRIP_FRAME_LAYOUTS,
  STRIP_THEMES,
  computeStripGeometry,
  drawCoverInto,
  getLayoutDescriptor
} from '../src/photostrip.js';

function assertNoCellCollisions(geometry) {
  for (let i = 0; i < geometry.cells.length; i++) {
    const a = geometry.cells[i];
    assert.ok(a.x >= 0 && a.y >= 0);
    assert.ok(a.x + a.w <= geometry.canvasW);
    assert.ok(a.y + a.h <= geometry.canvasH);
    for (let j = i + 1; j < geometry.cells.length; j++) {
      const b = geometry.cells[j];
      const separated = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(separated, `cells ${i} and ${j} overlap`);
    }
  }
}

test('STRIP_THEMES has required color themes and defaults', () => {
  assert.ok(Array.isArray(STRIP_THEMES));
  assert.ok(STRIP_THEMES.length >= 3);
  const whiteTheme = STRIP_THEMES.find((t) => t.id === 'white');
  assert.ok(whiteTheme);
  assert.equal(whiteTheme.bg, '#ffffff');
});

test('frame layout choices include grids and single-column strips', () => {
  const ids = STRIP_FRAME_LAYOUTS.map((item) => item.id);
  for (const id of ['4x1', '2x2', '1x4', '3x2', '4x2', '3x3', '2x3', '2x4']) {
    assert.ok(ids.includes(id), `missing frame layout ${id}`);
  }
  assert.ok(!ids.includes('vertical'));
  assert.ok(!ids.includes('horizontal'));
});

test('3x2 layout creates two collision-free rows', () => {
  const geometry = computeStripGeometry(6, '3x2');
  assert.equal(geometry.cells.length, 6);
  assert.equal(new Set(geometry.cells.map((cell) => cell.y)).size, 2);
  assert.equal(new Set(geometry.cells.map((cell) => cell.x)).size, 3);
  assertNoCellCollisions(geometry);
});

test('horizontal layouts keep every frame on one row with a real gutter', () => {
  for (const layout of ['4x1', 'horizontal']) {
    const geometry = computeStripGeometry(4, layout);
    assert.equal(geometry.cells.length, 4);
    assert.equal(new Set(geometry.cells.map((cell) => cell.y)).size, 1);
    for (let i = 1; i < geometry.cells.length; i++) {
      const gutter = geometry.cells[i].x - (geometry.cells[i - 1].x + geometry.cells[i - 1].w);
      assert.ok(gutter >= 20, `${layout} gutter is too small: ${gutter}`);
    }
    assertNoCellCollisions(geometry);
  }
});

test('2x2 renders two over two, distinct from 4x1 one row', () => {
  const g22 = computeStripGeometry(4, '2x2');
  assert.equal(new Set(g22.cells.map((c) => c.x)).size, 2);
  assert.equal(new Set(g22.cells.map((c) => c.y)).size, 2);
  // 2x2 order: top-left, top-right, bottom-left, bottom-right
  assert.ok(g22.cells[2].y > g22.cells[0].y && g22.cells[2].x === g22.cells[0].x);
  assertNoCellCollisions(g22);

  const g41 = computeStripGeometry(4, '4x1');
  assert.equal(new Set(g41.cells.map((c) => c.x)).size, 4);
  assert.equal(new Set(g41.cells.map((c) => c.y)).size, 1);
  assert.notEqual(g22.canvasW, g41.canvasW);
  assert.notEqual(g22.canvasH, g41.canvasH);
});

test('strip footer always shows the site URL, caption is separate', async () => {
  const { stripFooterText, stripCaptionText, STRIP_SITE_URL } = await import('../src/photostrip.js');
  assert.equal(STRIP_SITE_URL, 'two-shot-photobooth.vercel.app');
  // Footer never depends on caption: URL stays even when a caption exists.
  assert.ok(stripFooterText('').startsWith('two-shot-photobooth.vercel.app'));
  assert.ok(stripFooterText('My caption').startsWith('two-shot-photobooth.vercel.app'));
  assert.ok(!stripFooterText('My caption').includes('My caption'));
  assert.equal(stripCaptionText('  My caption  '), 'My caption');
  assert.equal(stripCaptionText(''), '');
});

test('unknown layout ids fall back safely to a vertical strip', () => {
  assert.equal(getLayoutDescriptor('does-not-exist').id, 'vertical');
  assert.equal(computeStripGeometry(2, 'does-not-exist').cells.length, 2);
});

test('strip themes include structural designs, not only color swaps', () => {
  const designs = new Set(STRIP_THEMES.map((theme) => theme.design));
  for (const design of ['film', 'ticket', 'editorial']) {
    assert.ok(designs.has(design), `missing ${design} strip design`);
  }
});

test('drawCoverInto clips cover-fit media to its cell', () => {
  const calls = [];
  const ctx = {
    save() { calls.push('save'); },
    beginPath() { calls.push('beginPath'); },
    rect(...args) { calls.push(['rect', ...args]); },
    clip() { calls.push('clip'); },
    drawImage(...args) { calls.push(['drawImage', ...args]); },
    restore() { calls.push('restore'); }
  };
  drawCoverInto(ctx, { width: 200, height: 100 }, { x: 10, y: 20, w: 100, h: 100 });
  assert.deepEqual(calls.slice(0, 4), ['save', 'beginPath', ['rect', 10, 20, 100, 100], 'clip']);
  assert.equal(calls.at(-1), 'restore');
});

test('3x3 layout creates three collision-free rows of three', () => {
  const g = computeStripGeometry(9, '3x3');
  assert.equal(g.cells.length, 9);
  assert.equal(new Set(g.cells.map((c) => c.x)).size, 3);
  assert.equal(new Set(g.cells.map((c) => c.y)).size, 3);
  assertNoCellCollisions(g);
});

test('solo-only 1x4 geometry is a single column of four', async () => {
  const { getLayoutDescriptor } = await import('../src/photostrip.js');
  // 1x4 is a room.js solo layout; geometry falls back to vertical column
  // with count-driven rows, which is exactly one column.
  const g = computeStripGeometry(4, 'vertical');
  assert.equal(new Set(g.cells.map((c) => c.x)).size, 1);
  assert.equal(new Set(g.cells.map((c) => c.y)).size, 4);
  assert.equal(getLayoutDescriptor('3x3').cols, 3);
});

test('1x4 renders one column of four, distinct from 4x1', () => {
  const g14 = computeStripGeometry(4, '1x4');
  assert.equal(new Set(g14.cells.map((c) => c.x)).size, 1);
  assert.equal(new Set(g14.cells.map((c) => c.y)).size, 4);
  assert.ok(g14.canvasH > g14.canvasW, '1x4 must be portrait');
  assertNoCellCollisions(g14);
});

test('2x3 and 2x4 render distinct tall grids', () => {
  const g23 = computeStripGeometry(6, '2x3');
  assert.equal(new Set(g23.cells.map((c) => c.x)).size, 2);
  assert.equal(new Set(g23.cells.map((c) => c.y)).size, 3);
  assertNoCellCollisions(g23);
  const g24 = computeStripGeometry(8, '2x4');
  assert.equal(new Set(g24.cells.map((c) => c.x)).size, 2);
  assert.equal(new Set(g24.cells.map((c) => c.y)).size, 4);
  assert.ok(g24.canvasH > g24.canvasW, '2x4 must be portrait');
  assertNoCellCollisions(g24);
  assert.notEqual(g23.canvasH, g24.canvasH);
});
