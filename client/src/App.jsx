import { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { isPublicPath, loginUrl, resolvePostLoginPath, safeNext } from './lib/session';
import ErrorBoundary from './components/ErrorBoundary';
import AppNotices from './components/AppNotices';
import Landing from './pages/Landing';
import Auth, { AuthStatus } from './pages/Auth';
import AuthCallback from './pages/AuthCallback';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Onboarding from './pages/Onboarding';
import Dashboard from './pages/Dashboard';
import UploadPage from './pages/Upload';
import Results from './pages/Results';
import History from './pages/History';
import Profile from './pages/Profile';
import Consult from './pages/Consult';
import Community from './pages/Community';
import Settings from './pages/Settings';
import ChatBot from './components/ChatBot';
import OnboardingTour from './components/OnboardingTour';

const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    // Remember the page so we can come back to it after logging in.
    return <Navigate to={loginUrl({ next: location.pathname + location.search + location.hash })} replace />;
  }
  return children;
};

// Sends a signed-in person on from /login or /signup: back to the page they
// asked for, to onboarding if they haven't finished it, or to the dashboard.
function PostLoginRedirect() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    let active = true;
    const next = safeNext(new URLSearchParams(location.search).get('next'));
    const t = setTimeout(() => active && setStuck(true), 8000);
    resolvePostLoginPath(user, next).then((path) => {
      if (active) navigate(path, { replace: true });
    });
    return () => { active = false; clearTimeout(t); };
  }, [user, location.search, navigate]);

  return <AuthStatus message={stuck ? 'Still signing you in. This is taking longer than usual…' : 'Signing you in…'} />;
}

const PublicOnlyRoute = ({ children }) => {
  const { user } = useAuth();
  if (user) return <PostLoginRedirect />;
  return children;
};

// Floating helpers that belong only to the signed-in app (the chat button
// covered the landing page's medical disclaimer, and visitors aren't signed in).
function AppOverlays() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading || !user || isPublicPath(pathname)) return null;
  return (
    // A crash in a floating helper shouldn't take the page down with it.
    <ErrorBoundary fallback="none">
      <ChatBot />
      {/* The tour would sit on top of the profile form, so it waits until after onboarding */}
      {pathname !== '/onboarding' && <OnboardingTour />}
    </ErrorBoundary>
  );
}

function AppRoutes() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  return (
    <>
      {/* Keyed by path so moving to another page clears a previous page's error */}
      <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<PublicOnlyRoute><Auth isSignUp={false} /></PublicOnlyRoute>} />
          <Route path="/signup" element={<PublicOnlyRoute><Auth isSignUp={true} /></PublicOnlyRoute>} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/upload" element={<ProtectedRoute><UploadPage /></ProtectedRoute>} />
          <Route path="/results/:id" element={<ProtectedRoute><Results /></ProtectedRoute>} />
          <Route path="/history" element={<ProtectedRoute><History /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/consult" element={<ProtectedRoute><Consult /></ProtectedRoute>} />
          <Route path="/community" element={<ProtectedRoute><Community /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to={user ? '/dashboard' : '/'} replace />} />
        </Routes>
      </ErrorBoundary>
      <AppOverlays />
      <AppNotices showApiProblems={!!user && !isPublicPath(pathname)} />
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AuthProvider>
          <Router>
            <AppRoutes />
          </Router>
        </AuthProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}

export default App;
