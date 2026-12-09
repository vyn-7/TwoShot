// Afterglow — a self-contained keepsake.
//
// The strip is the proof; Afterglow is the memory. It is one .html file with
// the selected frames embedded as data URIs, a safelight that follows the
// pointer, and prints that develop where the light lingers. No network, no
// dependencies, no server: the file opens offline in any modern browser.

const FRAME_W = 720;
const FRAME_H = 900;
const JPEG_QUALITY = 0.8;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(date) {
  const d = date instanceof Date ? date : new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
}

async function blobToDataUrl(blob) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = FRAME_W;
      canvas.height = FRAME_H;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(FRAME_W / bitmap.width, FRAME_H / bitmap.height);
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      ctx.drawImage(bitmap, (FRAME_W - w) / 2, (FRAME_H - h) / 2, w, h);
      return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    } finally {
      bitmap.close?.();
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = FRAME_W;
      canvas.height = FRAME_H;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(FRAME_W / img.naturalWidth, FRAME_H / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.drawImage(img, (FRAME_W - w) / 2, (FRAME_H - h) / 2, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function buildAfterglowHtml({
  frames = [],
  caption = '',
  roomCode = '',
  date = new Date(),
  title = 'Afterglow'
} = {}) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('Afterglow needs at least one frame.');
  }
  const images = await Promise.all(frames.map(blobToDataUrl));
  return renderAfterglowHtml({ images, caption, roomCode, date, title });
}

export function renderAfterglowHtml({
  images = [],
  caption = '',
  roomCode = '',
  date = new Date(),
  title = 'Afterglow'
} = {}) {
  const safeTitle = escapeHtml(title || 'Afterglow');
  const safeCaption = escapeHtml(caption || 'you & me, same frame');
  const safeRoom = escapeHtml(roomCode || '—');
  const safeDate = escapeHtml(formatDate(date));
  const frameCount = images.length;
  const columns = frameCount <= 1 ? 1 : 2;

  const framesHtml = images
    .map((src, index) => {
      const number = String(index + 1).padStart(2, '0');
      return (
        `<figure class="print" data-no="${number}">` +
        `<canvas class="print-canvas" width="${FRAME_W}" height="${FRAME_H}" role="img" ` +
        `aria-label="Frame ${index + 1}, drag your light across to develop"></canvas>` +
        `<img class="print-src" src="${escapeHtml(src)}" alt="Photo ${index + 1}" />` +
        `<figcaption><span>${number}</span><span class="print-mark">TWO SHOT</span></figcaption>` +
        `</figure>`
      );
    })
    .join('');

  // The generated page deliberately has no backticks or template literals in
  // its own script, so this outer template stays readable and safe.
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="dark" />
<title>${safeTitle} · Two Shot</title>
<style>
  :root {
    --paper: #0d0b09;
    --paper-2: #16120e;
    --ink: #f2eadc;
    --faint: #b7a997;
    --dim: #7d7061;
    --line: #2c241c;
    --amber: #e0a13a;
    --amber-soft: rgba(224, 161, 58, 0.22);
    color-scheme: dark;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { background: var(--paper); }
  body {
    min-height: 100vh;
    background:
      radial-gradient(900px 520px at 50% -10%, rgba(224, 161, 58, 0.10), transparent 65%),
      var(--paper);
    color: var(--ink);
    font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    overflow-x: hidden;
    cursor: none;
  }
  body::after {
    content: '';
    position: fixed;
    inset: 0;
    z-index: 40;
    pointer-events: none;
    opacity: 0.16;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.4'/%3E%3C/svg%3E");
  }
  .lamp {
    position: fixed;
    z-index: 30;
    left: 50%;
    top: 50%;
    width: 180px;
    height: 180px;
    margin: -90px 0 0 -90px;
    border-radius: 50%;
    pointer-events: none;
    background: radial-gradient(circle, rgba(255, 207, 128, 0.34) 0%, rgba(224, 161, 58, 0.14) 34%, transparent 68%);
    mix-blend-mode: screen;
    opacity: 0;
    transition: opacity 0.2s;
  }
  body.is-lit .lamp { opacity: 1; }
  .page { width: min(1060px, calc(100% - 2.5rem)); margin: 0 auto; padding: 2.4rem 0 4rem; }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.9rem;
  }
  .brand { display: flex; align-items: center; gap: 0.6rem; font-family: Georgia, serif; font-size: 1.05rem; }
  .brand svg { width: 24px; height: 24px; }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem 1.3rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.6rem;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    color: var(--dim);
  }
  .meta b { color: var(--amber); font-weight: 400; }
  .title { padding: 2.6rem 0 0.4rem; }
  .title h1 {
    font-family: Georgia, "Times New Roman", serif;
    font-weight: 500;
    font-style: italic;
    font-size: clamp(2.8rem, 7vw, 5.2rem);
    line-height: 0.95;
    letter-spacing: -0.035em;
  }
  .title p {
    margin-top: 0.9rem;
    max-width: 34rem;
    color: var(--faint);
    font-size: 0.94rem;
  }
  .hint {
    margin-top: 1.1rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.62rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--amber);
  }
  .sheet {
    margin-top: 2rem;
    background: var(--paper-2);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: clamp(0.8rem, 2.4vw, 1.4rem);
    display: grid;
    grid-template-columns: repeat(${columns}, minmax(0, 1fr));
    gap: clamp(0.55rem, 1.6vw, 0.9rem);
    box-shadow: 0 40px 90px rgba(0, 0, 0, 0.5);
  }
  .print { position: relative; background: #080706; overflow: hidden; }
  .print-canvas { display: block; width: 100%; aspect-ratio: 4 / 5; height: auto; }
  .print-src { display: none; }
  figcaption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.6rem 0.75rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.56rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(242, 234, 220, 0.66);
    background: linear-gradient(transparent, rgba(5, 4, 3, 0.72));
    pointer-events: none;
  }
  .print-mark { color: var(--amber); }
  .colophon {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.4rem;
    margin-top: 1.8rem;
    padding-top: 1.2rem;
    border-top: 1px solid var(--line);
  }
  .caption { font-family: Georgia, serif; font-style: italic; font-size: 1.35rem; }
  .credit {
    margin-top: 0.35rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.58rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--dim);
  }
  .controls { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  button {
    font: inherit;
    font-size: 0.72rem;
    letter-spacing: 0.04em;
    color: var(--faint);
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0.5rem 0.8rem;
    cursor: pointer;
  }
  button:hover { color: var(--ink); border-color: var(--faint); }
  @media (max-width: 620px) {
    .page { width: calc(100% - 1.5rem); padding-top: 1.4rem; }
    header { flex-direction: column; align-items: flex-start; }
    .title { padding-top: 1.8rem; }
    .sheet { grid-template-columns: 1fr; }
    body { cursor: auto; }
    .lamp { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    * { transition: none !important; }
  }
</style>
</head>
<body>
  <div class="lamp" aria-hidden="true"></div>
  <main class="page">
    <header>
      <span class="brand">
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" style="color:#f2eadc">
          <rect x="2.75" y="4.75" width="16.5" height="22.5" rx="2.5" fill="currentColor"/>
          <rect x="12.75" y="4.75" width="16.5" height="22.5" rx="2.5" stroke="currentColor" stroke-width="2"/>
          <circle cx="21" cy="16" r="3.6" fill="#e0a13a"/>
        </svg>
        Two Shot
      </span>
      <div class="meta">
        <span>Contact <b>${safeTitle}</b></span>
        <span>Room <b>${safeRoom}</b></span>
        <span><b>${safeDate}</b></span>
      </div>
    </header>

    <section class="title">
      <h1>${safeTitle}</h1>
      <p>A contact sheet that keeps developing. Move the safelight across a frame and hold it there — the print comes up where you linger, and stays.</p>
      <p class="hint">Drag the light · double-tap a print to develop it fully</p>
    </section>

    <section class="sheet" aria-label="Afterglow contact sheet">
      ${framesHtml}
    </section>

    <div class="colophon">
      <div>
        <p class="caption">${safeCaption}</p>
        <p class="credit">Developed by hand, in your browser · nothing uploaded</p>
      </div>
      <div class="controls">
        <button type="button" id="develop-all">Develop all</button>
        <button type="button" id="reset">Reset the sheet</button>
      </div>
    </div>
  </main>

<script>
(function () {
  var TAU = Math.PI * 2;
  var prints = [];
  var lamp = document.querySelector('.lamp');

  function coverRect(img, w, h) {
    var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    var dw = img.naturalWidth * scale;
    var dh = img.naturalHeight * scale;
    return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
  }

  function makePrint(figure) {
    var canvas = figure.querySelector('.print-canvas');
    var img = figure.querySelector('.print-src');
    var ctx = canvas.getContext('2d');
    var temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    var tctx = temp.getContext('2d');
    var state = { figure: figure, canvas: canvas, ctx: ctx, temp: temp, tctx: tctx, img: img, developed: false, raf: 0 };

    function drawLatent() {
      var r = coverRect(img, canvas.width, canvas.height);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.filter = 'brightness(0.2) sepia(0.45) contrast(1.15) blur(1.2px)';
      ctx.drawImage(img, r.x, r.y, r.w, r.h);
      ctx.restore();
      ctx.fillStyle = 'rgba(28, 16, 6, 0.42)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      var g = ctx.createRadialGradient(canvas.width * 0.5, canvas.height * 0.42, 20, canvas.width * 0.5, canvas.height * 0.5, canvas.width * 0.8);
      g.addColorStop(0, 'rgba(224, 161, 58, 0.08)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    function developAt(px, py, radius) {
      var w = canvas.width;
      var h = canvas.height;
      tctx.clearRect(0, 0, w, h);
      var r = coverRect(img, w, h);
      tctx.drawImage(img, r.x, r.y, r.w, r.h);
      tctx.globalCompositeOperation = 'destination-in';
      var mask = tctx.createRadialGradient(px, py, radius * 0.2, px, py, radius);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.72, 'rgba(0,0,0,0.92)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      tctx.fillStyle = mask;
      tctx.beginPath();
      tctx.arc(px, py, radius, 0, TAU);
      tctx.fill();
      tctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(temp, 0, 0);

      var bloom = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.1);
      bloom.addColorStop(0, 'rgba(255, 208, 132, 0.16)');
      bloom.addColorStop(1, 'rgba(255, 208, 132, 0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, w, h);
      state.developed = true;
    }

    function localPoint(event) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * canvas.width,
        y: ((event.clientY - rect.top) / rect.height) * canvas.height
      };
    }

    function scheduleDevelop(event) {
      if (state.raf) return;
      var point = localPoint(event);
      state.raf = requestAnimationFrame(function () {
        state.raf = 0;
        developAt(point.x, point.y, canvas.width * 0.19);
      });
    }

    figure.addEventListener('pointermove', scheduleDevelop);
    figure.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'touch') scheduleDevelop(event);
    });
    figure.addEventListener('dblclick', function () {
      drawLatent();
      var w = canvas.width;
      var h = canvas.height;
      developAt(w * 0.5, h * 0.5, Math.max(w, h));
      state.developed = true;
      figure.classList.add('is-developed');
    });

    function start() {
      drawLatent();
      developAt(canvas.width * 0.5, canvas.height * 0.38, canvas.width * 0.16);
      state.started = true;
    }

    if (img.complete && img.naturalWidth) start();
    else img.addEventListener('load', start, { once: true });

    return state;
  }

  function ready() {
    prints = Array.prototype.map.call(document.querySelectorAll('.print'), makePrint);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();

  window.addEventListener('pointermove', function (event) {
    document.body.classList.add('is-lit');
    lamp.style.left = event.clientX + 'px';
    lamp.style.top = event.clientY + 'px';
  }, { passive: true });
  window.addEventListener('pointerleave', function () {
    document.body.classList.remove('is-lit');
  });

  document.getElementById('develop-all').addEventListener('click', function () {
    prints.forEach(function (state) {
      var w = state.canvas.width;
      var h = state.canvas.height;
      var r = coverRect(state.img, w, h);
      state.ctx.drawImage(state.img, r.x, r.y, r.w, r.h);
      state.developed = true;
      state.figure.classList.add('is-developed');
    });
  });

  document.getElementById('reset').addEventListener('click', function () {
    prints.forEach(function (state) {
      state.figure.classList.remove('is-developed');
      var event = new Event('reset');
      state.figure.dispatchEvent(event);
      state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
      var r = coverRect(state.img, state.canvas.width, state.canvas.height);
      state.ctx.save();
      state.ctx.filter = 'brightness(0.2) sepia(0.45) contrast(1.15) blur(1.2px)';
      state.ctx.drawImage(state.img, r.x, r.y, r.w, r.h);
      state.ctx.restore();
      state.ctx.fillStyle = 'rgba(28, 16, 6, 0.42)';
      state.ctx.fillRect(0, 0, state.canvas.width, state.canvas.height);
      state.developed = false;
    });
  });
})();
</script>
</body>
</html>`;
}
