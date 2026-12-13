import express from 'express';
import { supabase } from '../utils/db.js';
import { ensureSelfParam } from '../middleware/auth.js';

const router = express.Router();
router.param('userId', ensureSelfParam);

router.get('/:userId', async (req, res) => {
  try {
    const userId = req.user.id;

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 is "no rows returned"
      throw error;
    }

    res.status(200).json(profile || {});

  } catch (error) {
    console.error('Fetch profile error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

const CYCLE_REGULARITY = ['regular', 'irregular', 'absent'];

// Validate a numeric field: null clears it; otherwise must be a finite number in [min, max]
function numberInRange(value, min, max, { integer = false } = {}) {
  if (value === null) return { ok: true, value: null };
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return { ok: false };
  if (integer && !Number.isInteger(n)) return { ok: false };
  if (n < min || n > max) return { ok: false };
  return { ok: true, value: n };
}

// Only these profile columns may be written through the API.
// Returns { updates } or { error } (400 message).
function validateProfileUpdates(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request body' };
  }
  const updates = {};

  if ('full_name' in body) {
    const v = body.full_name;
    if (v !== null && typeof v !== 'string') return { error: 'full_name must be a string' };
    updates.full_name = v === null ? null : v.trim().slice(0, 200) || null;
  }

  const numeric = [
    ['age', 1, 120, true],
    ['weight_kg', 20, 400, false],
    ['height_cm', 50, 260, false],
  ];
  for (const [field, min, max, integer] of numeric) {
    if (!(field in body)) continue;
    const r = numberInRange(body[field], min, max, { integer });
    if (!r.ok) return { error: `${field} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}` };
    updates[field] = r.value;
  }

  if ('cycle_regularity' in body) {
    const v = body.cycle_regularity;
    if (v !== null && !CYCLE_REGULARITY.includes(v)) {
      return { error: "cycle_regularity must be 'regular', 'irregular' or 'absent'" };
    }
    updates.cycle_regularity = v;
  }

  if ('last_period_date' in body) {
    const v = body.last_period_date;
    if (v !== null) {
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
        return { error: 'last_period_date must be a date (YYYY-MM-DD)' };
      }
    }
    updates.last_period_date = v;
  }

  if ('symptoms' in body) {
    const v = body.symptoms;
    if (v !== null) {
      if (!Array.isArray(v) || v.length > 50 || !v.every(x => typeof x === 'string' && x.length <= 100)) {
        return { error: 'symptoms must be an array of strings' };
      }
    }
    updates.symptoms = v;
  }

  if (Object.keys(updates).length === 0) {
    return { error: 'No valid profile fields provided' };
  }
  return { updates };
}

router.patch('/:userId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { updates, error: validationError } = validateProfileUpdates(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    // First check if profile row exists
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .single();

    let result;

    if (existing) {
      // Row exists — just UPDATE (no email needed)
      result = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', userId)
        .select()
        .single();
    } else {
      // Row doesn't exist — need to get email from auth.users for INSERT
      const { data: authUser } = await supabase.auth.admin.getUserById(userId);
      const email = authUser?.user?.email || '';

      result = await supabase
        .from('profiles')
        .insert({ id: userId, email, ...updates })
        .select()
        .single();
    }

    if (result.error) throw result.error;

    res.status(200).json(result.data);

  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

export default router;
