import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { checkInt, checkOptionalText, checkStringArray, firstError, userDay } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

router.get('/:userId', async (req, res) => {
  try {
    const thirtyDaysAgo = new Date(); thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const { data, error } = await supabase
      .from('symptom_logs')
      .select('*')
      .eq('user_id', req.user.id)
      .gte('log_date', thirtyDaysAgo.toISOString().split('T')[0])
      .order('log_date', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Symptoms', 'Failed to load symptom logs. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const { severity: rawSeverity } = req.body;
    const symptoms = checkStringArray(req.body.symptoms, 'symptoms', { maxItems: 30, maxLen: 50 });
    // The dashboard sends the number of selected symptoms (0 when all are cleared); scale is 0-10
    const severity = rawSeverity === undefined || rawSeverity === null ? { ok: true, value: null } : checkInt(rawSeverity, 'severity', 0, 10);
    const notes = checkOptionalText(req.body.notes, 'notes', 2000);
    const err = firstError(symptoms, severity, notes);
    if (err) return badRequest(res, err);

    const row = { symptoms: symptoms.value, notes: notes.value, ...(severity.value !== null ? { severity: severity.value } : {}) };
    const logDate = userDay(req.body?.date);
    const { data: existing, error: lookupError } = await supabase
      .from('symptom_logs').select('id').eq('user_id', req.user.id).eq('log_date', logDate).limit(1).maybeSingle();
    if (lookupError) throw lookupError;

    let result;
    if (existing) {
      const { data, error } = await supabase.from('symptom_logs').update(row).eq('id', existing.id).eq('user_id', req.user.id).select().single();
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await supabase.from('symptom_logs').insert({ user_id: req.user.id, log_date: logDate, ...row }).select().single();
      if (error) throw error;
      result = data;
    }
    res.json(result);
  } catch (e) { sendServerError(res, e, 'Symptoms', 'Failed to save symptoms. Please try again.'); }
});

export default router;
