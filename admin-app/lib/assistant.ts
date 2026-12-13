/**
 * Picks the model behind the workspace assistant.
 * AI_PROVIDER=claude or gemini chooses; without it, Claude is used when
 * ANTHROPIC_API_KEY is set, otherwise Gemini when GEMINI_API_KEY is set.
 */
import { HttpError, type Member } from '@/lib/member';
import { askClaude, parseTurns } from '@/lib/claude';
import { askGemini } from '@/lib/gemini';

export type Provider = 'claude' | 'gemini';

export function provider(): Provider {
  const chosen = process.env.AI_PROVIDER?.toLowerCase();
  if (chosen === 'claude' || chosen === 'gemini') return chosen;
  if (process.env.ANTHROPIC_API_KEY) return 'claude';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return 'claude';
}

export const assistantName = () => (provider() === 'gemini' ? 'Gemini' : 'Claude');

export async function askAssistant(me: Member, history: unknown) {
  const turns = parseTurns(history);
  if (provider() === 'gemini') {
    if (!process.env.GEMINI_API_KEY) throw new HttpError(503, 'Gemini is not connected yet: GEMINI_API_KEY is missing on the server.');
    return askGemini(me, turns);
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'The assistant is not connected yet: set ANTHROPIC_API_KEY or GEMINI_API_KEY on the server.');
  return askClaude(me, turns);
}
