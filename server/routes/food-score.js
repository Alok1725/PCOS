import express from 'express';
import { getVisionCompletion } from '../services/aiProvider.js';
import { sendServerError, badRequest } from '../utils/errors.js';
import { sniffFileType, riskLevelOrUnknown } from '../utils/validate.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const router = express.Router();

// POST /api/food-score — analyze food image for PCOS friendliness
router.post('/', async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64) return badRequest(res, 'imageBase64 required');
    if (typeof imageBase64 !== 'string') return badRequest(res, 'imageBase64 must be a base64 string');
    // Accept plain base64 or a data URL; the type is taken from the bytes, not from the client
    const base64 = imageBase64.replace(/^data:[\w/+.-]+;base64,/, '').replace(/\s+/g, '');
    if (!base64 || base64.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      return badRequest(res, 'imageBase64 is not valid base64');
    }
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.length > MAX_IMAGE_BYTES) return res.status(413).json({ error: 'Image too large. The maximum size is 5 MB.' });
    const detected = sniffFileType(bytes);
    if (!IMAGE_TYPES.includes(detected)) return badRequest(res, 'Unsupported image. Upload a JPEG, PNG or WebP photo.');
    const mimeType = detected;
    const riskLevel = riskLevelOrUnknown(req.body.riskLevel);

    const promptText = `You are a PCOS nutritionist. Analyze this food image for a patient with PCOS risk level: ${riskLevel}.

Identify all visible foods. Rate each as PCOS-friendly or problematic. Give an overall PCOS Score 0-100 (100 = perfectly PCOS-friendly, 0 = very bad).

Criteria for good score: low glycemic index, anti-inflammatory, high fiber, lean protein, no/low sugar, no refined carbs.
Criteria for bad score: high sugar, refined carbs (white rice/bread/pasta), fried foods, processed foods, dairy excess.

Respond ONLY with valid JSON (no markdown):
{
  "score": <0-100>,
  "verdict": "<one word: Excellent|Good|Fair|Poor>",
  "foods": ["<food 1>", "<food 2>"],
  "positives": ["<PCOS-friendly item + why>"],
  "negatives": ["<problematic item + why>"],
  "swapTip": "<one specific actionable swap to improve this meal>",
  "message": "<1 encouraging sentence about this meal>"
}

If you cannot identify food in the image, return: { "score": null, "verdict": "Unable to detect food", "foods": [], "positives": [], "negatives": [], "swapTip": "", "message": "Please upload a clear photo of your meal." }`;

    const completion = await getVisionCompletion({
      prompt: promptText,
      imageBase64: base64,
      mimeType,
      temperature: 0.3,
      maxTokens: 600,
      jsonMode: true,
    });

    const text = completion.text || '{}';
    let result;
    try {
      result = JSON.parse(text.replace(/```json\n?|\n?```/g, '').trim());
    } catch {
      result = { score: null, verdict: 'Parse error', foods: [], positives: [], negatives: [], swapTip: '', message: 'Could not analyze image. Please try again.' };
    }

    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      result = { score: null, verdict: 'Parse error', foods: [], positives: [], negatives: [], swapTip: '', message: 'Could not analyze image. Please try again.' };
    }
    console.log(`[FoodScore] Scored meal photo (${completion.provider}/${completion.model})`);
    res.json(result);
  } catch (e) {
    sendServerError(res, e?.error || e, 'FoodScore', 'Failed to analyze the meal photo. Please try again.');
  }
});

export default router;
