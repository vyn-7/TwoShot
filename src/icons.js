// Inline SVG icon set (no dependency, offline-safe).
// 24x24, stroke inherits text color, round caps — one visual voice.

const WRAP = (inner) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
  `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  inner + `</svg>`;

export const ICONS = {
  moon: WRAP(`<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>`),
  sun: WRAP(
    `<circle cx="12" cy="12" r="4"/>` +
    `<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`
  ),
  mic: WRAP(
    `<rect x="9" y="2" width="6" height="12" rx="3"/>` +
    `<path d="M5 10a7 7 0 0 0 14 0M12 19v3"/>`
  ),
  micOff: WRAP(
    `<path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-.2 1.1M9 9v4a3 3 0 0 0 5.4 1.8"/>` +
    `<path d="M5 10a7 7 0 0 0 11.9 5M12 19v3M3 3l18 18"/>`
  ),
  user: WRAP(
    `<circle cx="12" cy="8" r="3.5"/>` +
    `<path d="M5 20a7 7 0 0 1 14 0"/>`
  ),
  clock: WRAP(
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M12 7v5l3.5 2"/>`
  ),
  copy: WRAP(
    `<rect x="9" y="9" width="11" height="11" rx="2"/>` +
    `<path d="M5 15V5a2 2 0 0 1 2-2h10"/>`
  ),
  check: WRAP(`<path d="M4.5 12.5l5 5 10-11"/>`),
  camera: WRAP(
    `<rect x="3" y="7" width="18" height="13" rx="2"/>` +
    `<circle cx="12" cy="13" r="3.5"/>` +
    `<path d="M8.5 7l1.2-2.5h4.6L15.5 7"/>`
  ),
  back: WRAP(`<path d="M19 12H5M11 6l-6 6 6 6"/>`),
  download: WRAP(
    `<path d="M12 3v12M6.5 10.5L12 16l5.5-5.5M4 20h16"/>`
  )
};
