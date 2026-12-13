import { supabase } from '../utils/db.js';

// A JWT is three base64url segments. Anything else is rejected without calling Supabase.
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;

export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Never call getUser() with an empty token: supabase-js would fall back to its own stored session.
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192 || !JWT_SHAPE.test(token)) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  let result;
  try {
    // Verified by Supabase Auth: signature, expiry, and that the session still exists
    result = await supabase.auth.getUser(token);
  } catch (err) {
    console.error('[Auth] Token verification failed:', err?.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const user = result?.data?.user;
  if (result?.error || !user?.id) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  req.user = user;
  next();
};

// router.param handler: a :userId in the path must be the logged-in user.
// Routes always read req.user.id; this makes a mismatched id an explicit 403 instead of silently
// returning the caller's own data.
export const ensureSelfParam = (req, res, next, value) => {
  if (value !== req.user?.id) {
    return res.status(403).json({ error: 'You can only access your own data.' });
  }
  next();
};
