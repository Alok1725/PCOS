import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

const STORAGE_KEY = 'cyclesync-theme';
// Landing and sign-in pages are always shown in the light theme.
const PUBLIC_PATHS = ['/', '/login', '/signup', '/forgot-password', '/reset-password', '/auth/callback'];
const isPublicPath = (path) => PUBLIC_PATHS.includes(path);
// Matches --background in index.css, for the mobile browser bar.
const THEME_COLOR = { light: '#F6F8FB', dark: '#0E0E10' };

// Put the theme on <html>. Transitions are paused for one frame so cards,
// buttons and borders switch together instead of fading at different speeds.
function applyTheme(theme) {
  const root = document.documentElement;
  const dark = theme === 'dark' && !isPublicPath(window.location.pathname);
  if (root.classList.contains('dark') === dark) return;
  root.classList.add('theme-switching');
  root.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? THEME_COLOR.dark : THEME_COLOR.light);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    }
    return 'light';
  });

  useEffect(() => {
    // Only the signed-in app follows the saved preference; public pages stay light.
    if (!isPublicPath(window.location.pathname)) {
      localStorage.setItem(STORAGE_KEY, theme);
    }
    applyTheme(theme);
  }, [theme]);

  // Re-apply on client-side navigation (the provider sits outside the router,
  // so it watches history instead of useLocation).
  useEffect(() => {
    const handlePathChange = () => applyTheme(theme);
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;
    history.pushState = function (...args) {
      originalPushState.apply(this, args);
      handlePathChange();
    };
    history.replaceState = function (...args) {
      originalReplaceState.apply(this, args);
      handlePathChange();
    };
    window.addEventListener('popstate', handlePathChange);
    return () => {
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
      window.removeEventListener('popstate', handlePathChange);
    };
  }, [theme]);

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  // The theme actually on screen right now (public pages are always light).
  const resolvedTheme = theme === 'dark' && !isPublicPath(window.location.pathname) ? 'dark' : 'light';

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext);
