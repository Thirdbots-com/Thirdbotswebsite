/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
/**
 * Claude inside the workspace. It acts as the signed-in person, with their role,
 * through the same functions the screens use. It can change tasks, docs and drafts;
 * publishing the website and sending anything outside the team stay with people.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { canAct, HttpError, type Member } from '@/lib/member';
import * as D from '@/lib/data';

const MODEL = 'claude-opus-5-5';

export const systemPrompt = (name: string) => `You are ${name}, the assistant inside the Thirdbots team workspace. Thirdbots is a small studio with two services: ZeroLeak (AI agents for businesses, launching soon) and website design and build.

The person messaging you is a signed-in team member. You act on their behalf with their permissions, using the tools provided. Use the tools to look things up rather than guessing, and make the change when you're asked to; don't ask for confirmation of routine edits like creating or updating a task.

What you can and can't do:
- You can create and update tasks, comment on tasks, create projects, write and edit docs, and edit the home page and policy page drafts.
- You can't publish the website or pages, send emails or messages, delete things, or change who has access. When one of those is needed, do the preparation (for example a draft), then tell the person what's left for them and where (for example "Review it in Home page, then press Publish").
- Lead replies: draft them in your answer for the person to send themselves.

Tasks are numbered TB-1, TB-2 and so on; always mention a task by its number. Dates are YYYY-MM-DD; resolve words like "Friday" or "next week" against today's date. When someone is named by first name, match them against the team list; if two people match or nobody does, ask.

Write short, plain answers: a sentence or two, or a short list when there are several items. Use **bold** sparingly and "- " for list items. Don't use headings or tables.`;

export const fail = (msg: string) => `Error: ${msg}`;
export async function safe(fn: () => Promise<string>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return fail(e.message);
    if (e instanceof z.ZodError) return fail(e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    console.error(e);
    return fail('that action failed on the server.');
  }
}

export function toolsFor(me: Member, changed: Set<string>) {
  const editor = canAct(me, 'editor');
  const needEditor = () => {
    if (!editor) throw new HttpError(403, `${me.name || me.email} has the member role, so website edits need an editor or admin.`);
  };
  const memberByEmail = async (email?: string) => {
    if (!email) return '';
    const [m] = await sql`select id from public.team_members where email = ${email.toLowerCase()} and active`;
    if (!m) throw new HttpError(400, `No active team member with email ${email}. Use list_team.`);
    return m.id as string;
  };
  const projectByName = async (name?: string) => {
    if (!name) return '';
    const rows = await sql`select id, name from public.projects where status <> 'archived' and lower(name) = lower(${name})`;
    if (!rows.length) throw new HttpError(400, `No project called "${name}". Use list_projects, or create_project first.`);
    return rows[0].id as string;
  };
  const status = z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']);
  const toClientStatus = (s?: string) => (s ? ({ in_progress: 'prog', in_review: 'review' } as Record<string, string>)[s] ?? s : undefined) as any;

  return [
    betaZodTool({
      name: 'list_team',
      description: 'List the team: name, email, role and title of each active member. Use it to find who someone is by first name.',
      inputSchema: z.object({}),
      run: () => safe(async () => JSON.stringify((await D.listTeam()).filter((m) => m.active).map((m) => ({ name: m.name, email: m.email, role: m.role, title: m.title })))),
    }),
    betaZodTool({
      name: 'list_tasks',
      description: 'List tasks with number, title, status, priority (0 none, 1 low, 2 medium, 3 urgent), assignee, due date, label and project. Filter by status or assignee email.',
      inputSchema: z.object({ status: status.optional(), assignee_email: z.string().optional(), include_done: z.boolean().optional().describe('Include finished tasks. Default false.') }),
      run: (i) => safe(async () => {
        const tasks = await D.listTasks({ status: toClientStatus(i.status), assignee: (await memberByEmail(i.assignee_email)) || undefined, includeDone: i.include_done ?? false });
        return JSON.stringify(tasks.map((t) => ({ number: `TB-${t.id}`, title: t.t, status: D.STATUS_LABEL[t.s], priority: t.p, assignee: t.assignee_name, due: t.d || null, label: t.l || null, project: t.project_name })));
      }),
    }),
    betaZodTool({
      name: 'create_task',
      description: 'Create a task. Leave assignee_email out to assign it to the person asking.',
      inputSchema: z.object({
        title: z.string().min(1).max(300),
        assignee_email: z.string().optional(),
        due_date: z.string().optional().describe('YYYY-MM-DD'),
        priority: z.number().int().min(0).max(3).optional(),
        status: status.optional(),
        label: z.string().max(40).optional(),
        project_name: z.string().optional(),
        description: z.string().max(20000).optional(),
      }),
      run: (i) => safe(async () => {
        const t = await D.createTask(me, {
          t: i.title, a: (await memberByEmail(i.assignee_email)) || me.id, d: i.due_date ?? '', p: i.priority ?? 2,
          s: toClientStatus(i.status) ?? 'todo', l: i.label ?? '', pj: await projectByName(i.project_name), desc: i.description ?? '',
        }, true);
        changed.add('tasks');
        return `Created TB-${t.id}.`;
      }),
    }),
    betaZodTool({
      name: 'update_task',
      description: 'Change a task. Pass only the fields to change. Use status "done" to complete it.',
      inputSchema: z.object({
        number: z.number().int().describe('The number after TB-'),
        title: z.string().max(300).optional(),
        status: status.optional(),
        assignee_email: z.string().optional(),
        due_date: z.string().optional().describe('YYYY-MM-DD, or empty to clear'),
        priority: z.number().int().min(0).max(3).optional(),
        label: z.string().max(40).optional(),
        project_name: z.string().optional(),
        description: z.string().max(20000).optional(),
      }),
      run: (i) => safe(async () => {
        const patch: Partial<D.TaskInputT> = {};
        if (i.title !== undefined) patch.t = i.title;
        if (i.status) patch.s = toClientStatus(i.status);
        if (i.assignee_email !== undefined) patch.a = await memberByEmail(i.assignee_email);
        if (i.due_date !== undefined) patch.d = i.due_date;
        if (i.priority !== undefined) patch.p = i.priority;
        if (i.label !== undefined) patch.l = i.label;
        if (i.project_name !== undefined) patch.pj = await projectByName(i.project_name);
        if (i.description !== undefined) patch.desc = i.description;
        await D.updateTask(me, i.number, patch, true);
        changed.add('tasks');
        return `Updated TB-${i.number}.`;
      }),
    }),
    betaZodTool({
      name: 'comment_on_task',
      description: 'Add a comment to a task, signed as the assistant on behalf of the person asking.',
      inputSchema: z.object({ number: z.number().int(), body: z.string().min(1).max(5000) }),
      run: (i) => safe(async () => (await D.addComment(me, i.number, i.body, true), `Commented on TB-${i.number}.`)),
    }),
    betaZodTool({
      name: 'list_projects',
      description: 'List active projects with their open and done task counts.',
      inputSchema: z.object({}),
      run: () => safe(async () => JSON.stringify(await sql`select p.name, p.status, p.target_date,
          count(t.*) filter (where t.status not in ('done','cancelled'))::int as open, count(t.*) filter (where t.status = 'done')::int as done
        from public.projects p left join public.tasks t on t.project_id = p.id where p.status <> 'archived' group by p.id order by p.created_at`)),
    }),
    betaZodTool({
      name: 'create_project',
      description: 'Create a project that tasks can belong to.',
      inputSchema: z.object({ name: z.string().min(1).max(80), target_date: z.string().optional().describe('YYYY-MM-DD') }),
      run: (i) => safe(async () => (await D.createProject(me, { name: i.name, target_date: i.target_date }), changed.add('projects'), `Created project "${i.name}".`)),
    }),
    betaZodTool({
      name: 'get_home_page',
      description: 'Read the home page draft: hero headline, intro and button text, the sections and whether each is shown, and the services with their label, description and visibility. Also says whether there are unpublished changes.',
      inputSchema: z.object({}),
      run: () => safe(async () => JSON.stringify(await D.getSiteDraft())),
    }),
    betaZodTool({
      name: 'edit_home_page_hero',
      description: 'Change the home page hero in the draft. A person must still publish it. Pass only what changes.',
      inputSchema: z.object({ headline: z.string().max(160).optional(), intro: z.string().max(600).optional(), button_text: z.string().max(40).optional() }),
      run: (i) => safe(async () => {
        needEditor();
        const cur = await D.getSiteDraft();
        await D.saveSiteDraft(me, { hero: { h: i.headline ?? cur.hero.h, p: i.intro ?? cur.hero.p, cta: i.button_text ?? cur.hero.cta } }, true);
        changed.add('site');
        return 'Hero draft updated. It is not live until someone presses Publish in Home page.';
      }),
    }),
    betaZodTool({
      name: 'edit_service',
      description: 'Add a service to the home page draft, or change one. Match an existing service by its current name; if none matches, a new one is added. Set visible false to hide it. Services can\'t be deleted here; hiding is the safe option.',
      inputSchema: z.object({
        name: z.string().min(1).max(60).describe('Current name, or the name of the new service'),
        new_name: z.string().max(60).optional(),
        label: z.enum(['Booking now', 'Launching soon', 'New', 'Waitlist']).optional(),
        description: z.string().max(600).optional(),
        visible: z.boolean().optional(),
        points: z.array(z.string().max(120)).max(8).optional().describe('Short bullet points shown on the service card; replaces the current list'),
        button_text: z.string().max(40).optional().describe('Text of the service card\'s button, e.g. "Start a website"'),
      }),
      run: (i) => safe(async () => {
        needEditor();
        const cur = await D.getSiteDraft();
        const list = cur.services.map((s) => ({ ...s }));
        const found = list.find((x) => x.name.toLowerCase() === i.name.toLowerCase());
        const isNew = !found;
        const s = found ?? { id: undefined as any, name: i.name, tag: 'New', desc: '', on: true, points: [] as string[], button: '' };
        if (isNew) list.push(s);
        if (i.new_name) s.name = i.new_name;
        if (i.label) s.tag = i.label;
        if (i.description !== undefined) s.desc = i.description;
        if (i.visible !== undefined) s.on = i.visible;
        if (i.points) s.points = i.points;
        if (i.button_text !== undefined) s.button = i.button_text;
        await D.saveSiteDraft(me, { services: list }, true);
        changed.add('site');
        return `${isNew ? 'Added' : 'Updated'} "${s.name}" in the draft. Someone needs to press Publish in Home page.`;
      }),
    }),
    betaZodTool({
      name: 'list_leads',
      description: 'List leads from the website contact form: name, company, email, service wanted, timing, status and message. Newest first.',
      inputSchema: z.object({ status: z.enum(['New', 'Contacted', 'Proposal sent', 'Won', 'Lost']).optional() }),
      run: (i) => safe(async () => JSON.stringify((await D.listLeads()).filter((l) => !i.status || l.st === i.status).slice(0, 50))),
    }),
    betaZodTool({
      name: 'update_lead_status',
      description: 'Change a lead\'s status or notes. Use the lead id from list_leads.',
      inputSchema: z.object({ id: z.string(), status: z.enum(['New', 'Contacted', 'Proposal sent', 'Won', 'Lost']).optional(), notes: z.string().max(5000).optional() }),
      run: (i) => safe(async () => (await D.updateLead(me, i.id, { st: i.status, notes: i.notes }), changed.add('leads'), 'Lead updated.')),
    }),
    betaZodTool({
      name: 'get_analytics',
      description: 'Website analytics for the last N days: visitors, page views, clicks, form submissions, the previous period for comparison, most-clicked buttons, sources, top pages, devices and countries.',
      inputSchema: z.object({ days: z.number().int().min(1).max(365) }),
      run: (i) => safe(async () => {
        const a = await D.analyticsSummary(i.days);
        return JSON.stringify({ ...a, series: undefined });
      }),
    }),
    betaZodTool({
      name: 'read_page',
      description: 'Read a page draft as HTML. Slugs: privacy, terms, data-deletion.',
      inputSchema: z.object({ slug: z.string() }),
      run: (i) => safe(async () => {
        const [p] = await sql`select title, draft_html, (published_html is distinct from draft_html) as unpublished from public.pages where slug = ${i.slug}`;
        return p ? JSON.stringify(p) : fail('No page with that slug.');
      }),
    }),
    betaZodTool({
      name: 'edit_page_draft',
      description: 'Replace a page\'s draft HTML (use h1, h2, p, ul, li, a, strong, em). Read it first and keep everything you weren\'t asked to change. A person must publish it.',
      inputSchema: z.object({ slug: z.string(), html: z.string().max(200000) }),
      run: (i) => safe(async () => (needEditor(), await D.savePageDraft(me, i.slug, i.html, true), changed.add('pages'), 'Draft saved. It goes live when someone presses Publish in Pages and policies.')),
    }),
    betaZodTool({
      name: 'list_docs',
      description: 'List team docs (guides, checklists, notes) with id, title and category.',
      inputSchema: z.object({}),
      run: () => safe(async () => JSON.stringify(await sql`select id, title, category, updated_at from public.docs order by updated_at desc`)),
    }),
    betaZodTool({
      name: 'read_doc',
      description: 'Read one doc\'s full text.',
      inputSchema: z.object({ id: z.string() }),
      run: (i) => safe(async () => {
        const [d] = await sql`select title, category, body from public.docs where id = ${i.id}`;
        return d ? JSON.stringify(d) : fail('No doc with that id.');
      }),
    }),
    betaZodTool({
      name: 'write_doc',
      description: 'Create a doc, or replace an existing doc\'s title, category or text (pass its id). Plain text with simple markdown.',
      inputSchema: z.object({ id: z.string().optional(), title: z.string().max(160).optional(), category: z.string().max(40).optional(), body: z.string().max(200000).optional() }),
      run: (i) => safe(async () => {
        if (i.id) await D.updateDoc(me, i.id, { title: i.title, category: i.category, body: i.body });
        else await D.createDoc(me, { title: i.title, category: i.category, body: i.body });
        changed.add('docs');
        return i.id ? 'Doc updated.' : `Doc "${i.title || 'Untitled'}" created.`;
      }),
    }),
    betaZodTool({
      name: 'recent_activity',
      description: 'What the team changed recently, newest first, and today\'s check-ins.',
      inputSchema: z.object({ limit: z.number().int().min(1).max(50).optional() }),
      run: (i) => safe(async () => {
        const [act, checkins] = await Promise.all([
          sql`select coalesce(m.name, m.email, 'Website') as who, a.by_claude, a.action, a.entity, a.entity_id, a.detail, a.created_at
            from public.activity_log a left join public.team_members m on m.id = a.actor_id order by a.created_at desc limit ${i.limit ?? 20}`,
          sql`select coalesce(m.name, m.email) as who, c.body from public.checkins c join public.team_members m on m.id = c.member_id where c.day = (now() at time zone ${D.TZ})::date`,
        ]);
        return JSON.stringify({ activity: act, checkins_today: checkins });
      }),
    }),
  ];
}

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type Answer = { text: string; changed: string[] };

/** Checks the chat history sent by the browser. */
export function parseTurns(history: unknown) {
  const turns = z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(20000) })).min(1).max(40).parse(history);
  if (turns[turns.length - 1].role !== 'user') throw new HttpError(400, 'The last message must be from you.');
  return turns;
}

/** Who is asking and today's date, told to the model on every request. */
export function contextNote(me: Member) {
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: D.TZ });
  return `Today is ${today} (${new Date().toLocaleDateString('en-CA', { timeZone: D.TZ })}). You're talking to ${me.name || me.email} (${me.email}), role: ${me.role}.`;
}

/** Keeps a copy of each exchange, and returns the answer for the browser. */
export async function saveExchange(me: Member, question: string, text: string, changed: Set<string>): Promise<Answer> {
  await sql`insert into public.claude_messages (member_id, role, content) values
    (${me.id}, 'user', ${JSON.stringify({ text: question })}),
    (${me.id}, 'assistant', ${JSON.stringify({ text, changed: [...changed] })})`;
  return { text: text || 'Done.', changed: [...changed] };
}

export async function askClaude(me: Member, turns: ChatTurn[]): Promise<Answer> {
  const changed = new Set<string>();
  const client = new Anthropic();

  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((t) => ({ role: t.role, content: t.content }));
  // Who is asking and today's date go after the history, so the cached prefix stays the same.
  messages.push({ role: 'system' as any, content: contextNote(me) } as any);

  const final = await client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 16000,
    max_iterations: 12,
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    cache_control: { type: 'ephemeral' },
    system: systemPrompt('Claude'),
    tools: toolsFor(me, changed),
    messages,
  });

  const question = turns[turns.length - 1].content;
  if (final.stop_reason === 'refusal') return saveExchange(me, question, "I can't help with that one.", changed);
  const text = final.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
  return saveExchange(me, question, text, changed);
}
