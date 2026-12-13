import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { checkEnum, checkOptionalText, firstError, userDay } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

// Same ids the dashboard uses
const MOODS = ['happy', 'neutral', 'sad', 'angry', 'tired'];

router.get('/:userId', async (req, res) => {
  try {
    const thirtyDaysAgo = new Date(); thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const { data, error } = await supabase
      .from('mood_logs')
      .select('*')
      .eq('user_id', req.user.id)
      .gte('log_date', thirtyDaysAgo.toISOString().split('T')[0])
      .order('log_date', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Mood', 'Failed to load mood logs. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const mood = checkEnum(req.body.mood, 'mood', MOODS);
    const notes = checkOptionalText(req.body.notes, 'notes', 2000);
    const err = firstError(mood, notes);
    if (err) return badRequest(res, err);

    const logDate = userDay(req.body?.date);
    const { data: existing, error: lookupError } = await supabase
      .from('mood_logs').select('id').eq('user_id', req.user.id).eq('log_date', logDate).limit(1).maybeSingle();
    if (lookupError) throw lookupError;
    let result;
    if (existing) {
      const { data, error } = await supabase.from('mood_logs').update({ mood: mood.value, notes: notes.value }).eq('id', existing.id).eq('user_id', req.user.id).select().single();
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await supabase.from('mood_logs').insert({ user_id: req.user.id, log_date: logDate, mood: mood.value, notes: notes.value }).select().single();
      if (error) throw error;
      result = data;
    }
    res.json(result);
  } catch (e) { sendServerError(res, e, 'Mood', 'Failed to save mood. Please try again.'); }
});

export default router;
