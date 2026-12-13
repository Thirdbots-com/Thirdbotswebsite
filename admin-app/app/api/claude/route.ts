import { NextResponse, type NextRequest } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { ApiError as GeminiError } from '@google/genai';
import { ZodError } from 'zod';
import { HttpError, requireMember } from '@/lib/member';
import { askAssistant, assistantName } from '@/lib/assistant';

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const name = assistantName();
  try {
    const me = await requireMember('member');
    const { messages } = await req.json();
    return NextResponse.json(await askAssistant(me, messages));
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return NextResponse.json({ error: 'That message could not be sent.' }, { status: 400 });
    const status = e instanceof Anthropic.APIError || e instanceof GeminiError ? e.status : undefined;
    if (status === 429) return NextResponse.json({ error: `${name} is busy right now. Try again in a minute.` }, { status: 429 });
    if (status === 401 || status === 403 || (status === 400 && /api key/i.test((e as Error).message))) return NextResponse.json({ error: `The ${name} API key on the server is not valid.` }, { status: 503 });
    if (status) {
      console.error(`${name} API error`, status, (e as Error).message);
      return NextResponse.json({ error: `${name} could not answer. Try again.` }, { status: 502 });
    }
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
