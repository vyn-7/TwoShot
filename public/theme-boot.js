// Runs before first paint, so a light-theme visitor never sees a dark flash.
// Kept as an external classic script because production CSP does not allow
// inline scripts.
try {
  if (localStorage.getItem('photobooth:theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
  }
} catch (err) {
  // Storage can be unavailable in private modes; the dark default is fine.
}
