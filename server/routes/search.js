import express from 'express';
import { supabase } from '../utils/db.js';
const router = express.Router();

// Make a user-supplied term safe to embed in PostgREST filters.
// - trim and cap length
// - strip characters that have meaning in PostgREST filter syntax: , ( ) * : \ and quotes
// - escape LIKE wildcards % and _ so they match literally
function sanitizeSearchTerm(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[,()*:\\"'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[%_]/g, (c) => `\\${c}`);
}

// Global search across the user's assessments and community posts.
// The user is always req.user.id; any userId query param is ignored.
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const query = sanitizeSearchTerm(req.query.q).toLowerCase();
    if (query.replace(/\\/g, '').length < 2) return res.json({ results: [] });

    const pattern = `%${query}%`;
    const results = [];

    // Search community posts (shared across users by design)
    const { data: posts, error: postsError } = await supabase
      .from('community_posts')
      .select('id, content, display_name, tags, created_at')
      .ilike('content', pattern)
      .limit(5);
    if (postsError) console.error('[Search] Community query error:', postsError);

    if (posts?.length) {
      posts.forEach(p => results.push({
        type: 'community',
        title: `${p.display_name || 'Anonymous'}: ${p.content.substring(0, 80)}...`,
        link: '/community',
        date: p.created_at,
      }));
    }

    // Search the logged-in user's own assessments
    const { data: assessments, error: assessmentsError } = await supabase
      .from('assessments')
      .select('id, risk_level, risk_score, ai_summary, created_at')
      .eq('user_id', userId)
      .or(`ai_summary.ilike.${pattern},risk_level.ilike.${pattern}`)
      .limit(5);
    if (assessmentsError) console.error('[Search] Assessment query error:', assessmentsError);

    if (assessments?.length) {
      assessments.forEach(a => results.push({
        type: 'assessment',
        title: `Assessment — ${a.risk_level} (Score: ${a.risk_score})`,
        subtitle: a.ai_summary?.substring(0, 100),
        link: `/results/${a.id}`,
        date: a.created_at,
      }));
    }

    res.json({ results });
  } catch (e) {
    console.error('[Search] Error:', e);
    res.status(500).json({ error: 'Search failed. Please try again.' });
  }
});

export default router;
