import { Link, useLocation } from 'react-router-dom';
import { Home, Upload, FileText, User, Stethoscope, Sun, Moon, Users, LogOut, Settings, HeartPulse, Menu, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useEffect, useRef, useState } from 'react';

// Desktop sidebar. "Upload a report" is the button above the list, so it isn't repeated here.
const navItems = [
  { name: 'Dashboard', icon: Home, path: '/dashboard' },
  { name: 'Results & history', icon: FileText, path: '/history', also: ['/results'] },
  { name: 'Consult', icon: Stethoscope, path: '/consult' },
  { name: 'Community', icon: Users, path: '/community' },
  { name: 'Profile', icon: User, path: '/profile' },
  { name: 'Settings', icon: Settings, path: '/settings' },
];

// Phone bottom bar: four destinations plus "More" for the rest.
const mobileItems = [
  { name: 'Today', icon: Home, path: '/dashboard' },
  { name: 'Results', icon: FileText, path: '/history', also: ['/results'] },
  { name: 'Upload', icon: Upload, path: '/upload' },
  { name: 'Community', icon: Users, path: '/community' },
];
const moreItems = [
  { name: 'Consult a doctor', icon: Stethoscope, path: '/consult' },
  { name: 'Profile', icon: User, path: '/profile' },
  { name: 'Settings', icon: Settings, path: '/settings' },
];

const isActivePath = (pathname, item) =>
  pathname.startsWith(item.path) || (item.also || []).some(p => pathname.startsWith(p));

import { api } from '../../lib/api';

export default function Sidebar() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { user, signOut } = useAuth();
  const [userName, setUserName] = useState('');

  useEffect(() => {
    if (!user) return;
    // Fetch user name
    api.get(`/api/profile/${user.id}`)
      .then(d => setUserName(d?.full_name?.split(' ')[0] || ''))
      .catch(() => {});
  }, [user]);

  const initials = userName ? userName[0].toUpperCase() : '?';

  // Phone "More" menu
  // Remember which page the menu was opened on, so it closes itself after navigating.
  const [moreOpenAt, setMoreOpenAt] = useState(null);
  const moreOpen = moreOpenAt === location.pathname;
  const setMoreOpen = (open) => setMoreOpenAt(open ? location.pathname : null);
  const moreRef = useRef(null);
  const moreButtonRef = useRef(null);
  const moreActive = moreItems.some(item => isActivePath(location.pathname, item));

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { setMoreOpenAt(null); moreButtonRef.current?.focus(); }
    };
    const onPointer = (e) => {
      if (!moreRef.current?.contains(e.target) && !moreButtonRef.current?.contains(e.target)) setMoreOpenAt(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [moreOpen]);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 flex-col glass-sidebar md:flex">
        {/* Wordmark */}
        <div className="h-16 px-4 flex items-center border-b border-border">
          <Link to="/dashboard" className="flex items-center gap-2 rounded-md">
            <HeartPulse className="h-6 w-6 text-primary" aria-hidden="true" />
            <span className="font-display font-semibold text-primary text-xl">CycleSync</span>
          </Link>
        </div>

        {/* User */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center font-semibold text-sm" aria-hidden="true">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{userName || 'Welcome'}</p>
              <p className="text-xs text-muted-foreground">CycleSync member</p>
            </div>
          </div>
        </div>

        {/* Quick upload */}
        <div className="px-4 pt-4">
          <Button asChild size="sm" className="w-full">
            <Link to="/upload">
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" /> Upload a report
            </Link>
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 p-4" aria-label="Main">
          {navItems.map((item) => {
            const isActive = isActivePath(location.pathname, item);
            return (
              <Button
                key={item.name}
                variant="ghost"
                className={cn(
                  'w-full justify-start',
                  isActive
                    ? 'bg-secondary text-secondary-foreground font-semibold hover:bg-secondary hover:text-secondary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                asChild
              >
                <Link to={item.path} aria-current={isActive ? 'page' : undefined}>
                  <item.icon className="mr-3 h-4 w-4" aria-hidden="true" />
                  {item.name}
                </Link>
              </Button>
            );
          })}
        </nav>

        {/* Bottom: log out and theme toggle */}
        <div className="p-4 border-t border-border space-y-1">
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log out
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </aside>

      {/* Phone bottom bar */}
      <nav
        className={cn('fixed bottom-0 w-full border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden', moreOpen ? 'z-[10000]' : 'z-50')}
        aria-label="Main"
      >
        <ul className="mx-auto flex max-w-md items-stretch justify-between px-1">
          {mobileItems.map((item) => {
            const isActive = isActivePath(location.pathname, item);
            return (
              <li key={item.name} className="flex-1">
                <Link
                  to={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-colors',
                    isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                      isActive && 'bg-secondary'
                    )}
                  >
                    <item.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span>{item.name}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              ref={moreButtonRef}
              type="button"
              onClick={() => setMoreOpen(!moreOpen)}
              aria-expanded={moreOpen}
              aria-controls="mobile-more-menu"
              className={cn(
                'flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-colors',
                moreActive || moreOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                  (moreActive || moreOpen) && 'bg-secondary'
                )}
              >
                {moreOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
              </span>
              <span>More</span>
            </button>
          </li>
        </ul>

        {moreOpen && (
          <div
            id="mobile-more-menu"
            ref={moreRef}
            className="surface-raised absolute bottom-full right-2 mb-2 w-60 rounded-xl p-1.5"
          >
            <ul>
              {moreItems.map((item) => {
                const isActive = isActivePath(location.pathname, item);
                return (
                  <li key={item.name}>
                    <Link
                      to={item.path}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm transition-colors',
                        isActive ? 'bg-secondary font-semibold text-secondary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      <item.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      {item.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="my-1.5 border-t border-border" />
            <button
              type="button"
              onClick={toggleTheme}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm transition-colors hover:bg-muted"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
            <button
              type="button"
              onClick={signOut}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm transition-colors hover:bg-muted"
            >
              <LogOut className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Log out
            </button>
          </div>
        )}
      </nav>
    </>
  );
}
