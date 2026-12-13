import express from 'express';
import { supabase } from '../utils/db.js';
import { analyzeHealthData } from '../services/groqService.js';
import { isUuid } from '../utils/validate.js';

const router = express.Router();

// Report text sent to the AI is capped (a long PDF must not become a huge, expensive prompt)
const MAX_REPORT_CHARS = 20000;
// Placeholders written by the upload route when nothing could be read from the file
const isUnreadable = (text) =>
  typeof text !== 'string' || text.trim().length < 20 || /^\[(Extraction failed|Vision analysis unavailable)/.test(text.trim());

router.post('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const { usgReportId, bloodReportId } = req.body;

    if (!usgReportId && !bloodReportId) {
      return res.status(400).json({ error: 'At least one report must be provided' });
    }
    for (const id of [usgReportId, bloodReportId]) {
      if (id !== undefined && id !== null && id !== '' && !isUuid(id)) {
        return res.status(404).json({ error: 'Report not found' });
      }
    }

    // 1. Fetch User Profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      console.error('Profile fetch error:', profileError);
      return res.status(404).json({ error: 'User profile not found' });
    }

    // 2. Fetch Report Texts
    let usgReportText = null;
    let bloodReportText = null;

    // Reports must belong to the logged-in user (service-role client bypasses RLS)
    const fetchOwnReport = async (reportId) => {
      const { data, error } = await supabase
        .from('reports')
        .select('id, ocr_extracted_text')
        .eq('id', reportId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    };

    if (usgReportId) {
      const usgData = await fetchOwnReport(usgReportId);
      if (!usgData) return res.status(404).json({ error: 'Report not found' });
      usgReportText = usgData.ocr_extracted_text;
    }

    if (bloodReportId) {
      const bloodData = await fetchOwnReport(bloodReportId);
      if (!bloodData) return res.status(404).json({ error: 'Report not found' });
      bloodReportText = bloodData.ocr_extracted_text;
    }

    // Nothing readable in any of the reports: don't produce an assessment from no data
    const provided = [usgReportId ? usgReportText : undefined, bloodReportId ? bloodReportText : undefined].filter(t => t !== undefined);
    if (provided.every(isUnreadable)) {
      return res.status(422).json({ error: "We couldn't read any text from your report. Please upload a clearer photo or a PDF with selectable text." });
    }
    const forPrompt = (t) => (isUnreadable(t) ? null : t.slice(0, MAX_REPORT_CHARS));

    // 3. Call AI provider (result is validated; nothing is saved if it is unusable)
    let analysisResult;
    try {
      analysisResult = await analyzeHealthData(profile, forPrompt(bloodReportText), forPrompt(usgReportText));
    } catch (aiError) {
      if (aiError.code === 'AI_UNAVAILABLE') {
        return res.status(503).json({ error: 'The AI service is unavailable right now. Please try again in a few minutes.' });
      }
      if (aiError.code === 'AI_BAD_OUTPUT') {
        return res.status(502).json({ error: 'The AI returned an unusable result. Please try again.' });
      }
      throw aiError;
    }

    // 4. Save Assessment
    const { data: assessment, error: assessmentError } = await supabase
      .from('assessments')
      .insert([{
        user_id: userId,
        usg_report_id: usgReportId || null,
        blood_report_id: bloodReportId || null,
        risk_level: analysisResult.risk_level,
        risk_score: analysisResult.risk_score,
        ai_summary: analysisResult.ai_summary
      }])
      .select()
      .single();

    if (assessmentError) {
      console.error('Assessment insert error:', assessmentError.code, assessmentError.message);
      return res.status(500).json({ error: 'Failed to save assessment' });
    }

    // 5. Save Recommendations
    const recsToInsert = [];
    const categories = ['diet', 'exercise', 'lifestyle', 'medical'];

    categories.forEach(category => {
      if (analysisResult.recommendations && analysisResult.recommendations[category]) {
        analysisResult.recommendations[category].forEach(rec => {
          recsToInsert.push({
            assessment_id: assessment.id,
            category,
            title: rec.title,
            description: rec.description,
            frequency: rec.frequency
          });
        });
      }
    });

    if (recsToInsert.length > 0) {
      // (titles/descriptions are already type-checked and length-capped by parseAnalysisResult)
      const { error: recsError } = await supabase
        .from('recommendations')
        .insert(recsToInsert);
      
      if (recsError) {
         console.error('Recommendation insert error:', recsError.code, recsError.message);
        // We can swallow this error and still return the assessment, but let's log it
      }
    }
    
    // Updates report with parsed values
    if(bloodReportId && analysisResult.parsed_values) {
       const { error: parsedError } = await supabase
         .from('reports')
         .update({ parsed_values: analysisResult.parsed_values })
         .eq('id', bloodReportId)
         .eq('user_id', userId);
       if (parsedError) console.error('Parsed values update error:', parsedError.code, parsedError.message);
    }
    
    // 6. Return Data
    res.status(200).json({
      assessment,
      parsed_values: analysisResult.parsed_values,
      recommendations: analysisResult.recommendations
    });

  } catch (error) {
    console.error('Analyze route error:', error?.code, error?.message);
    res.status(500).json({ error: 'Analysis failed. Please try again.' });
  }
});

export default router;
