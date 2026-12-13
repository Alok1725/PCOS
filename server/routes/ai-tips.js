import express from 'express';
import { getChatCompletion } from '../services/aiProvider.js';
import { supabase } from '../utils/db.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { clip, numOrNull, riskLevelOrUnknown, checkStringArray } from '../utils/validate.js';

const router = express.Router();

// Single-line, bounded text to embed in a prompt
const promptText = (v, max) => clip(v, max).replace(/[\r\n`]+/g, ' ').trim();

// Helper to safely parse JSON from model output
function safeJsonParse(text, defaultVal = {}) {
  try {
    const clean = text.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    return defaultVal;
  }
}

// Generate AI tips based on user's PCOS status
router.post('/tips', async (req, res) => {
  try {
    const riskLevel = riskLevelOrUnknown(req.body.riskLevel);
    const category = promptText(req.body.category, 50);
    let symptoms = [];
    if (req.body.symptoms !== undefined && req.body.symptoms !== null) {
      const check = checkStringArray(req.body.symptoms, 'symptoms', { maxItems: 30, maxLen: 50 });
      if (!check.ok) return badRequest(res, check.error);
      symptoms = check.value.map(x => promptText(x, 50));
    }

    const prompt = `You are a women's health expert specializing in PCOS management.

Patient context:
- PCOS Risk Level: ${riskLevel}
- Current symptoms: ${symptoms.join(', ') || 'none specified'}
- Category requested: ${category || 'general'}

Generate 5 unique, practical, and specific health tips for this patient. Each tip should be actionable and different from generic advice. Include a mix of:
- Dietary tips (specific foods, recipes, timing)
- Lifestyle hacks (sleep, stress, skincare)
- Exercise suggestions
- Mental health tips
- Hormone-balancing natural remedies

Respond ONLY with a JSON array:
[
  { "title": "<short catchy title>", "tip": "<2-3 sentence detailed actionable tip>", "emoji": "<relevant emoji>", "category": "diet|exercise|lifestyle|mental_health|remedy" }
]

Rules:
- Be specific (e.g., "Drink spearmint tea twice daily" not "Drink herbal tea")
- Include scientific reasoning briefly where helpful
- Make tips interesting and varied, not just platitudes
- For PCOS positive: focus on insulin resistance, inflammation
- For at_risk: focus on prevention  
- For none: focus on general wellness
- JSON only, no markdown`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON array. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      maxTokens: 1500,
      jsonMode: true,
    });

    const parsed = safeJsonParse(completion.text, []);
    const tips = Array.isArray(parsed) ? parsed : parsed.tips || parsed.data || [];
    res.json({ tips });
  } catch (e) {
    sendServerError(res, e, 'AI Tips', 'Failed to generate tips. Please try again.');
  }
});

// Generate AI motivational quote
router.post('/quote', async (req, res) => {
  try {
    const { riskLevel } = req.body;
    const userName = promptText(req.body.userName, 80);

    const prompt = `Generate 1 unique motivational wellness quote for a woman ${
      riskLevel === 'pcos_positive'
        ? 'managing PCOS'
        : riskLevel === 'at_risk'
        ? 'focused on health prevention'
        : 'maintaining wellness'
    }. ${userName ? `Her name is ${userName}.` : ''}

Respond with JSON: { "quote": "<inspiring quote>", "author": "<attribution or 'CycleSync AI'>" }

Make it empowering, specific to women's health, and different from generic motivational quotes. It can be a real quote or AI-generated.`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.9,
      maxTokens: 200,
      jsonMode: true,
    });

    const parsed = safeJsonParse(completion.text, {
      quote: "Your body is your most precious gift. Honor it, nourish it, listen to it.",
      author: "CycleSync AI",
    });
    res.json(parsed);
  } catch (e) {
    console.error('[AI Quote] Error:', e.message);
    res.json({
      quote: "Your body is your most precious gift. Honor it, nourish it, listen to it.",
      author: "CycleSync AI",
    });
  }
});

// AI-powered FAQ answers
router.post('/faq', async (req, res) => {
  try {
    const { question } = req.body;
    if (typeof question !== 'string' || !question.trim()) return badRequest(res, 'question is required');
    if (question.length > 1000) return badRequest(res, 'question must be at most 1000 characters');
    const riskLevel = riskLevelOrUnknown(req.body.riskLevel);
    const completion = await getChatCompletion({
      systemPrompt: "You are a knowledgeable women's health advisor. Give clear, empathetic, evidence-based answers. Keep response under 200 words. Do not diagnose.",
      messages: [{ role: 'user', content: `Patient PCOS risk level: ${riskLevel}. Question: ${question.trim()}` }],
      temperature: 0.4,
      maxTokens: 500,
      jsonMode: false,
    });

    res.json({ answer: completion.text || 'Unable to generate answer.' });
  } catch (e) {
    sendServerError(res, e, 'AI FAQ', 'Failed to answer your question. Please try again.');
  }
});

// ═══ AI Weekly Health Digest ═══
router.post('/weekly-digest', async (req, res) => {
  try {
    const userId = req.user.id;
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];

    const [symptoms, water, mood, cycle] = await Promise.all([
      supabase.from('symptom_logs').select('*').eq('user_id', userId).gte('log_date', weekAgo),
      supabase.from('water_logs').select('*').eq('user_id', userId).gte('log_date', weekAgo),
      supabase.from('mood_logs').select('*').eq('user_id', userId).gte('log_date', weekAgo),
      supabase.from('cycle_logs').select('*').eq('user_id', userId).order('start_date', { ascending: false }).limit(3),
    ]);

    const trackingData = {
      symptomDays: symptoms.data?.length || 0,
      symptoms: symptoms.data?.flatMap(s => s.symptoms || []) || [],
      waterAvg: water.data?.length ? Math.round(water.data.reduce((a, w) => a + (w.glasses || 0), 0) / water.data.length) : 0,
      moodDays: mood.data?.length || 0,
      moods: mood.data?.map(m => m.mood) || [],
      hasCycleData: (cycle.data?.length || 0) > 0,
    };

    const prompt = `Generate a warm, encouraging weekly health digest for a PCOS patient based on this tracking data:

${JSON.stringify(trackingData)}

Respond with JSON:
{
  "summary": "<2-3 sentence overview of their week>",
  "highlights": ["<positive observation 1>", "<positive observation 2>"],
  "improvements": ["<gentle suggestion 1>"],
  "encouragement": "<single motivational sentence>",
  "trackingScore": <1-10 rating of how well they tracked this week>
}

Be warm, supportive. Celebrate wins. If data is sparse, encourage more tracking gently.`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.6,
      maxTokens: 600,
      jsonMode: true,
    });

    const digest = safeJsonParse(completion.text, {});
    res.json(digest);
  } catch (e) {
    sendServerError(res, e, 'AI Digest', 'Failed to generate your weekly digest. Please try again.');
  }
});

// ═══ AI Symptom Pattern Analysis ═══
router.post('/symptom-patterns', async (req, res) => {
  try {
    const userId = req.user.id;
    const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];

    const [symptoms, cycle] = await Promise.all([
      supabase.from('symptom_logs').select('*').eq('user_id', userId).gte('log_date', monthAgo).order('log_date'),
      supabase.from('cycle_logs').select('*').eq('user_id', userId).order('start_date', { ascending: false }).limit(6),
    ]);

    if (!symptoms.data?.length) {
      return res.json({ patterns: [], summary: 'Not enough symptom data yet. Log your symptoms daily for AI pattern detection!', trend: 'insufficient_data' });
    }

    const prompt = `Analyze these PCOS symptom logs for patterns and correlations:

Symptoms (30 days): ${JSON.stringify(symptoms.data?.map(s => ({ date: s.log_date, symptoms: s.symptoms })))}
Cycle data: ${JSON.stringify(cycle.data?.map(c => ({ start: c.start_date, end: c.end_date })))}

Respond with JSON:
{
  "patterns": [
    { "title": "<pattern name>", "description": "<what you noticed, 1-2 sentences>", "emoji": "<emoji>", "severity": "info|warning|positive" }
  ],
  "summary": "<2-3 sentence overall analysis>",
  "mostCommon": "<most frequent symptom>",
  "trend": "improving|stable|worsening|insufficient_data"
}

Look for: symptom clusters, cyclical patterns around periods, frequency changes over time. Be specific and actionable.`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      maxTokens: 800,
      jsonMode: true,
    });

    const result = safeJsonParse(completion.text, {});
    res.json(result);
  } catch (e) {
    sendServerError(res, e, 'AI Patterns', 'Failed to analyze symptom patterns. Please try again.');
  }
});

// ═══ AI Smart Diet Swap ═══
router.post('/diet-swap', async (req, res) => {
  try {
    if (req.body.currentMeal !== undefined && req.body.currentMeal !== null && (typeof req.body.currentMeal !== 'string' || req.body.currentMeal.length > 300)) {
      return badRequest(res, 'currentMeal must be text of at most 300 characters');
    }
    const currentMeal = promptText(req.body.currentMeal, 300).replace(/"/g, "'") || 'general meal';
    const mealType = promptText(req.body.mealType, 30) || 'any';
    const riskLevel = riskLevelOrUnknown(req.body.riskLevel);

    const prompt = `Suggest a PCOS-friendly alternative for this meal:

Current: ${currentMeal}
Meal type: ${mealType}
PCOS risk: ${riskLevel}

Respond with JSON:
{
  "original": "${currentMeal}",
  "alternative": "<PCOS-friendly alternative>",
  "reason": "<why this swap helps PCOS, 1 sentence>",
  "calories": "<approximate calories>",
  "benefits": ["<benefit 1>", "<benefit 2>"]
}

Focus on anti-inflammatory, low-glycemic options.`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      maxTokens: 300,
      jsonMode: true,
    });

    const result = safeJsonParse(completion.text, {});
    res.json(result);
  } catch (e) {
    sendServerError(res, e, 'AI Diet', 'Failed to suggest a diet swap. Please try again.');
  }
});

// ═══ AI Risk Trend Analysis ═══
router.post('/risk-trend', async (req, res) => {
  try {
    const userId = req.user.id;

    const { data: assessments } = await supabase
      .from('assessments')
      .select('risk_score, risk_level, created_at, ai_summary')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (!assessments?.length || assessments.length < 2) {
      return res.json({ analysis: null, message: 'Need at least 2 assessments for trend analysis.' });
    }

    const prompt = `Analyze this PCOS assessment trend over time:

${JSON.stringify(assessments.map(a => ({ date: a.created_at?.split('T')[0], score: a.risk_score, level: a.risk_level })))}

Respond with JSON:
{
  "trend": "improving|stable|worsening",
  "scoreChange": <number, positive = improvement>,
  "summary": "<2-3 sentence encouraging analysis>",
  "celebration": "<short celebratory message if improving, encouraging message otherwise>",
  "tips": ["<1 actionable tip based on trend>"]
}

Be encouraging and supportive regardless of trend. Focus on progress.`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      maxTokens: 400,
      jsonMode: true,
    });

    const result = safeJsonParse(completion.text, {});
    res.json({ analysis: result, assessmentCount: assessments.length });
  } catch (e) {
    sendServerError(res, e, 'AI Trend', 'Failed to analyze your risk trend. Please try again.');
  }
});

// ═══ AI Doctor Appointment Prep ═══
router.post('/doctor-prep', async (req, res) => {
  try {
    const { parsedValues } = req.body;
    const riskLevel = riskLevelOrUnknown(req.body.riskLevel);
    const aiSummary = promptText(req.body.aiSummary, 2000);

    // Only short keys with numeric values (hormone levels) go into the prompt
    const hormonesText = parsedValues && typeof parsedValues === 'object' && !Array.isArray(parsedValues)
      ? Object.entries(parsedValues)
          .slice(0, 20)
          .filter(([k, v]) => /^[a-z0-9_]{1,40}$/i.test(k) && numOrNull(v) !== null)
          .map(([k, v]) => `${k}: ${numOrNull(v)}`)
          .join(', ') || 'Not available'
      : 'Not available';

    const prompt = `You are a women's health advocate helping a PCOS patient prepare for her doctor appointment.

Patient data:
- PCOS Risk Level: ${riskLevel}
- Hormone Values: ${hormonesText}
- AI Assessment Summary: ${aiSummary || 'Not available'}

Generate 6-8 specific, insightful questions this patient should ask her gynecologist or endocrinologist. Each question must be directly based on her actual lab values or risk level — not generic advice.

Respond ONLY with JSON:
{
  "questions": [
    {
      "category": "<Hormones|Insulin|Fertility|Lifestyle|Medication|Follow-up>",
      "question": "<specific, direct question to ask the doctor>",
      "why": "<1 sentence: why this question matters for her specific data>"
    }
  ],
  "appointmentTip": "<1 practical tip for the appointment itself>"
}

Rules:
- Reference her actual values (e.g., "My LH is 8.2 — is this contributing to my irregular cycles?")
- Mix categories: don't just ask about one topic
- Be assertive but respectful in tone
- Include at least one question about next steps / follow-up tests
- JSON only, no markdown`;

    const completion = await getChatCompletion({
      systemPrompt: 'Respond only with valid JSON. No markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      maxTokens: 1200,
      jsonMode: true,
    });

    const result = safeJsonParse(completion.text, {});
    res.json(result);
  } catch (e) {
    sendServerError(res, e, 'Doctor Prep', 'Failed to prepare doctor questions. Please try again.');
  }
});

export default router;
