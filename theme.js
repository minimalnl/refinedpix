// Theme switcher for stille feed: Black, White, Art (cream/sage, default).
// The stored values stay the original Dutch keys so old links and saved choices keep working:
//   zwart, wit, kunstobject. English aliases black, white, art are accepted and stored as those keys.
// Persists the visitor's choice so it survives reloads and return visits, both on the standalone
// site and when the page runs as a mini-app inside the LUKSO Grid (iframe, window.parent !== window).
//
// Storage strategy:
// 1. localStorage (primary) — works on the standalone site and in iframes when allowed
// 2. URL parameter ?theme=… (fallback) — works when localStorage is blocked or partitioned
// 3. Default: kunstobject
//
// This script runs immediately (not deferred) to apply the saved theme before the body renders,
// avoiding a flash of the wrong theme on first paint.

(function() {
  const THEME_KEY = 'qf.theme';
  const PAINT_KEY = 'refinedpix.square.paint';
  const DEFAULT_THEME = 'zwart';
  const CANONICAL = {
    zwart: 'zwart', black: 'zwart',
    wit: 'wit', white: 'wit',
    kunstobject: 'kunstobject', art: 'kunstobject',
  };
  const IN_FRAME = window.parent !== window;

  // square:<n> is a Generative Square. square-theme.js fills in its colours.
  function squareNumber(v) {
    const match = /^square:(\d{1,4})$/.exec(String(v || '').trim().toLowerCase());
    if (!match) return null;
    const n = Number(match[1]);
    return n >= 1 && n <= 1000 ? n : null;
  }

  function canonicalTheme(v) {
    if (v == null) return null;
    const square = squareNumber(v);
    if (square) return 'square:' + square;
    return CANONICAL[String(v).trim().toLowerCase()] || null;
  }

  // Read theme from URL parameter (explicit), localStorage (saved), or default (in that order)
  function getSavedTheme() {
    // Check URL parameter first — an explicit ?theme= should override saved preference
    try {
      const urlTheme = canonicalTheme(new URLSearchParams(location.search).get('theme'));
      if (urlTheme) return urlTheme;
    } catch (e) {}

    // Fall back to localStorage (saved preference)
    try {
      const saved = canonicalTheme(localStorage.getItem(THEME_KEY));
      if (saved) return saved;
    } catch (e) {
      // localStorage blocked or unavailable (e.g. Safari ITP in third-party iframe)
    }

    return DEFAULT_THEME;
  }

  // Save theme to localStorage and optionally update URL. Always the canonical Dutch key.
  function saveTheme(theme, updateUrl = true) {
    theme = canonicalTheme(theme) || DEFAULT_THEME;
    // Try localStorage
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (e) {
      // If localStorage fails (blocked or full), we'll rely on the URL parameter
      console.warn('Theme: localStorage not available, using URL parameter');
    }

    // Update URL parameter as fallback (especially important in Grid where localStorage might be blocked)
    if (updateUrl) {
      try {
        const url = new URL(location.href);
        if (theme === DEFAULT_THEME) {
          url.searchParams.delete('theme');
        } else {
          url.searchParams.set('theme', theme);
        }
        history.replaceState(null, '', url);
      } catch (e) {
        console.warn('Theme: could not update URL');
      }
    }
  }

  function setMenu(open) {
    const menu = document.getElementById('themeMenu');
    const toggle = document.querySelector('.theme-toggle');
    if (menu) menu.hidden = !open;
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function clearSquarePaint() {
    const root = document.documentElement;
    [...root.style].forEach((name) => {
      if (name.startsWith('--sq-')) root.style.removeProperty(name);
    });
    root.style.removeProperty('color-scheme');
    root.removeAttribute('data-square');
  }

  // First paint, before the wallet is known. Skipped after an explicit disconnect.
  function paintCachedSquare(n) {
    try {
      if (localStorage.getItem('rp_disconnected') === '1') return false;
      const raw = JSON.parse(localStorage.getItem(PAINT_KEY) || 'null');
      if (!raw || Number(raw.number) !== n || !raw.vars) return false;
      const root = document.documentElement;
      for (const [key, value] of Object.entries(raw.vars)) {
        if (!String(key).startsWith('--sq-') || typeof value !== 'string') continue;
        root.style.setProperty(key, value);
      }
      if (raw.scheme === 'dark' || raw.scheme === 'light') root.style.colorScheme = raw.scheme;
      return true;
    } catch (e) {
      return false;
    }
  }

  function markActive(theme) {
    document.querySelectorAll('.theme-switch button[data-theme]').forEach(btn => {
      const isActive = btn.dataset.theme === theme;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  // Apply theme to document. A Square with no cached colours shows Black
  // until square-theme.js confirms the wallet still holds it.
  function applyTheme(theme) {
    theme = canonicalTheme(theme) || DEFAULT_THEME;
    const n = squareNumber(theme);
    const painted = n ? paintCachedSquare(n) : false;
    if (painted) {
      document.documentElement.setAttribute('data-theme', 'square');
      document.documentElement.setAttribute('data-square', String(n));
    } else {
      clearSquarePaint();
      document.documentElement.setAttribute('data-theme', n ? DEFAULT_THEME : theme);
    }
    markActive(painted ? theme : (n ? DEFAULT_THEME : theme));
  }

  // Visual Black while disconnected, without forgetting a saved Square.
  function suspendSquare() {
    if (!squareNumber(getSavedTheme())) return;
    clearSquarePaint();
    document.documentElement.setAttribute('data-theme', DEFAULT_THEME);
    markActive(DEFAULT_THEME);
  }

  // An alias in the URL is rewritten to the canonical Dutch key. The default drops the param.
  function canonicalizeUrl(theme) {
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has('theme')) return;
      const raw = url.searchParams.get('theme');
      if (!canonicalTheme(raw)) return;
      if (theme === DEFAULT_THEME) url.searchParams.delete('theme');
      else if (raw !== theme) url.searchParams.set('theme', theme);
      else return;
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  // Initialize: apply saved theme immediately (before body renders)
  const currentTheme = getSavedTheme();
  applyTheme(currentTheme);
  canonicalizeUrl(currentTheme);

  // Click handler is delegated on document and registered immediately.
  // theme.js runs from <head>, before the switcher exists. Waiting for
  // DOMContentLoaded left the buttons visible but inert while deferred
  // scripts (app.js, grid-ad.js) were still loading.
  document.addEventListener('click', (e) => {
    const option = e.target.closest('.theme-switch button[data-theme]');
    if (option) {
      const theme = canonicalTheme(option.dataset.theme);
      if (!theme) return;
      if (squareNumber(theme)) {
        if (window.qfSquare && window.qfSquare.select(theme)) setMenu(false);
        return;
      }
      applyTheme(theme);
      saveTheme(theme);
      setMenu(false);
      return;
    }
    if (e.target.closest('.theme-toggle')) {
      const menu = document.getElementById('themeMenu');
      setMenu(menu ? menu.hidden : false);
      return;
    }
    if (!e.target.closest('.theme-switch')) setMenu(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setMenu(false);
  });

  // Sync button states once the switcher exists.
  // theme.js runs before the buttons, so the first applyTheme cannot mark them.
  function syncButtonStates() {
    const attr = document.documentElement.getAttribute('data-theme') || DEFAULT_THEME;
    const square = attr === 'square' ? document.documentElement.getAttribute('data-square') : '';
    markActive(square ? 'square:' + square : attr);
    setMenu(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncButtonStates);
  } else {
    syncButtonStates();
  }

  // Expose for debugging
  window.qfTheme = {
    get: getSavedTheme,
    set: (theme) => { applyTheme(theme); saveTheme(theme); },
    refresh: () => applyTheme(getSavedTheme()),
    suspendSquare,
    current: () => document.documentElement.getAttribute('data-theme'),
    inFrame: IN_FRAME,
  };
})();
