import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { isUuid, checkRequiredText, checkOptionalText, checkEnum, firstError, userDay } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

// Same values the dashboard offers
const TIMINGS = ['morning', 'with_meal', 'evening', 'bedtime'];

const TIMING_HINTS = {
  inositol: { hint: 'Best before breakfast', icon: '🌅' },
  metformin: { hint: 'Take with food to reduce nausea', icon: '🍽️' },
  'vitamin d': { hint: 'Take with a fatty meal for better absorption', icon: '☀️' },
  spearmint: { hint: 'Drink 1-2 cups daily, any time', icon: '🌿' },
  omega: { hint: 'Take with meals to avoid fishy aftertaste', icon: '🐟' },
  zinc: { hint: 'Best taken with food, not on empty stomach', icon: '💊' },
  magnesium: { hint: 'Ideally before bedtime — aids sleep', icon: '🌙' },
  'vitamin b': { hint: 'Take in the morning for energy', icon: '⚡' },
  iron: { hint: 'Take with vitamin C, not with calcium', icon: '🩸' },
  probiotics: { hint: 'Best on an empty stomach, 30 min before meals', icon: '🦠' },
};

function getHint(name) {
  const lower = (name || '').toLowerCase();
  for (const [key, val] of Object.entries(TIMING_HINTS)) {
    if (lower.includes(key)) return val;
  }
  return { hint: 'As prescribed / as needed', icon: '💊' };
}

// GET /api/supplements/:userId — list all supplements + today's log status
router.get('/:userId', async (req, res) => {
  try {
    const today = userDay(req.query.date);
    const { data: supplements, error } = await supabase
      .from('supplements')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: true });
    if (error) throw error;

    const { data: logs } = await supabase
      .from('supplement_logs')
      .select('supplement_id, taken')
      .eq('user_id', req.user.id)
      .eq('log_date', today);

    const logMap = {};
    (logs || []).forEach(l => { logMap[l.supplement_id] = l.taken; });

    const result = (supplements || []).map(s => ({
      ...s,
      takenToday: logMap[s.id] || false,
      hint: getHint(s.name),
    }));

    res.json(result);
  } catch (e) { sendServerError(res, e, 'Supplements', 'Failed to load supplements. Please try again.'); }
});

// POST /api/supplements — add a supplement
router.post('/', async (req, res) => {
  try {
    const name = checkRequiredText(req.body.name, 'name', 100);
    const timing = req.body.timing === undefined || req.body.timing === null || req.body.timing === '' ? { ok: true, value: 'morning' } : checkEnum(req.body.timing, 'timing', TIMINGS);
    const notes = checkOptionalText(req.body.notes, 'notes', 500);
    const err = firstError(name, timing, notes);
    if (err) return badRequest(res, err);
    const { data, error } = await supabase
      .from('supplements')
      .insert({ user_id: req.user.id, name: name.value, timing: timing.value, notes: notes.value || '' })
      .select().single();
    if (error) throw error;
    res.json({ ...data, takenToday: false, hint: getHint(data.name) });
  } catch (e) { sendServerError(res, e, 'Supplements', 'Failed to add supplement. Please try again.'); }
});

// PATCH /api/supplements/:id/toggle — toggle taken today
router.patch('/:id/toggle', async (req, res) => {
  try {
    const { taken } = req.body;
    if (typeof taken !== 'boolean') return res.status(400).json({ error: 'taken must be true or false' });
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Supplement not found' });

    // The supplement must belong to the logged-in user (service-role client bypasses RLS)
    const { data: supplement, error: lookupError } = await supabase
      .from('supplements')
      .select('id')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!supplement) return res.status(404).json({ error: 'Supplement not found' });

    const today = userDay(req.body?.date);
    const { data, error } = await supabase
      .from('supplement_logs')
      .upsert(
        { supplement_id: supplement.id, user_id: req.user.id, log_date: today, taken },
        { onConflict: 'supplement_id,log_date' }
      ).select().single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Supplements', 'Failed to update supplement. Please try again.'); }
});

// DELETE /api/supplements/:id
router.delete('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Supplement not found' });
    // Today's/older logs reference the supplement: remove them first (only the caller's own)
    const { data: own, error: lookupError } = await supabase.from('supplements').select('id').eq('id', req.params.id).eq('user_id', req.user.id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!own) return res.status(404).json({ error: 'Supplement not found' });
    const { error: logsError } = await supabase.from('supplement_logs').delete().eq('supplement_id', own.id).eq('user_id', req.user.id);
    if (logsError) throw logsError;
    const { error } = await supabase.from('supplements').delete().eq('id', own.id).eq('user_id', req.user.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) { sendServerError(res, e, 'Supplements', 'Failed to delete supplement. Please try again.'); }
});

export default router;
