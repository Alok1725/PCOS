import { getChatCompletion } from './aiProvider.js';
import dotenv from 'dotenv';
dotenv.config();

const RISK_LEVELS = ['none', 'at_risk', 'pcos_positive'];
const REC_CATEGORIES = ['diet', 'exercise', 'lifestyle', 'medical'];
const PARSED_VALUE_KEYS = ['lh', 'fsh', 'lh_fsh_ratio', 'amh', 'testosterone', 'fasting_insulin', 'blood_glucose'];

function badOutput(reason) {
  const err = new Error(`AI returned an unusable analysis: ${reason}`);
  err.code = 'AI_BAD_OUTPUT';
  return err;
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/**
 * Parse and validate the model's JSON. Throws (code AI_BAD_OUTPUT) unless it has a valid
 * risk_level and a 0-100 risk_score, so garbage is never saved as an assessment.
 * Everything else is normalised to the shape the client expects.
 */
export function parseAnalysisResult(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? '').replace(/```json\n?|\n?```/g, '').trim());
  } catch {
    throw badOutput('not JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw badOutput('not an object');
  if (!RISK_LEVELS.includes(data.risk_level)) throw badOutput('invalid risk_level');
  const score = num(data.risk_score);
  if (score === null || score < 0 || score > 100) throw badOutput('invalid risk_score');

  const pv = data.parsed_values && typeof data.parsed_values === 'object' ? data.parsed_values : {};
  const recs = data.recommendations && typeof data.recommendations === 'object' ? data.recommendations : {};
  return {
    risk_level: data.risk_level,
    risk_score: Math.round(score * 10) / 10,
    parsed_values: Object.fromEntries(PARSED_VALUE_KEYS.map((k) => [k, num(pv[k])])),
    usg_findings: str(data.usg_findings, 2000) || 'Not provided',
    ai_summary: str(data.ai_summary, 2000),
    recommendations: Object.fromEntries(REC_CATEGORIES.map((cat) => [
      cat,
      (Array.isArray(recs[cat]) ? recs[cat] : [])
        .filter((r) => r && typeof r === 'object' && typeof r.title === 'string' && r.title.trim())
        .slice(0, 10)
        .map((r) => ({ title: str(r.title, 200), description: str(r.description, 1000), frequency: str(r.frequency, 100) })),
    ])),
  };
}

export const analyzeHealthData = async (profile, bloodReportText, usgReportText) => {
  // Calculate BMI
  let bmi = 'N/A';
  if (profile.weight_kg && profile.height_cm) {
    const heightM = profile.height_cm / 100;
    bmi = (profile.weight_kg / (heightM * heightM)).toFixed(1);
  }

  const prompt = `
You are a specialized medical AI assistant for PCOS screening. Analyze the following patient data and provide a structured assessment. This is a screening tool only, not a diagnostic tool.

PATIENT PROFILE:
- Age: ${profile.age || 'Not provided'}
- Weight: ${profile.weight_kg || 'Not provided'} kg, Height: ${profile.height_cm || 'Not provided'} cm (BMI: ${bmi})
- Cycle regularity: ${profile.cycle_regularity || 'Not provided'}
- Reported symptoms: ${Array.isArray(profile.symptoms) && profile.symptoms.length ? profile.symptoms.join(', ') : 'None reported'}
- Last period: ${profile.last_period_date || 'Not provided'}

BLOOD TEST REPORT (OCR extracted):
${bloodReportText || 'Not provided'}

ULTRASOUND REPORT (OCR extracted):
${usgReportText || 'Not provided'}

IMPORTANT CLINICAL REFERENCE RANGES:
- LH/FSH ratio > 2 suggests PCOS
- AMH > 4.7 ng/mL suggests PCOS
- Testosterone > 0.6 ng/mL (female) suggests hyperandrogenism
- Fasting Insulin > 15 µIU/mL suggests insulin resistance

Based on all above data, respond ONLY with a valid JSON object in this exact format:
{
  "risk_level": "none" | "at_risk" | "pcos_positive",
  "risk_score": <number 0-100>,
  "parsed_values": {
    "lh": <number or null>,
    "fsh": <number or null>,
    "lh_fsh_ratio": <number or null>,
    "amh": <number or null>,
    "testosterone": <number or null>,
    "fasting_insulin": <number or null>,
    "blood_glucose": <number or null>
  },
  "usg_findings": "<string summarizing USG findings or 'Not provided'>",
  "ai_summary": "<2-3 sentence plain English summary of findings>",
  "recommendations": {
    "diet": [
      { "title": "", "description": "", "frequency": "" }
    ],
    "exercise": [
      { "title": "", "description": "", "frequency": "" }
    ],
    "lifestyle": [
      { "title": "", "description": "", "frequency": "" }
    ],
    "medical": [
      { "title": "", "description": "", "frequency": "" }
    ]
  }
}

Rules:
- Provide at least 3 recommendations per category.
- If risk_level is 'none', focus recommendations on maintenance and prevention.
- If risk_level is 'at_risk', focus on lifestyle modifications to prevent progression.
- If risk_level is 'pcos_positive', include specific medical follow-up recommendations.
- Always include a recommendation to consult a gynecologist/endocrinologist regardless of risk level.
- Never claim certainty in diagnosis, use language like "indicators suggest" or "screening shows".
- Respond ONLY with valid JSON. No markdown, no code fences, no extra text.
`;

  console.log('[AI Analysis] Sending analysis request via AI Provider...');

  try {
    const completion = await getChatCompletion({
      systemPrompt: 'You are a medical screening AI. Respond ONLY with valid JSON. No markdown, no code fences, no explanations.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      maxTokens: 2048,
      jsonMode: true,
    });

    const responseText = completion.text || '';
    console.log(`[AI Analysis] Response received (${completion.provider}/${completion.model}), length:`, responseText.length);

    // Never log the raw response: it contains the patient's medical data
    const parsedData = parseAnalysisResult(responseText);
    console.log('[AI Analysis] Parsed OK');
    return parsedData;
  } catch (error) {
    console.error('[AI Analysis] Failed:', error.code || '', error.message);
    throw error;
  }
};
