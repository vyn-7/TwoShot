// In-app Afterglow preview.
//
// The downloadable keepsake is a standalone HTML file, but previewing it in
// an iframe would inherit this page's CSP and block its inline script. The
// preview therefore recreates the same safelight/develop interaction with
// local canvases. Blobs never leave the tab; the generated file is built
// separately only when the visitor asks to download it.

const FRAME_W = 720;
const FRAME_H = 900;
const TAU = Math.PI * 2;

function coverRect(img, w, h) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
}

function drawLatent(state) {
  const { canvas, ctx, img } = state;
  if (!img.naturalWidth) return;
  const w = canvas.width;
  const h = canvas.height;
  const r = coverRect(img, w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.filter = 'brightness(0.2) sepia(0.45) contrast(1.15) blur(1.2px)';
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  ctx.restore();
  ctx.fillStyle = 'rgba(28, 16, 6, 0.42)';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.5, w * 0.8);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function developAt(state, px, py, radius) {
  const { canvas, ctx, temp, tctx, img } = state;
  if (!img.naturalWidth) return;
  const w = canvas.width;
  const h = canvas.height;
  tctx.clearRect(0, 0, w, h);
  const r = coverRect(img, w, h);
  tctx.drawImage(img, r.x, r.y, r.w, r.h);
  tctx.globalCompositeOperation = 'destination-in';
  const mask = tctx.createRadialGradient(px, py, radius * 0.2, px, py, radius);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(0.72, 'rgba(0,0,0,0.92)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  tctx.fillStyle = mask;
  tctx.beginPath();
  tctx.arc(px, py, radius, 0, TAU);
  tctx.fill();
  tctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(temp, 0, 0);

  const bloom = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.1);
  bloom.addColorStop(0, 'rgba(255, 208, 132, 0.16)');
  bloom.addColorStop(1, 'rgba(255, 208, 132, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, w, h);
  state.developed = true;
  state.figure.classList.add('is-developed');
}

function developAll(state) {
  const { canvas, ctx, img } = state;
  if (!img.naturalWidth) return;
  const r = coverRect(img, canvas.width, canvas.height);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  state.developed = true;
  state.figure.classList.add('is-developed');
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountAfterglowPreview(container, { frames = [], caption = '', roomCode = '' } = {}) {
  if (!container) throw new Error('Afterglow preview needs a container.');
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('Afterglow needs at least one frame.');
  }

  container.innerHTML = '';
  container.classList.remove('is-lit');
  container.style.removeProperty('--ag-x');
  container.style.removeProperty('--ag-y');

  const urls = [];
  const states = [];
  const rafHandles = new Set();
  let disposed = false;

  const shell = el('div', 'ag-shell');
  const stage = el('div', 'ag-stage');
  const sheet = el('div', 'ag-sheet');
  sheet.setAttribute('role', 'group');
  sheet.setAttribute('aria-label', 'Afterglow contact sheet preview');

  const lamp = el('div', 'ag-lamp');
  lamp.setAttribute('aria-hidden', 'true');

  frames.forEach((blob, index) => {
    const number = String(index + 1).padStart(2, '0');
    const figure = el('figure', 'ag-print');
    const canvas = document.createElement('canvas');
    canvas.width = FRAME_W;
    canvas.height = FRAME_H;
    canvas.className = 'ag-print-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Frame ${index + 1}. Move the light across to develop it.`);

    const img = new Image();
    img.className = 'ag-source';
    img.alt = '';
    img.decoding = 'async';
    const url = URL.createObjectURL(blob);
    urls.push(url);
    img.src = url;

    const figcaption = el('figcaption');
    figcaption.append(el('span', null, number), el('span', 'ag-print-mark', 'TWO SHOT'));
    figure.append(canvas, img, figcaption);
    sheet.appendChild(figure);

    const temp = document.createElement('canvas');
    temp.width = FRAME_W;
    temp.height = FRAME_H;
    const state = {
      figure,
      canvas,
      ctx: canvas.getContext('2d'),
      temp,
      tctx: temp.getContext('2d'),
      img,
      developed: false
    };
    states.push(state);

    const start = () => {
      if (disposed || !img.naturalWidth) return;
      drawLatent(state);
      // A small developed patch is the affordance: the sheet is not blank,
      // it is waiting for the light.
      developAt(state, canvas.width * 0.5, canvas.height * 0.38, canvas.width * 0.16);
    };
    if (img.complete && img.naturalWidth) start();
    else img.addEventListener('load', start, { once: true });
  });

  stage.append(sheet, lamp);

  const foot = el('div', 'ag-foot');
  const copy = el('div', 'ag-copy');
  copy.append(
    el('p', 'ag-caption', caption || 'you & me, same frame'),
    el(
      'p',
      'ag-credit',
      `${roomCode ? `Room ${roomCode} · ` : ''}Developed by hand, in your browser · nothing uploaded`
    )
  );
  const controls = el('div', 'ag-controls');
  const allBtn = el('button', 'btn btn-small', 'Develop all');
  allBtn.type = 'button';
  const resetBtn = el('button', 'btn btn-small btn-ghost', 'Reset the sheet');
  resetBtn.type = 'button';
  controls.append(allBtn, resetBtn);
  foot.append(copy, controls);
  shell.append(stage, foot);
  container.appendChild(shell);

  function scheduleDevelop(state, event) {
    if (disposed) return;
    const rect = state.canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * state.canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * state.canvas.height;
    const handle = requestAnimationFrame(() => {
      rafHandles.delete(handle);
      developAt(state, px, py, state.canvas.width * 0.19);
    });
    rafHandles.add(handle);
  }

  function onPointerMove(event) {
    if (disposed) return;
    container.classList.add('is-lit');
    const stageRect = stage.getBoundingClientRect();
    container.style.setProperty('--ag-x', `${event.clientX - stageRect.left}px`);
    container.style.setProperty('--ag-y', `${event.clientY - stageRect.top}px`);

    for (const state of states) {
      const rect = state.canvas.getBoundingClientRect();
      if (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      ) {
        scheduleDevelop(state, event);
        break;
      }
    }
  }

  function onPointerLeave() {
    container.classList.remove('is-lit');
  }

  allBtn.addEventListener('click', () => {
    for (const state of states) developAll(state);
  });
  resetBtn.addEventListener('click', () => {
    for (const state of states) drawLatent(state);
  });
  container.addEventListener('pointermove', onPointerMove, { passive: true });
  container.addEventListener('pointerleave', onPointerLeave);
  container.addEventListener('pointerdown', onPointerMove, { passive: true });

  return function cleanup() {
    disposed = true;
    container.removeEventListener('pointermove', onPointerMove);
    container.removeEventListener('pointerleave', onPointerLeave);
    container.removeEventListener('pointerdown', onPointerMove);
    for (const handle of rafHandles) cancelAnimationFrame(handle);
    rafHandles.clear();
    for (const url of urls) URL.revokeObjectURL(url);
    container.classList.remove('is-lit');
    container.innerHTML = '';
  };
}
