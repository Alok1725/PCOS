import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { isUuid, checkRequiredText, checkOptionalText, checkStringArray, firstError } from '../utils/validate.js';
const router = express.Router();

// Same tags the Community page offers
const TAGS = ['diet', 'exercise', 'mental_health', 'success_story', 'tips', 'question'];
const PAGE_SIZE = 20;
const MAX_PAGE = 500;

// Posts are anonymous: never send other users' ids. The client only needs to know whether a post
// is the caller's own (user_id === me) and whether the caller liked it (liked_by includes me).
function toPublicPost(post, me) {
  const likedBy = Array.isArray(post.liked_by) ? post.liked_by : [];
  return {
    ...post,
    user_id: post.user_id === me ? me : null,
    liked_by: likedBy.includes(me) ? [me] : [],
    // The count comes from liked_by, so a forged `likes` value can't inflate it
    likes: Array.isArray(post.liked_by) ? likedBy.length : (post.likes || 0),
  };
}

// Get all community posts (paginated)
router.get('/', async (req, res) => {
  try {
    const { tag } = req.query;
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) return badRequest(res, `page must be a whole number from 1 to ${MAX_PAGE}`);
    if (tag !== undefined && !TAGS.includes(tag)) return badRequest(res, `tag must be one of: ${TAGS.join(', ')}`);

    const offset = (page - 1) * PAGE_SIZE;
    let query = supabase.from('community_posts').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + PAGE_SIZE - 1);
    if (tag) query = query.contains('tags', [tag]);
    const { data, error, count } = await query;
    // Range past the last row → empty page, not an error
    if (error?.code === 'PGRST103') return res.json({ posts: [], total: count ?? 0 });
    if (error) throw error;
    res.json({ posts: (data || []).map((p) => toPublicPost(p, req.user.id)), total: count });
  } catch (e) { sendServerError(res, e, 'Community', 'Failed to load posts. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const content = checkRequiredText(req.body.content, 'content', 5000);
    const displayName = checkOptionalText(req.body.displayName, 'displayName', 50);
    const tags = req.body.tags === undefined || req.body.tags === null
      ? { ok: true, value: [] }
      : checkStringArray(req.body.tags, 'tags', { maxItems: TAGS.length, maxLen: 30, allowed: TAGS });
    const err = firstError(content, displayName, tags);
    if (err) return badRequest(res, err);

    const { data, error } = await supabase
      .from('community_posts')
      .insert({ user_id: req.user.id, display_name: displayName.value || 'Anonymous Warrior', content: content.value, tags: tags.value })
      .select()
      .single();
    if (error) throw error;
    res.json(toPublicPost(data, req.user.id));
  } catch (e) { sendServerError(res, e, 'Community', 'Failed to create post. Please try again.'); }
});

// Postgres array literal for an equality filter on liked_by
const pgArray = (ids) => `{${ids.join(',')}}`;

router.patch('/:id/like', async (req, res) => {
  try {
    const userId = req.user.id;
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Post not found' });

    // Likes are intentionally cross-user; the post just has to exist.
    // Compare-and-swap on liked_by so concurrent likes from different users aren't lost.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: post, error: lookupError } = await supabase.from('community_posts').select('id, liked_by').eq('id', req.params.id).maybeSingle();
      if (lookupError) throw lookupError;
      if (!post) return res.status(404).json({ error: 'Post not found' });

      const likedBy = Array.isArray(post.liked_by) ? post.liked_by : [];
      const newLikedBy = likedBy.includes(userId) ? likedBy.filter((id) => id !== userId) : [...new Set([...likedBy, userId])];

      let update = supabase.from('community_posts').update({ likes: newLikedBy.length, liked_by: newLikedBy }).eq('id', post.id);
      update = post.liked_by === null ? update.is('liked_by', null) : update.eq('liked_by', pgArray(likedBy));
      const { data, error } = await update.select().maybeSingle();
      if (error) throw error;
      if (data) return res.json(toPublicPost(data, userId));
      // Someone else changed the likes in between: retry with the fresh value
    }
    res.status(409).json({ error: 'This post is busy, please try again.' });
  } catch (e) { sendServerError(res, e, 'Community', 'Failed to update like. Please try again.'); }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Post not found' });
    const { data, error } = await supabase.from('community_posts').delete().eq('id', req.params.id).eq('user_id', req.user.id).select('id');
    if (error) throw error;
    if (!data?.length) return res.status(404).json({ error: 'Post not found' });
    res.json({ success: true });
  } catch (e) { sendServerError(res, e, 'Community', 'Failed to delete post. Please try again.'); }
});

export default router;
