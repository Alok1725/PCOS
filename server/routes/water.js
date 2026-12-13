import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { checkInt, userDay } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

// The dashboard counts 0-12 glasses; allow some headroom
const MAX_GLASSES = 30;

router.get('/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('water_logs')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('log_date', userDay(req.query.date))
      .maybeSingle();
    if (error) throw error;
    res.json(data || { glasses: 0 });
  } catch (e) { sendServerError(res, e, 'Water', 'Failed to load water intake. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const glasses = checkInt(req.body.glasses, 'glasses', 0, MAX_GLASSES);
    if (!glasses.ok) return badRequest(res, glasses.error);
    const { data, error } = await supabase
      .from('water_logs')
      .upsert({ user_id: req.user.id, log_date: userDay(req.body?.date), glasses: glasses.value }, { onConflict: 'user_id,log_date' })
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Water', 'Failed to save water intake. Please try again.'); }
});

export default router;
