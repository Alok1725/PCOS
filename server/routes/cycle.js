import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { isUuid, isDateString, checkOptionalText, checkEnum, firstError } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

const FLOW = ['light', 'medium', 'heavy'];
const notFound = (res) => res.status(404).json({ error: 'Cycle log not found' });

router.get('/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('cycle_logs')
      .select('*')
      .eq('user_id', req.user.id)
      .order('start_date', { ascending: false })
      .limit(24);
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Cycle', 'Failed to load cycle logs. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const { startDate, endDate, flowIntensity, notes } = req.body;
    if (!isDateString(startDate)) return badRequest(res, 'startDate must be a date (YYYY-MM-DD)');
    if (endDate !== undefined && endDate !== null && !isDateString(endDate)) return badRequest(res, 'endDate must be a date (YYYY-MM-DD)');
    if (endDate && endDate < startDate) return badRequest(res, 'endDate cannot be before startDate');
    const flow = flowIntensity === undefined || flowIntensity === null ? { ok: true, value: 'medium' } : checkEnum(flowIntensity, 'flowIntensity', FLOW);
    const note = checkOptionalText(notes, 'notes', 2000);
    const err = firstError(flow, note);
    if (err) return badRequest(res, err);

    const { data, error } = await supabase
      .from('cycle_logs')
      .insert({ user_id: req.user.id, start_date: startDate, end_date: endDate || null, flow_intensity: flow.value, notes: note.value })
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Cycle', 'Failed to save cycle log. Please try again.'); }
});

router.patch('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return notFound(res);
    const { endDate, flowIntensity, notes } = req.body;
    const updates = {};
    if (endDate !== undefined) {
      if (endDate !== null && !isDateString(endDate)) return badRequest(res, 'endDate must be a date (YYYY-MM-DD)');
      updates.end_date = endDate;
    }
    if (flowIntensity !== undefined) {
      const flow = checkEnum(flowIntensity, 'flowIntensity', FLOW);
      if (!flow.ok) return badRequest(res, flow.error);
      updates.flow_intensity = flow.value;
    }
    if (notes !== undefined) {
      const note = checkOptionalText(notes, 'notes', 2000);
      if (!note.ok) return badRequest(res, note.error);
      updates.notes = note.value;
    }
    if (!Object.keys(updates).length) return badRequest(res, 'Nothing to update');

    // Must be the caller's own log; the end date can't be before its start date
    const { data: log, error: lookupError } = await supabase
      .from('cycle_logs').select('id, start_date').eq('id', req.params.id).eq('user_id', req.user.id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!log) return notFound(res);
    if (updates.end_date && updates.end_date < log.start_date) return badRequest(res, 'endDate cannot be before startDate');

    const { data, error } = await supabase.from('cycle_logs').update(updates).eq('id', log.id).eq('user_id', req.user.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Cycle', 'Failed to update cycle log. Please try again.'); }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return notFound(res);
    const { data, error } = await supabase.from('cycle_logs').delete().eq('id', req.params.id).eq('user_id', req.user.id).select('id');
    if (error) throw error;
    if (!data?.length) return notFound(res);
    res.json({ success: true });
  } catch (e) { sendServerError(res, e, 'Cycle', 'Failed to delete cycle log. Please try again.'); }
});

export default router;
