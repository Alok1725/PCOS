import express from 'express';
import { getChatCompletion } from '../services/aiProvider.js';
import { supabase } from '../utils/db.js';
import dotenv from 'dotenv';
import { sendServerError, badRequest } from '../utils/errors.js';
import { ensureSelfParam } from '../middleware/auth.js';
dotenv.config();

const router = express.Router();
router.param('userId', ensureSelfParam);

const MAX_MESSAGE = 2000;        // characters in the new message
const MAX_HISTORY = 20;          // previous messages sent to the AI
const MAX_HISTORY_ITEM = 2000;   // characters per previous message
const MAX_HISTORY_TOTAL = 16000; // characters of history overall

// Keeps only well-formed user/assistant turns, newest last, within the size budget
function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  const out = [];
  let total = 0;
  for (const msg of history.slice(-MAX_HISTORY).reverse()) {
    if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    const content = msg.content.slice(0, MAX_HISTORY_ITEM);
    if (total + content.length > MAX_HISTORY_TOTAL) break;
    total += content.length;
    out.push({ role: msg.role === 'user' ? 'user' : 'assistant', content });
  }
  return out.reverse();
}

// Single-line, bounded text for the system prompt
const promptSafe = (v, max) => (typeof v === 'string' ? v.replace(/[\r\n"`]+/g, ' ').trim().slice(0, max) : '');

router.get('/history/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('chat_history')
      .select('role, content, created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) throw error;
    res.json(data || []);
  } catch (e) {
    res.json([]);
  }
});

router.delete('/history/:userId', async (req, res) => {
  try {
    const { error } = await supabase.from('chat_history').delete().eq('user_id', req.user.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    sendServerError(res, e, 'Chat', 'Failed to clear chat history. Please try again.');
  }
});

router.post('/', async (req, res) => {
  try {
    const { message: rawMessage, chatHistory } = req.body;
    const userId = req.user.id;

    if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
      return badRequest(res, 'Message is required');
    }
    if (rawMessage.length > MAX_MESSAGE) {
      return badRequest(res, `Message must be at most ${MAX_MESSAGE} characters`);
    }
    const message = rawMessage.trim();
    const userName = promptSafe(req.body.userName, 80);
    // pageContext is multi-line by design (page name, user name, flags); just bound it
    const pageContext = typeof req.body.pageContext === 'string' ? req.body.pageContext.slice(0, 500) : '';
    const history = cleanHistory(chatHistory);

    // Never log message content: it is personal health information
    console.log(`[Chat] message length ${message.length}, history ${history.length}`);

    const nameInstruction = userName
      ? `The user's name is "${userName}". Address them by their first name occasionally to be warm and personal (e.g., "Hey ${userName.split(' ')[0]}!"). Don't overuse it — just naturally, like a friend would.`
      : 'The user has not set their name yet. Use generic greetings.';

    const systemPrompt = `You are CycleSync AI — a friendly, empathetic health assistant specialized in PCOS (Polycystic Ovary Syndrome) and women's reproductive wellness.

${nameInstruction}

The user is currently on the ${pageContext || 'app'}. Use this context to provide relevant help.

YOUR ROLE:
- Answer questions about PCOS, hormonal health, menstrual cycle regulation, and general women's wellness
- Provide supportive guidance tailored to the user's situation
- If the user is on the Upload page, help them understand what reports to upload
- If the user is on the Results page, help them interpret PCOS screening results
- If the user is on the Dashboard, provide general wellness tips

IMPORTANT RULES:
- Be warm, supportive, and encouraging — avoid clinical coldness
- NEVER say you can "see", "read", or "look at" the user's screen/page/data — you do NOT have that ability
- NEVER diagnose. Always use language like "indicators suggest" or "screening shows"
- Always recommend consulting a gynecologist/endocrinologist for definitive diagnosis
- Keep responses concise (2-4 sentences unless the user asks for detail)
- Use simple language, avoid excessive medical jargon
- If asked about something unrelated to health/PCOS, gently redirect
- Use emoji sparingly for warmth (💛, 🌸, etc.)`;

    // Build messages array with history
    const messages = [
      { role: 'system', content: systemPrompt }
    ];

    // Add chat history (last 20 messages for context — increased for memory)
    messages.push(...history);

    // Add current message
    messages.push({ role: 'user', content: message });

    const completionResult = await getChatCompletion({
      messages,
      temperature: 0.6,
      maxTokens: 512,
    });

    const reply = completionResult.text || "I'm sorry, I couldn't generate a response.";
    console.log(`[Chat] AI (${completionResult.provider}/${completionResult.model}) reply length ${reply.length}`);

    // Save to chat history if userId provided
    if (userId) {
      try {
        const { error: saveError } = await supabase.from('chat_history').insert([
          { user_id: userId, role: 'user', content: message },
          { user_id: userId, role: 'assistant', content: reply },
        ]);
        if (saveError) console.error('[Chat] History save error:', saveError.message);
      } catch (err) {
        console.error('[Chat] History save error:', err.message);
      }
    }

    res.status(200).json({ reply });

  } catch (error) {
    sendServerError(res, error, 'Chat', 'The assistant is unavailable right now. Please try again.');
  }
});

export default router;
