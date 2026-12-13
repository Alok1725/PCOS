import express from 'express';
import { supabase } from '../utils/db.js';
import { isDateString } from '../utils/validate.js';
const router = express.Router();

// Same filter-safety rules as search: strip PostgREST-significant chars, escape LIKE wildcards
function sanitizeFilter(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 100).replace(/[,()*:\\"'`]/g, ' ').trim().replace(/[%_]/g, (c) => `\\${c}`);
}

const optionalString = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

// Reviews are public, but who wrote them is not: only the caller's own reviews keep their user_id
const toPublicReview = (r, me) => ({ ...r, user_id: r.user_id === me ? me : null });

// Get reviews (optionally filter by specialty/location)
router.get('/', async (req, res) => {
  try {
    const specialty = sanitizeFilter(req.query.specialty);
    const location = sanitizeFilter(req.query.location);
    let query = supabase.from('doctor_reviews').select('*').order('created_at', { ascending: false }).limit(50);
    if (specialty) query = query.ilike('specialty', `%${specialty}%`);
    if (location) query = query.ilike('location', `%${location}%`);
    const { data, error } = await query;
    if (error) throw error;
    res.json((data || []).map((r) => toPublicReview(r, req.user.id)));
  } catch (e) {
    console.error('[Reviews] Fetch error:', e);
    res.status(500).json({ error: 'Failed to load reviews. Please try again.' });
  }
});

// Post a review (always attributed to the logged-in user)
router.post('/', async (req, res) => {
  try {
    const { doctorName, specialty, location, rating, reviewText, visitDate } = req.body || {};

    if (typeof doctorName !== 'string' || !doctorName.trim()) {
      return res.status(400).json({ error: 'doctorName is required' });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'rating must be an integer from 1 to 5' });
    }
    if (doctorName.trim().length > 200) {
      return res.status(400).json({ error: 'doctorName must be at most 200 characters' });
    }
    if (reviewText !== undefined && reviewText !== null && (typeof reviewText !== 'string' || reviewText.length > 5000)) {
      return res.status(400).json({ error: 'reviewText must be text of at most 5000 characters' });
    }
    if (visitDate !== undefined && visitDate !== null && visitDate !== '' && !isDateString(visitDate)) {
      return res.status(400).json({ error: 'visitDate must be a date (YYYY-MM-DD)' });
    }

    const { data, error } = await supabase
      .from('doctor_reviews')
      .insert({
        user_id: req.user.id,
        doctor_name: doctorName.trim().slice(0, 200),
        specialty: optionalString(specialty, 100),
        location: optionalString(location, 200),
        rating,
        review_text: optionalString(reviewText, 5000),
        visit_date: visitDate || null,
      })
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) {
    console.error('[Reviews] Insert error:', e);
    res.status(500).json({ error: 'Failed to post review. Please try again.' });
  }
});

export default router;
