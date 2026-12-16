// Loaded first in <body> (src/layouts/Base.astro), after the Content-Security-Policy meta tag
// and before anything is drawn: follow the stored light or dark choice, else the device setting.
// A file, not an inline script, so the Content-Security-Policy needs no hash for it.
(function () {
  var t = null;
  try { t = localStorage.getItem('afp:theme'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') {
    t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', t);
})();
