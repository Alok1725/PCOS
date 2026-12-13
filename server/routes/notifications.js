import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { isUuid, checkRequiredText, checkEnum, firstError } from '../utils/validate.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

const TYPES = ['info', 'reminder', 'alert', 'tip'];

router.get('/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Notifications', 'Failed to load notifications. Please try again.'); }
});

router.patch('/:id/read', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Notification not found' });
    const { data, error } = await supabase.from('notifications').update({ is_read: true }).eq('id', req.params.id).eq('user_id', req.user.id).select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Notification not found' });
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Notifications', 'Failed to update notification. Please try again.'); }
});

router.patch('/read-all/:userId', async (req, res) => {
  try {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', req.user.id).eq('is_read', false);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) { sendServerError(res, e, 'Notifications', 'Failed to update notifications. Please try again.'); }
});

router.post('/', async (req, res) => {
  try {
    const title = checkRequiredText(req.body.title, 'title', 200);
    const message = checkRequiredText(req.body.message, 'message', 1000);
    const type = req.body.type === undefined || req.body.type === null ? { ok: true, value: 'info' } : checkEnum(req.body.type, 'type', TYPES);
    const err = firstError(title, message, type);
    if (err) return badRequest(res, err);

    const { data, error } = await supabase.from('notifications').insert({ user_id: req.user.id, title: title.value, message: message.value, type: type.value }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Notifications', 'Failed to create notification. Please try again.'); }
});

export default router;
