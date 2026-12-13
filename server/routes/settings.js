import express from 'express';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
const router = express.Router();
router.param('userId', ensureSelfParam);

const BOOLEAN_SETTINGS = ['remind_symptoms', 'remind_water', 'remind_mood', 'email_digest'];

// Only known settings, with the right types. The client sends back the whole row it loaded
// (id, user_id, created_at...), so unknown keys are ignored rather than rejected.
function validateSettings(body) {
  const updates = {};
  for (const key of BOOLEAN_SETTINGS) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'boolean') return { error: `${key} must be true or false` };
    updates[key] = body[key];
  }
  if (body.reminder_time !== undefined) {
    if (typeof body.reminder_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.reminder_time)) {
      return { error: 'reminder_time must be a time (HH:MM)' };
    }
    updates.reminder_time = body.reminder_time;
  }
  return { updates };
}

router.get('/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', req.user.id)
      .single();

    if (error && error.code === 'PGRST116') {
      return res.json({ remind_symptoms: true, remind_water: true, remind_mood: true, reminder_time: '09:00', email_digest: false });
    }
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Settings'); }
});

router.put('/:userId', async (req, res) => {
  try {
    const { updates, error: validationError } = validateSettings(req.body);
    if (validationError) return badRequest(res, validationError);
    const { data, error } = await supabase
      .from('user_settings')
      .upsert({
        ...updates,
        user_id: req.user.id,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' })
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) { sendServerError(res, e, 'Settings'); }
});

// Storage object path for a reports.file_url value (new rows store the path;
// older rows stored a public URL ending in /object/public/reports/<path>)
function storagePathFromFileUrl(fileUrl) {
  if (typeof fileUrl !== 'string' || !fileUrl) return null;
  const marker = '/object/public/reports/';
  const i = fileUrl.indexOf(marker);
  if (i !== -1) return decodeURIComponent(fileUrl.slice(i + marker.length).split('?')[0]);
  if (fileUrl.includes('://')) return null; // e.g. storage-upload-failed://
  return fileUrl;
}

// Missing table (e.g. an optional migration was never run) — skip it rather than fail
const isMissingTable = (err) => ['42P01', 'PGRST205'].includes(err?.code);

// Delete all of the logged-in user's data. Order matters: child rows before parents
// (recommendations → assessments → reports → profiles have no ON DELETE CASCADE).
router.delete('/:userId', async (req, res) => {
  try {
    const userId = req.user.id;
    const failures = [];
    const run = async (label, promise) => {
      const { error } = await promise;
      if (error && !isMissingTable(error)) {
        console.error(`[Settings] Delete ${label} failed:`, error);
        failures.push(label);
      }
    };

    // Recommendations are keyed by assessment, not user
    const { data: assessments, error: aErr } = await supabase.from('assessments').select('id').eq('user_id', userId);
    if (aErr) throw aErr;
    const assessmentIds = (assessments || []).map(a => a.id);
    if (assessmentIds.length) {
      await run('recommendations', supabase.from('recommendations').delete().in('assessment_id', assessmentIds));
    }
    await run('assessments', supabase.from('assessments').delete().eq('user_id', userId));

    // Report files in the private storage bucket, then the report rows
    const { data: reports, error: rErr } = await supabase.from('reports').select('file_url').eq('user_id', userId);
    if (rErr) throw rErr;
    // Only objects inside the caller's own folder: file_url is user-writable through the
    // reports RLS policies, so a row could point at someone else's file.
    const paths = new Set((reports || [])
      .map(r => storagePathFromFileUrl(r.file_url))
      .filter(p => typeof p === 'string' && p.startsWith(`${userId}/`) && !p.includes('..')));
    // Plus anything in the folder that no row points at
    const { data: files, error: listError } = await supabase.storage.from('reports').list(userId, { limit: 1000 });
    if (listError) throw listError;
    for (const f of files || []) paths.add(`${userId}/${f.name}`);
    if (paths.size) {
      const { error: storageError } = await supabase.storage.from('reports').remove([...paths]);
      if (storageError) {
        console.error('[Settings] Storage cleanup failed:', storageError);
        failures.push('report files');
      }
    }
    await run('reports', supabase.from('reports').delete().eq('user_id', userId));

    const userTables = [
      'supplement_logs', 'supplements', 'symptom_logs', 'water_logs', 'mood_logs', 'cycle_logs',
      'community_posts', 'doctor_reviews', 'notifications', 'chat_history', 'user_settings',
    ];
    for (const table of userTables) {
      await run(table, supabase.from(table).delete().eq('user_id', userId));
    }

    // profiles is keyed by id (= auth user id), not user_id
    await run('profiles', supabase.from('profiles').delete().eq('id', userId));

    if (failures.length) {
      return res.status(500).json({ error: 'Some of your data could not be deleted. Please try again.' });
    }
    // Last, and only once all the data is gone: the sign-in account itself
    const { error: authError } = await supabase.auth.admin.deleteUser(userId);
    if (authError) throw authError;
    res.json({ success: true });
  } catch (e) { sendServerError(res, e, 'Settings', 'Failed to delete your account. Please try again.'); }
});

export default router;
