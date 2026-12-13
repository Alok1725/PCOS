import express from 'express';
import { upload, supabase, ALLOWED_UPLOAD_MIME_TYPES } from '../utils/db.js';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
// pdf-parse v2 exports a PDFParse class (v1's default function export no longer exists)
const { PDFParse } = require('pdf-parse');
import tesseract from 'tesseract.js';
import { getVisionCompletion } from '../services/aiProvider.js';
import { sniffFileType } from '../utils/validate.js';
import dotenv from 'dotenv';
dotenv.config();

const router = express.Router();

// Analyze USG images with Vision AI (Groq Scout 4 with Gemini fallback)
async function analyzeImageWithVision(imageBuffer, mimeType) {
  console.log('[Vision] Analyzing USG image with Vision AI...');
  
  const base64Image = imageBuffer.toString('base64');

  try {
    const prompt = `You are a radiology assistant. Analyze this ultrasound (USG) image for PCOS indicators. Describe in detail:
1. Ovarian morphology (size, shape, volume if visible)
2. Number of follicles visible and their sizes
3. Any "string of pearls" or peripheral follicle arrangement
4. Echogenicity of the ovarian stroma
5. Any other relevant findings

If this does not appear to be an ultrasound image, describe what you see.
Provide your findings as a structured medical report text.`;

    const completion = await getVisionCompletion({
      prompt,
      imageBase64: base64Image,
      mimeType: mimeType || 'image/jpeg',
      temperature: 0.3,
      maxTokens: 1024,
      jsonMode: false,
    });

    const text = completion.text || '';
    console.log(`[Vision] Analysis complete (${completion.provider}/${completion.model}): ${text.length} characters`);
    return text;
  } catch (error) {
    console.error('[Vision] Error:', error.code || '', error.message);
    throw error; // AI_UNAVAILABLE -> 503 in the route
  }
}

async function extractPdfText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    // Drop pdf-parse's "-- 1 of N --" page markers
    return (result.text || '').replace(/^-- \d+ of \d+ --$/gm, '').trim();
  } finally {
    await parser.destroy().catch(() => {});
  }
}

const MAX_STORED_TEXT = 50000; // characters of extracted text kept per report
const UNREADABLE_MESSAGE = "We couldn't read any text from this file. Please upload a clearer photo or a PDF with selectable text.";

const ALLOWED_REPORT_TYPES = ['ultrasound', 'blood_test'];

router.post('/report', upload.single('file'), async (req, res) => {
  try {
    const userId = req.user.id;
    const { reportType } = req.body;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (!ALLOWED_REPORT_TYPES.includes(reportType)) {
      return res.status(400).json({ error: "reportType must be 'ultrasound' or 'blood_test'" });
    }

    const fileExt = ALLOWED_UPLOAD_MIME_TYPES[file.mimetype];
    if (!fileExt) {
      // fileFilter should already have rejected this; defensive check
      return res.status(400).json({ error: 'Unsupported file type' });
    }

    // multer trusts the client's Content-Type: check the actual bytes too
    if (sniffFileType(file.buffer) !== file.mimetype) {
      return res.status(400).json({ error: 'The file content does not match its type. Upload a real PDF, JPEG, PNG or WebP file.' });
    }

    console.log(`[Upload] Processing ${reportType} file (${file.mimetype}, ${file.size} bytes)`);

    // 1. Extract text / analyze image
    let extractedText = '';
    try {
      if (file.mimetype === 'application/pdf') {
        extractedText = await extractPdfText(file.buffer);
        console.log(`[Upload] PDF text extracted: ${extractedText.length} characters`);
      } else if (reportType === 'ultrasound') {
        // USG IMAGE: Use AI Vision to interpret the scan
        extractedText = await analyzeImageWithVision(file.buffer, file.mimetype);
      } else {
        // Other images (blood reports): Use Tesseract OCR for text extraction
        const tesseractResult = await tesseract.recognize(file.buffer, 'eng');
        extractedText = tesseractResult.data.text || '';
        console.log(`[Upload] Image OCR extracted ${extractedText.length} characters`);
      }
    } catch (extractError) {
      if (extractError.code === 'AI_UNAVAILABLE') {
        return res.status(503).json({ error: 'The AI service is unavailable right now. Please try again in a few minutes.' });
      }
      console.error('[Upload] Extraction error:', extractError.name, extractError.message);
      return res.status(422).json({ error: UNREADABLE_MESSAGE });
    }
    extractedText = extractedText.trim().slice(0, MAX_STORED_TEXT);
    if (extractedText.length < 20) {
      return res.status(422).json({ error: UNREADABLE_MESSAGE });
    }

    // 2. Upload file to Supabase Storage (private bucket).
    // We store the object path, never a public URL: medical files must not be publicly linkable.
    const filePath = `${userId}/${reportType}/${Date.now()}.${fileExt}`;
    let storedPath = null;
    try {
      const { error: uploadError } = await supabase.storage
        .from('reports')
        .upload(filePath, file.buffer, { contentType: file.mimetype, upsert: false });
      if (uploadError) console.error('[Upload] Storage upload error:', uploadError.message);
      else storedPath = filePath;
    } catch (storageErr) {
      console.error('[Upload] Storage connection error:', storageErr.message);
    }

    // 3. Save to database
    const { data: reportRecord, error: dbError } = await supabase
      .from('reports')
      .insert([
        {
          user_id: userId,
          report_type: reportType,
          file_url: storedPath, // storage object path in the private 'reports' bucket
          ocr_extracted_text: extractedText,
        },
      ])
      .select()
      .single();

    if (dbError) {
      console.error('[Upload] Database insert error:', dbError.code, dbError.message);
      if (storedPath) await supabase.storage.from('reports').remove([storedPath]).catch(() => {});
      return res.status(500).json({ error: 'Failed to save report. Please try again.' });
    }

    console.log(`[Upload] Report saved with id: ${reportRecord.id}`);
    res.status(200).json({
      reportId: reportRecord.id,
      extractedText,
    });

  } catch (err) {
    console.error('[Upload] Unhandled error:', err?.name, err?.message);
    res.status(500).json({ error: 'Upload failed. Please try again.' });
  }
});

export default router;
