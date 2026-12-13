import express from 'express';
import { supabase } from '../utils/db.js';
import { ensureSelfParam } from '../middleware/auth.js';
import { isUuid } from '../utils/validate.js';

const router = express.Router();
router.param('userId', ensureSelfParam);

// Assessment rows are user-insertable through RLS, so a row could reference someone else's report.
// The service-role embed would then return that report: drop any embedded report not owned by the caller.
function ownReportOrNull(report, userId) {
  if (!report || report.user_id !== userId) return null;
  const { user_id, ...rest } = report;
  return rest;
}

router.get('/:userId', async (req, res) => {
  try {
    const { data: assessments, error } = await supabase
      .from('assessments')
      .select(`
        *,
        usg_report:usg_report_id(file_url, report_type, user_id),
        blood_report:blood_report_id(file_url, report_type, user_id)
      `)
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const userId = req.user.id;
    res.status(200).json((assessments || []).map(a => ({
      ...a,
      usg_report: ownReportOrNull(a.usg_report, userId),
      blood_report: ownReportOrNull(a.blood_report, userId),
    })));
  } catch (error) {
    console.error('Fetch assessments error:', error);
    res.status(500).json({ error: 'Failed to fetch assessments' });
  }
});

router.get('/detail/:assessmentId', async (req, res) => {
  try {
    const { assessmentId } = req.params;
    if (!isUuid(assessmentId)) return res.status(404).json({ error: 'Assessment not found' });

    const { data: assessment, error: assessmentError } = await supabase
      .from('assessments')
      .select(`*, usg_report:usg_report_id(*), blood_report:blood_report_id(*)`)
      .eq('id', assessmentId)
      .eq('user_id', req.user.id)
      .single();

    // Not found for this user (or malformed id) → 404, not 500
    if (assessmentError?.code === 'PGRST116' || assessmentError?.code === '22P02') {
      return res.status(404).json({ error: 'Assessment not found' });
    }
    if (assessmentError) throw assessmentError;

    const { data: recommendations, error: recError } = await supabase
      .from('recommendations')
      .select('*')
      .eq('assessment_id', assessment.id);

    if (recError) throw recError;

    const { data: profile } = await supabase
      .from('profiles')
      .select('age, weight_kg, height_cm')
      .eq('id', req.user.id)
      .single();

    const ownAssessment = {
      ...assessment,
      usg_report: ownReportOrNull(assessment.usg_report, req.user.id),
      blood_report: ownReportOrNull(assessment.blood_report, req.user.id),
    };
    res.status(200).json({ assessment: ownAssessment, recommendations, profile: profile || {} });
  } catch (error) {
    console.error('Fetch assessment detail error:', error);
    res.status(500).json({ error: 'Failed to fetch assessment detail' });
  }
});

export default router;
