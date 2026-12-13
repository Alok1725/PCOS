export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

// Thrown by services/aiProvider.js when no AI provider answered
export const AI_UNAVAILABLE = 'AI_UNAVAILABLE';
const AI_UNAVAILABLE_MESSAGE = 'The AI service is unavailable right now. Please try again in a few minutes.';

// Log the real error server-side and send a generic 500 (503 if the AI providers are down).
// Internal error messages (database, AI provider, stack traces) are never sent to the client.
export function sendServerError(res, err, context, message = GENERIC_ERROR_MESSAGE) {
  if (err?.code === AI_UNAVAILABLE) {
    console.error(`[${context}] AI unavailable`);
    return res.status(503).json({ error: AI_UNAVAILABLE_MESSAGE });
  }
  console.error(`[${context}]`, err);
  return res.status(500).json({ error: message });
}

export const badRequest = (res, error) => res.status(400).json({ error });

// PostgREST "no rows" error from .single()
export const isNoRowsError = (err) => err?.code === 'PGRST116';
