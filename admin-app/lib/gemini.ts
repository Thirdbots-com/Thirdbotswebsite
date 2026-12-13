/**
 * Gemini inside the workspace. Same tools, rules and permissions as the Claude
 * version in lib/claude.ts; only the model and the tool-calling loop differ.
 */
import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import type { Member } from '@/lib/member';
import { contextNote, fail, safe, saveExchange, systemPrompt, toolsFor, type Answer, type ChatTurn } from '@/lib/claude';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
// Low thinking keeps answers to a few seconds; workspace questions rarely need more.
const THINKING = (process.env.GEMINI_THINKING?.toUpperCase() || 'LOW') as ThinkingLevel;
const MAX_STEPS = 12;

/** The parts of a workspace tool that Gemini needs (see betaZodTool in lib/claude.ts). */
type Tool = { name: string; description: string; input_schema: Record<string, unknown>; parse: (args: unknown) => unknown; run: (args: never) => unknown };

export async function askGemini(me: Member, turns: ChatTurn[]): Promise<Answer> {
  const changed = new Set<string>();
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const tools = toolsFor(me, changed) as unknown as Tool[];
  const byName = new Map(tools.map((t) => [t.name, t]));

  const config = {
    thinkingConfig: { thinkingLevel: THINKING },
    systemInstruction: `${systemPrompt('Gemini')}\n\n${contextNote(me)}`,
    tools: [{
      functionDeclarations: tools.map((t) => {
        const schema = { ...t.input_schema };
        delete schema.$schema;
        return { name: t.name, description: t.description, parametersJsonSchema: schema };
      }),
    }],
  };
  const contents: Content[] = turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] }));

  let text = '';
  for (let step = 0; ; step++) {
    const res = await ai.models.generateContent({ model: MODEL, contents, config });
    const calls = res.functionCalls ?? [];
    const reply = res.candidates?.[0];
    if (!calls.length || !reply?.content) {
      text = (res.text ?? '').trim();
      if (!text && reply?.finishReason && reply.finishReason !== 'STOP') text = "I can't help with that one.";
      break;
    }
    if (step === MAX_STEPS) {
      text = 'I stopped before finishing, because this took too many steps. Check what changed, then ask me to continue.';
      break;
    }
    // Send the model's turn back unchanged (it carries Gemini's thought signatures), then the tool results.
    contents.push(reply.content);
    const results: Part[] = [];
    for (const call of calls) {
      const tool = call.name ? byName.get(call.name) : undefined;
      const result = tool
        ? await safe(async () => String(await tool.run(tool.parse(call.args ?? {}) as never)))
        : fail(`there is no tool called ${call.name}.`);
      results.push({ functionResponse: { id: call.id, name: call.name, response: { result } } });
    }
    contents.push({ role: 'user', parts: results });
  }

  return saveExchange(me, turns[turns.length - 1].content, text, changed);
}
