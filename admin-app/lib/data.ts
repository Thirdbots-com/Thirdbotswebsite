/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
/**
 * Everything the workspace reads and writes. The API routes call these,
 * so the same checks and activity logging apply to every change.
 */
import { z } from 'zod';
import { sql } from '@/lib/db';
import { HttpError, logActivity, canAct, type Member } from '@/lib/member';
import { pushLater } from '@/lib/push';

/* ---------------- shapes ---------------- */

const STATUS_TO_DB = { backlog: 'backlog', todo: 'todo', prog: 'in_progress', review: 'in_review', done: 'done' } as const;
export const STATUS_FROM_DB: Record<string, string> = { backlog: 'backlog', todo: 'todo', in_progress: 'prog', in_review: 'review', done: 'done' };
export const STATUS_LABEL: Record<string, string> = { backlog: 'Backlog', todo: 'To do', prog: 'In progress', review: 'In review', done: 'Done' };

/** The team works in India time; "today" and daily buckets use this zone. */
export const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';

/** A Postgres date comes back as local midnight, so read it with local getters, not toISOString. */
const ymd = (d: unknown) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : String(d ?? '').slice(0, 10));

const day = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : '');

const taskOut = (r: Record<string, any>) => ({
  id: r.number as number,
  t: r.title as string,
  s: STATUS_FROM_DB[r.status] ?? 'todo',
  p: r.priority as number,
  a: (r.assignee_id as string) ?? '',
  d: r.due_date ? ymd(r.due_date) : '',
  l: (r.labels?.[0] as string) ?? '',
  pj: (r.project_id as string) ?? '',
  desc: (r.description as string) ?? '',
  img: ((r.images as string[] | null) ?? []).map(String),
  voice: (r.voice as { id: string; secs: number; by: string }[] | null) ?? [],
  via: r.created_via as string,
  /** When it was finished. The database sets this when a task is marked done and clears it when it is reopened. */
  done: r.completed_at ? new Date(r.completed_at).toISOString() : null,
});

/* ---------------- validation ---------------- */

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').or(z.literal(''));
const uuidOrEmpty = z.string().uuid().or(z.literal(''));

export const TaskInput = z.object({
  t: z.string().trim().max(300),
  s: z.enum(['backlog', 'todo', 'prog', 'review', 'done']),
  p: z.coerce.number().int().min(0).max(3),
  a: uuidOrEmpty,
  d: dateStr,
  l: z.string().trim().max(40),
  pj: uuidOrEmpty,
  desc: z.string().max(20000),
  img: z.array(z.string().uuid()).max(10, 'A task can have up to 10 images.'),
});
export type TaskInputT = z.infer<typeof TaskInput>;
/* Voice notes are added and removed one at a time, so two people working on a task can't undo each other's. */
const VoiceInput = z.object({ id: z.string().uuid(), secs: z.number().int().min(1).max(600) });
const MAX_VOICE = 10;

/* ---------------- tasks ---------------- */

export async function listTasks(opts: { status?: string; assignee?: string; includeDone?: boolean } = {}) {
  const rows = await sql`select t.*, m.name as assignee_name, p.name as project_name
    from public.tasks t
    left join public.team_members m on m.id = t.assignee_id
    left join public.projects p on p.id = t.project_id
    where t.status <> 'cancelled'
      and (${opts.includeDone ?? true} or t.status <> 'done')
      and (${opts.status ?? null}::text is null or t.status = ${opts.status ? (STATUS_TO_DB as any)[opts.status] ?? opts.status : null})
      and (${opts.assignee ?? null}::uuid is null or t.assignee_id = ${opts.assignee ?? null})
    order by t.position, t.number`;
  return rows.map((r) => ({ ...taskOut(r), assignee_name: r.assignee_name, project_name: r.project_name }));
}

async function notify(memberId: string, kind: string, title: string, link: string | null) {
  await sql`insert into public.notifications (member_id, kind, title, link) values (${memberId}, ${kind}, ${title}, ${link})`;
}

/** Tells someone a task is theirs: in their inbox, and on the devices where they turned notifications on. */
async function notifyAssigned(me: Member, memberId: string, number: number, title: string) {
  const from = me.name || me.email;
  await notify(memberId, 'assigned', `${from} assigned you TB-${number}: ${title}`, `#tasks/${number}`);
  pushLater(memberId, { title: `${from} assigned you a task`, body: `TB-${number}: ${title}`, url: `/#tasks/${number}`, tag: `task-${number}` });
}

/** New task images must be image uploads not used by a doc or a money entry, so taking one off a task can't delete anything else. */
async function checkTaskImages(ids: string[], keep: string[] = []) {
  const added = ids.filter((id) => !keep.includes(id));
  if (!added.length) return;
  const ok = await sql`select f.id from public.files f
    where f.id = any(${added}::uuid[]) and f.mime like 'image/%'
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))
      and not exists (select 1 from public.daily_items y where y.file_id = f.id or f.id = any(y.attachments))
      and not exists (select 1 from public.leads z where f.id = any(z.files))`;
  if (ok.length !== new Set(added).size) throw new HttpError(400, 'One of the images could not be found. Add it again.');
}

/** Voice notes must be the sender's own fresh recordings: taking one off a task deletes it. */
async function checkVoice(me: Member, ids: string[]) {
  if (!ids.length) return;
  const ok = await sql`select f.id from public.files f
    where f.id = any(${ids}::uuid[]) and f.mime like 'audio/%' and f.created_by = ${me.id}
      and not exists (select 1 from public.chat_messages c where c.voice = f.id)
      and not exists (select 1 from public.tasks t where t.voice @> jsonb_build_array(jsonb_build_object('id', f.id::text)))`;
  if (ok.length !== ids.length) throw new HttpError(400, 'The voice note could not be found. Record it again.');
}

/** Adds a voice note to a task and tells the person the task is assigned to. */
export async function addTaskVoice(me: Member, number: number, raw: unknown) {
  const v = VoiceInput.parse(raw);
  const [cur] = await sql`select * from public.tasks where number = ${number} and status <> 'cancelled'`;
  if (!cur) throw new HttpError(404, `TB-${number} doesn't exist.`);
  const had = taskOut(cur).voice;
  if (had.some((x) => x.id === v.id)) return { voice: had }; // sent again after a lost connection
  await checkVoice(me, [v.id]);
  const [r] = await sql`update public.tasks set voice = voice || ${JSON.stringify([{ ...v, by: me.id }])}::jsonb
    where number = ${number} and jsonb_array_length(voice) < ${MAX_VOICE}::int returning *`;
  if (!r) throw new HttpError(400, `A task can have up to ${MAX_VOICE} voice notes.`);
  if (r.assignee_id && r.assignee_id !== me.id) {
    const from = me.name || me.email;
    await notify(r.assignee_id, 'mention', `${from} added a voice note to TB-${number}: ${r.title}`, `#tasks/${number}`);
    pushLater(r.assignee_id, { title: `${from} added a voice note`, body: `TB-${number}: ${r.title}`, url: `/#tasks/${number}`, tag: `task-${number}` });
  }
  return { voice: taskOut(r).voice };
}

export async function deleteTaskVoice(number: number, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Voice note not found.');
  const [r] = await sql`update public.tasks set voice = coalesce((select jsonb_agg(e.v order by e.n) from jsonb_array_elements(voice) with ordinality e(v, n) where e.v->>'id' <> ${id}), '[]')
    where number = ${number} and voice @> ${JSON.stringify([{ id }])}::jsonb returning *`;
  if (!r) throw new HttpError(404, 'Voice note not found.');
  await sql`delete from public.files where id = ${id}`;
  return { voice: taskOut(r).voice };
}

export async function createTask(me: Member, raw: Partial<TaskInputT> & { voice?: unknown }) {
  const v = TaskInput.parse({ t: '', s: 'todo', p: 2, a: '', d: '', l: '', pj: '', desc: '', img: [], ...raw });
  const voice = z.array(VoiceInput).max(MAX_VOICE, `A task can have up to ${MAX_VOICE} voice notes.`).parse(raw.voice ?? []);
  await checkTaskImages(v.img);
  await checkVoice(me, voice.map((x) => x.id));
  const [r] = await sql`insert into public.tasks (title, description, status, priority, project_id, assignee_id, created_by, created_via, labels, due_date, images, voice, completed_at)
    values (${v.t}, ${v.desc || null}, ${STATUS_TO_DB[v.s]}, ${v.p}, ${v.pj || null}, ${v.a || null}, ${me.id}, 'app',
      ${v.l ? [v.l] : []}, ${v.d || null}, ${v.img}, ${JSON.stringify(voice.map((x) => ({ ...x, by: me.id })))}::jsonb, ${v.s === 'done' ? new Date().toISOString() : null})
    returning *`;
  if (v.t) await logActivity(me.id, 'created', 'task', r.number, { title: v.t });
  if (v.a && v.a !== me.id) await notifyAssigned(me, v.a, r.number, v.t);
  return taskOut(r);
}

export async function updateTask(me: Member, number: number, raw: Partial<TaskInputT>) {
  const [cur] = await sql`select * from public.tasks where number = ${number} and status <> 'cancelled'`;
  if (!cur) throw new HttpError(404, `TB-${number} doesn't exist.`);
  const v = TaskInput.partial().parse(raw);
  const next = { ...taskOut(cur), ...v };
  if (v.img) await checkTaskImages(v.img, taskOut(cur).img);
  const [r] = await sql`update public.tasks set
      title = ${next.t}, description = ${next.desc || null}, status = ${STATUS_TO_DB[next.s as keyof typeof STATUS_TO_DB]},
      priority = ${next.p}, project_id = ${next.pj || null}, assignee_id = ${next.a || null},
      labels = ${next.l ? [next.l] : []}, due_date = ${next.d || null}, images = ${next.img}
    where number = ${number} returning *`;
  const gone = (taskOut(cur).img as string[]).filter((id) => !(next.img as string[]).includes(id));
  if (gone.length) await sql`delete from public.files where id = any(${gone}::uuid[])`;
  const changed = Object.keys(v).filter((k) => k !== 'desc' && k !== 'img' && (v as any)[k] !== (taskOut(cur) as any)[k]);
  if (changed.length) await logActivity(me.id, 'updated', 'task', number, { title: next.t, changed, status: next.s });
  if (v.a && v.a !== cur.assignee_id && v.a !== me.id)
    await notifyAssigned(me, v.a, number, next.t);
  if (v.s === 'review' && cur.status !== 'in_review' && cur.created_by && cur.created_by !== me.id)
    await notify(cur.created_by, 'review', `TB-${number} is ready for review: ${next.t}`, `#tasks/${number}`);
  return taskOut(r);
}

export async function deleteTask(me: Member, number: number) {
  const [r] = await sql`delete from public.tasks where number = ${number} returning title, images, voice`;
  const files = r ? [...(r.images ?? []), ...taskOut(r).voice.map((x) => x.id)] : [];
  if (files.length) await sql`delete from public.files where id = any(${files}::uuid[])`;
  if (!r) throw new HttpError(404, `TB-${number} doesn't exist.`);
  if (r.title) await logActivity(me.id, 'deleted', 'task', number, { title: r.title });
}

export async function listComments(number: number) {
  return sql`select c.id, c.body, c.created_at, c.author_id, m.name, m.email
    from public.task_comments c join public.tasks t on t.id = c.task_id
    left join public.team_members m on m.id = c.author_id
    where t.number = ${number} order by c.created_at`;
}

export async function addComment(me: Member, number: number, body: string) {
  const text = z.string().trim().min(1).max(5000).parse(body);
  const [t] = await sql`select id, title, assignee_id from public.tasks where number = ${number}`;
  if (!t) throw new HttpError(404, `TB-${number} doesn't exist.`);
  const [c] = await sql`insert into public.task_comments (task_id, author_id, body)
    values (${t.id}, ${me.id}, ${text}) returning id, created_at`;
  if (t.assignee_id && t.assignee_id !== me.id)
    await notify(t.assignee_id, 'mention', `${me.name || me.email} commented on TB-${number}: ${t.title}`, `#tasks/${number}`);
  return c;
}

/* ---------------- projects ---------------- */

export async function createProject(me: Member, raw: unknown) {
  const v = z.object({ name: z.string().trim().min(1).max(80), color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), target_date: dateStr.optional(), lead: uuidOrEmpty.optional() }).parse(raw);
  if (v.lead) await getLead(v.lead);
  const [r] = await sql`insert into public.projects (name, color, target_date, lead_id, created_by, client_id)
    values (${v.name}, ${v.color ?? '#141413'}, ${v.target_date || null}, ${me.id}, ${me.id}, ${v.lead || null}) returning id, name, color, status, target_date, created_by, coalesce(client_id::text, '') as lead`;
  await logActivity(me.id, 'created', 'project', r.id, { name: v.name });
  return r;
}

export async function updateProject(me: Member, id: string, raw: Record<string, unknown>) {
  const v = z.object({ name: z.string().trim().min(1).max(80), color: z.string().regex(/^#[0-9a-f]{6}$/i), status: z.enum(['active', 'paused', 'done', 'archived']), target_date: dateStr, lead: uuidOrEmpty }).partial().parse(raw);
  if (v.lead) await getLead(v.lead);
  const [r] = await sql`update public.projects set name = coalesce(${v.name ?? null}, name), color = coalesce(${v.color ?? null}, color),
      status = coalesce(${v.status ?? null}, status), target_date = case when ${v.target_date === undefined} then target_date else ${v.target_date || null}::date end,
      client_id = case when ${v.lead === undefined} then client_id else ${v.lead || null}::uuid end
    where id = ${id} returning id, name, color, status, target_date, coalesce(client_id::text, '') as lead`;
  if (!r) throw new HttpError(404, 'Project not found.');
  await logActivity(me.id, 'updated', 'project', id, { name: r.name });
  return r;
}

/** Deletes a project. Its tasks and money entries stay, without a project. Whoever made it, or an editor or admin, can delete it. */
export async function deleteProject(me: Member, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Project not found.');
  const [p] = await sql`select name, created_by from public.projects where id = ${id}`;
  if (!p) throw new HttpError(404, 'Project not found.');
  if (p.created_by !== me.id && !canAct(me, 'editor')) throw new HttpError(403, 'Only the person who made this project, or an editor or admin, can delete it.');
  await sql`delete from public.projects where id = ${id}`;
  await logActivity(me.id, 'deleted', 'project', id, { name: p.name });
}

/* ---------------- what the public website shows ---------------- */

/** What the public website reads. Only published content. */
export async function getPublishedSite() {
  const [content, settings, pages] = await Promise.all([
    sql`select key, published from public.site_content where published is not null`,
    sql`select key, value from public.settings`,
    sql`select slug, title, published_html as html, published_at from public.pages where published_html is not null`,
  ]);
  return {
    ...Object.fromEntries(content.map((c) => [c.key, c.published])),
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    pages,
  };
}

/* ---------------- leads ---------------- */

const LEAD_STATUS: Record<string, string> = { New: 'new', Contacted: 'contacted', 'Proposal sent': 'proposal_sent', Won: 'won', Lost: 'lost' };
const LEAD_STATUS_OUT = Object.fromEntries(Object.entries(LEAD_STATUS).map(([k, v]) => [v, k]));

/** The most sales leads the panel holds. They all load with the page, so this keeps it quick. */
const MAX_SALES_LEADS = 5000;
const leadOut = (l: Record<string, any>) => ({
  id: l.id as string, src: l.source as string, n: l.name as string, c: (l.company as string) ?? '', e: (l.email as string) ?? '', ph: (l.phone as string) ?? '',
  t: (l.business_type as string) ?? '', ci: (l.city as string) ?? '', s: (l.service as string) ?? '', w: (l.timing as string) ?? '', st: LEAD_STATUS_OUT[l.status], d: day(l.created_at),
  m: (l.message as string) ?? '', notes: (l.notes as string) ?? '', owner: (l.owner_id as string) ?? '', by: (l.created_by as string) ?? '',
  /** Website leads: what the automatic email check found, and when the person proved the address is theirs. */
  ec: (l.email_check as string) ?? '', ev: l.email_confirmed_at ? day(l.email_confirmed_at) : '',
  /** The day to call again, the latest call, the deal amount and the client's files. */
  nx: l.next_call ? ymd(l.next_call) : '', lc: (l.last_call as { by: string; at: string; res: string } | null) ?? null, val: Number(l.deal_value ?? 0), files: (l.file_list as { id: string; name: string; size: number }[] | null) ?? [],
});
/** One lead, or the newest 500 website leads and every sales lead, each with its latest call and its files' names. */
async function leadRows(id: string | null) {
  const rows = await sql`select l.*,
      (select json_build_object('by', coalesce(c.member_id::text, ''), 'at', c.created_at, 'res', c.result) from public.lead_calls c where c.lead_id = l.id order by c.created_at desc limit 1) as last_call,
      case when cardinality(l.files) > 0 then (select json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size) order by array_position(l.files, f.id)) from public.files f where f.id = any(l.files)) end as file_list
    from ((select * from public.leads where ${id}::uuid is null and source = 'website' order by created_at desc limit 500)
      union all (select * from public.leads where ${id}::uuid is null and source <> 'website' order by created_at desc limit ${MAX_SALES_LEADS})
      union all (select * from public.leads where id = ${id}::uuid)) l`;
  return rows.map(leadOut);
}
export const listLeads = () => leadRows(null);

const line = (max: number) => z.string().trim().max(max);
const LeadInput = z.object({
  c: line(200), n: line(200), t: line(60), ph: line(200), e: line(200), ci: line(200), notes: line(5000), owner: uuidOrEmpty,
  st: z.enum(Object.keys(LEAD_STATUS) as [string, ...string[]]),
}).partial();

/** What makes two sales leads the same: phone, email, or the same name in the same city. The Leads page uses the same rule. */
const leadKeys = (l: { ph?: string; e?: string; c?: string; ci?: string }) => {
  const d = (l.ph ?? '').replace(/\D/g, '');
  return [d.length > 6 ? 'p' + d.slice(-10) : '', l.e ? 'e' + l.e.toLowerCase() : '', l.c ? 'c' + `${l.c}|${l.ci ?? ''}`.toLowerCase().replace(/\s+/g, ' ') : ''].filter(Boolean);
};

async function checkOwner(id?: string) {
  if (id && !(await sql`select 1 from public.team_members where id = ${id}`).length) throw new HttpError(400, 'Choose someone on the team.');
}

async function insertLeads(me: Member, source: 'manual' | 'import', list: z.infer<typeof LeadInput>[]) {
  const rows = list.map((l) => ({ name: l.n || '', company: l.c || null, email: l.e || null, phone: l.ph || null, business_type: l.t || 'Other', city: l.ci || null, notes: l.notes || null, status: LEAD_STATUS[l.st ?? 'New'], owner_id: l.owner || null }));
  const out = await sql`insert into public.leads (source, created_by, name, company, email, phone, business_type, city, notes, status, owner_id)
    select ${source}, ${me.id}::uuid, r.name, r.company, r.email, r.phone, r.business_type, r.city, r.notes, r.status, r.owner_id
    from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as r(name text, company text, email text, phone text, business_type text, city text, notes text, status text, owner_id uuid)
    where (select count(*) from public.leads where source <> 'website') + ${rows.length}::int <= ${MAX_SALES_LEADS}::int
    returning *`;
  if (!out.length) throw new HttpError(400, `The panel holds up to ${MAX_SALES_LEADS} sales leads. Delete some old ones first.`);
  return out.map(leadOut);
}

export async function createLead(me: Member, raw: unknown) {
  const v = LeadInput.parse(raw ?? {});
  if (!v.c && !v.n) throw new HttpError(400, 'Enter the business name.');
  await checkOwner(v.owner);
  const [l] = await insertLeads(me, 'manual', [v]);
  if (l.st === 'Won') await startClient(me, l);
  await logActivity(me.id, 'added', 'lead', l.id, { name: l.c || l.n });
  return l;
}

/** Leads from an Excel file, already read and sorted in the browser. Ones the team has are left out. */
export async function importLeads(me: Member, raw: unknown) {
  const { rows } = z.object({ rows: z.array(LeadInput.omit({ owner: true })).min(1, 'There are no leads to add.').max(MAX_SALES_LEADS) }).parse(raw ?? {});
  const seen = new Set((await sql`select phone as ph, email as e, company as c, city as ci from public.leads where source <> 'website'`).flatMap((l) => leadKeys({ ph: l.ph ?? '', e: l.e ?? '', c: l.c ?? '', ci: l.ci ?? '' })));
  const fresh = rows.filter((l) => {
    if (!l.c && !l.n) return false;
    const k = leadKeys(l);
    if (k.some((x) => seen.has(x))) return false;
    k.forEach((x) => seen.add(x));
    return true;
  });
  if (!fresh.length) throw new HttpError(400, 'These leads are already in the panel.');
  const out = await insertLeads(me, 'import', fresh);
  await logActivity(me.id, 'imported', 'leads', null, { name: `${out.length} from Excel` });
  return out;
}

export async function getLead(id: string) {
  const [l] = z.string().uuid().safeParse(id).success ? await leadRows(id) : [];
  if (!l) throw new HttpError(404, 'Lead not found.');
  return l;
}

/** A lead whose deal is done is a client. It gets a project of its own, unless it has one. */
async function startClient(me: Member, l: { id: string; c: string; n: string }) {
  const name = (l.c || l.n).slice(0, 80);
  const [p] = await sql`insert into public.projects (name, color, lead_id, created_by, client_id)
    select ${name}, '#a0603a', ${me.id}::uuid, ${me.id}::uuid, ${l.id}::uuid where not exists (select 1 from public.projects where client_id = ${l.id}::uuid) returning id`;
  if (p) await logActivity(me.id, 'created', 'project', p.id, { name });
}

/** New files on a client must be this person's fresh uploads that nothing else uses, so removing one can't delete anything else. */
async function checkClientFiles(me: Member, ids: string[], keep: string[]) {
  const added = [...new Set(ids.filter((x) => !keep.includes(x)))];
  if (!added.length) return;
  const ok = await sql`select f.id from public.files f
    where f.id = any(${added}::uuid[]) and f.created_by = ${me.id} and f.mime not like 'audio/%'
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.tasks t where f.id = any(t.images))
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))
      and not exists (select 1 from public.daily_items y where y.file_id = f.id or f.id = any(y.attachments))
      and not exists (select 1 from public.leads z where f.id = any(z.files))`;
  if (ok.length !== added.length) throw new HttpError(400, 'One of the files could not be found. Add it again.');
}

const LeadChange = LeadInput.extend({ val: z.number().min(0).max(1e10), files: z.array(z.string().uuid()).max(50, 'A client can have up to 50 files.') }).partial();

export async function updateLead(me: Member, id: string, raw: unknown) {
  const cur = await getLead(id), v = LeadChange.parse(raw ?? {}), x = { ...cur, ...v }, had = cur.files.map((f) => f.id), files = [...new Set(v.files ?? had)];
  if (!x.c && !x.n) throw new HttpError(400, 'Enter the business name.');
  if (v.owner !== cur.owner) await checkOwner(v.owner);
  await checkClientFiles(me, files, had);
  const [r] = await sql`update public.leads set name = ${x.n}, company = ${x.c || null}, email = ${x.e || null}, phone = ${x.ph || null}, business_type = ${x.t || (cur.src === 'website' ? null : 'Other')},
      city = ${x.ci || null}, notes = ${x.notes || null}, status = ${LEAD_STATUS[x.st]}, owner_id = ${x.owner || null}, deal_value = ${x.val || null},
      email_check = case when email is distinct from ${x.e || null} then null else email_check end, email_confirmed_at = case when email is distinct from ${x.e || null} then null else email_confirmed_at end,
      files = case when ${v.files === undefined} then files else ${files}::uuid[] end
    where id = ${id} returning id`;
  if (!r) throw new HttpError(404, 'Lead not found.');
  const gone = had.filter((f) => !files.includes(f));
  if (gone.length) await sql`delete from public.files where id = any(${gone}::uuid[])`;
  if (x.st === 'Won' && cur.st !== 'Won') await startClient(me, x);
  // Notes save by themselves while someone types, so they don't fill up Recent activity.
  if (Object.keys(v).some((k) => k !== 'notes')) await logActivity(me.id, 'updated', 'lead', id, { name: x.c || x.n, status: v.st });
  return getLead(id);
}

/** Sales leads only: what people sent from the website is kept. */
export async function deleteLead(me: Member, id: string) {
  const cur = await getLead(id);
  if (cur.src === 'website') throw new HttpError(403, 'Website leads are kept. Mark it Rejected instead.');
  if (cur.by !== me.id && !canAct(me, 'editor')) throw new HttpError(403, 'Only the person who added this lead, or an editor or admin, can delete it.');
  await sql`delete from public.leads where id = ${id}`;
  if (cur.files.length) await sql`delete from public.files where id = any(${cur.files.map((f) => f.id)}::uuid[])`;
  await logActivity(me.id, 'deleted', 'lead', id, { name: cur.c || cur.n });
}

export const PublicLeadInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  company: z.string().trim().max(120).optional(),
  service: z.string().trim().max(80).optional(),
  timing: z.string().trim().max(80).optional(),
  message: z.string().trim().max(5000).optional(),
});

export async function createPublicLead(raw: unknown, check: string | null = null) {
  const v = PublicLeadInput.parse(raw);
  const [r] = await sql`insert into public.leads (name, company, email, service, timing, message, email_check)
    values (${v.name}, ${v.company ?? null}, ${v.email.toLowerCase()}, ${v.service ?? null}, ${v.timing ?? null}, ${v.message ?? null}, ${check}) returning id`;
  await sql`insert into public.notifications (member_id, kind, title, link)
    select id, 'lead', ${`New lead: ${v.name}${v.company ? ', ' + v.company : ''}`}, '#leads' from public.team_members where active and role in ('admin','editor')`;
  await logActivity(null, 'received', 'lead', r.id, { name: v.name, service: v.service });
  return r;
}

/* ---------------- settings ---------------- */

const SETTINGS_MAP: Record<string, [string, string]> = {
  name: ['brand', 'name'], tagline: ['brand', 'tagline'],
  email: ['contact', 'email'], phone: ['contact', 'phone'], whatsapp: ['contact', 'whatsapp'], address: ['contact', 'address'],
  insta: ['social', 'instagram'], linkedin: ['social', 'linkedin'], x: ['social', 'x'], youtube: ['social', 'youtube'],
  title: ['seo', 'title'], desc: ['seo', 'description'],
};

export async function getSettingsFlat() {
  const rows = await sql`select key, value from public.settings`;
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const flat: Record<string, string> = {};
  for (const [k, [group, field]] of Object.entries(SETTINGS_MAP)) flat[k] = by[group]?.[field] ?? '';
  return flat;
}

export async function saveSettings(me: Member, raw: Record<string, unknown>) {
  const v = z.partialRecord(z.enum(Object.keys(SETTINGS_MAP) as [string, ...string[]]), z.string().max(400)).parse(raw);
  const groups: Record<string, Record<string, string | null>> = {};
  for (const [k, val] of Object.entries(v)) {
    const [g, f] = SETTINGS_MAP[k];
    (groups[g] ??= {})[f] = (val ?? "").trim() || null;
  }
  for (const [g, patch] of Object.entries(groups))
    await sql`update public.settings set value = value || ${JSON.stringify(patch)}::jsonb, updated_by = ${me.id}, updated_at = now() where key = ${g}`;
  await logActivity(me.id, 'updated', 'settings', null, { fields: Object.keys(v) });
}

/* ---------------- team ---------------- */

export async function listTeam() {
  return sql`select id, email, name, title, role, active, joined_at, (user_id is not null) as signed_up from public.team_members order by created_at`;
}

export async function inviteMember(me: Member, raw: { email: string; role: string; name?: string; title?: string }) {
  const v = z.object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
    role: z.enum(['admin', 'editor', 'member']),
    name: z.string().trim().max(80).optional(),
    title: z.string().trim().max(80).optional(),
  }).parse(raw);
  const [r] = await sql`insert into public.team_members (email, role, name, title, invited_by) values (${v.email}, ${v.role}, ${v.name || null}, ${v.title || null}, ${me.id})
    on conflict (email) do update set active = true, role = excluded.role returning id, email, role`;
  await logActivity(me.id, 'invited', 'team member', r.id, { email: v.email, role: v.role });
  return r;
}

export async function updateMember(me: Member, id: string, raw: Record<string, unknown>) {
  const self = id === me.id;
  const v = z.object({ name: z.string().trim().min(1, 'Enter a name').max(80), title: z.string().trim().max(80), role: z.enum(['admin', 'editor', 'member']), active: z.boolean() }).partial().parse(raw);
  if ((v.role !== undefined || v.active !== undefined) && !canAct(me, 'admin')) throw new HttpError(403, 'Only admins change roles or access.');
  if (!self && (v.name !== undefined || v.title !== undefined) && !canAct(me, 'admin')) throw new HttpError(403, 'You can only edit your own profile.');
  if (self && (v.role && v.role !== 'admin' || v.active === false)) {
    const [{ n }] = await sql`select count(*)::int as n from public.team_members where role = 'admin' and active and id <> ${id}`;
    if (!n) throw new HttpError(400, 'You are the only admin. Make someone else an admin first.');
  }
  const [r] = await sql`update public.team_members set name = coalesce(${v.name ?? null}, name), title = coalesce(${v.title ?? null}, title),
      role = coalesce(${v.role ?? null}, role), active = coalesce(${v.active ?? null}, active)
    where id = ${id} returning id, email, role, active`;
  if (!r) throw new HttpError(404, 'Team member not found.');
  await logActivity(me.id, 'updated', 'team member', id, { email: r.email, ...v });
  return r;
}

/* ---------------- check-ins, inbox, activity ---------------- */

export async function postCheckin(me: Member, body: string) {
  const text = z.string().trim().min(1).max(1000).parse(body);
  await sql`insert into public.checkins (member_id, body, day) values (${me.id}, ${text}, (now() at time zone ${TZ})::date)
    on conflict (member_id, day) do update set body = excluded.body, created_at = now()`;
}

export async function markNotificationsRead(me: Member) {
  await sql`update public.notifications set read_at = now() where member_id = ${me.id} and read_at is null`;
}

/* ---------------- docs ---------------- */

const DocInput = z.object({ title: z.string().trim().min(1).max(160), category: z.string().trim().max(40), body: z.string().max(200000) }).partial();

export async function createDoc(me: Member, raw: unknown) {
  const v = DocInput.parse(raw);
  const [r] = await sql`insert into public.docs (title, category, body, author_id, updated_by)
    values (${v.title || 'Untitled'}, ${v.category || null}, ${v.body ?? ''}, ${me.id}, ${me.id}) returning id`;
  await logActivity(me.id, 'created', 'doc', r.id, { title: v.title || 'Untitled' });
  return r;
}

export async function updateDoc(me: Member, id: string, raw: unknown) {
  const v = DocInput.parse(raw);
  const [r] = await sql`update public.docs set title = coalesce(${v.title ?? null}, title), category = coalesce(${v.category ?? null}, category),
      body = coalesce(${v.body ?? null}, body), updated_by = ${me.id} where id = ${id} returning id`;
  if (!r) throw new HttpError(404, 'Doc not found.');
}

export async function deleteDoc(me: Member, id: string) {
  const [r] = await sql`delete from public.docs where id = ${id} returning title`;
  if (!r) throw new HttpError(404, 'Doc not found.');
  await logActivity(me.id, 'deleted', 'doc', id, { title: r.title });
}

/* ---------------- uploaded files ---------------- */

/** Vercel accepts request bodies up to 4.5 MB, so files are capped at 4 MB. */
export const MAX_FILE = 4 * 1024 * 1024;

export type Upload = { name: string; mime: string; bytes: Buffer };

/** Works out what an upload really is from its name and first bytes, not the browser's claim. */
export function sniff(name: string, bytes: Buffer): { kind: 'pdf' | 'md' | 'txt' | 'png' | 'jpg' | 'webp'; mime: string } | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const head = bytes.subarray(0, 12);
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') return { kind: 'pdf', mime: 'application/pdf' };
  if (head[0] === 0x89 && head.subarray(1, 4).toString('latin1') === 'PNG') return { kind: 'png', mime: 'image/png' };
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: 'jpg', mime: 'image/jpeg' };
  if (head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP') return { kind: 'webp', mime: 'image/webp' };
  const isText = !bytes.subarray(0, 8000).includes(0);
  if (isText && ['md', 'markdown'].includes(ext)) return { kind: 'md', mime: 'text/markdown' };
  if (isText && ext === 'txt') return { kind: 'txt', mime: 'text/plain' };
  return null;
}

export async function saveFile(me: Member, f: Upload) {
  if (!f.bytes.length) throw new HttpError(400, 'That file is empty.');
  if (f.bytes.length > MAX_FILE) throw new HttpError(413, 'Files can be up to 4 MB.');
  const name = f.name.replace(/[\\/\r\n]/g, '_').slice(0, 200) || 'file';
  const [r] = await sql`insert into public.files (name, mime, size, data, created_by)
    values (${name}, ${f.mime}, ${f.bytes.length}, decode(${f.bytes.toString('hex')}, 'hex'), ${me.id}) returning id`;
  return r.id as string;
}

export async function getFile(id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const [r] = await sql`select name, mime, encode(data, 'base64') as b64 from public.files where id = ${id}`;
  return r ? { name: r.name as string, mime: r.mime as string, data: Buffer.from(r.b64, 'base64') } : null;
}

/** A screenshot or photo for a task: PNG, JPEG or WebP. */
export async function saveTaskImage(me: Member, f: Upload) {
  const t = sniff(f.name, f.bytes);
  if (!t || !['png', 'jpg', 'webp'].includes(t.kind)) throw new HttpError(415, 'Images can be PNG, JPEG or WebP.');
  const id = await saveFile(me, { ...f, mime: t.mime });
  return { id, name: f.name };
}

/** A recorded voice note for a chat message or a task: MP4, WebM or Ogg audio, depending on the browser that recorded it. */
export async function saveVoiceNote(me: Member, f: Upload) {
  const b = f.bytes;
  const mime = b.subarray(4, 8).toString('latin1') === 'ftyp' ? 'audio/mp4' : b.subarray(0, 4).toString('hex') === '1a45dfa3' ? 'audio/webm' : b.subarray(0, 4).toString('latin1') === 'OggS' ? 'audio/ogg' : null;
  if (!mime) throw new HttpError(415, 'That recording could not be read. Record it again.');
  return { id: await saveFile(me, { ...f, mime }) };
}

/** The part of a file a "Range" header asks for. iPhones only play audio that is served in parts. Null: send all of it. */
export function byteRange(header: string | null, size: number): { start: number; end: number } | 'invalid' | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end ? 'invalid' : { start, end };
}

const titleFrom = (name: string) => name.replace(/\.(md|markdown|txt|pdf)$/i, '').replace(/[_-]+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 160) || 'Untitled';

/** A doc made from an uploaded PDF, Markdown or text file. Markdown and text become editable text; a PDF is kept as the file. */
export async function createDocFromUpload(me: Member, f: Upload, category: string) {
  const t = sniff(f.name, f.bytes);
  if (!t || !['pdf', 'md', 'txt'].includes(t.kind)) throw new HttpError(415, 'Docs take PDF, Markdown (.md) or text (.txt) files.');
  const title = titleFrom(f.name), cat = category.trim().slice(0, 40) || null;
  let r;
  if (t.kind === 'pdf') {
    const fileId = await saveFile(me, { ...f, mime: t.mime });
    [r] = await sql`insert into public.docs (title, category, body, format, file_id, file_name, file_size, author_id, updated_by)
      values (${title}, ${cat}, '', 'pdf', ${fileId}, ${f.name.slice(0, 200)}, ${f.bytes.length}, ${me.id}, ${me.id}) returning id`;
  } else {
    if (f.bytes.length > MAX_FILE) throw new HttpError(413, 'Files can be up to 4 MB.');
    const body = f.bytes.toString('utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n').slice(0, 200000);
    [r] = await sql`insert into public.docs (title, category, body, format, file_name, file_size, author_id, updated_by)
      values (${title}, ${cat}, ${body}, ${t.kind}, ${f.name.slice(0, 200)}, ${f.bytes.length}, ${me.id}, ${me.id}) returning id`;
  }
  await logActivity(me.id, 'uploaded', 'doc', r.id, { title });
  const [d] = await sql`select id, title, category, body, format, file_id, file_name, file_size, updated_at, author_id from public.docs where id = ${r.id}`;
  return d;
}

/** A receipt for a money entry: a photo or a PDF. */
export async function saveReceipt(me: Member, f: Upload) {
  const t = sniff(f.name, f.bytes);
  if (!t || !['pdf', 'png', 'jpg', 'webp'].includes(t.kind)) throw new HttpError(415, 'Receipts can be a photo (JPG, PNG, WebP) or a PDF.');
  return { id: await saveFile(me, { ...f, mime: t.mime }), name: f.name.slice(0, 200) };
}

/* ---------------- money ---------------- */

export const MONEY_CATEGORIES = {
  expense: ['Software and tools', 'Hosting and domains', 'Marketing and ads', 'Freelancers', 'Salaries', 'Travel', 'Food', 'Office and supplies', 'Equipment', 'Fees and taxes', 'Other'],
  income: ['Client payment', 'Advance', 'Retainer', 'Refund', 'Investment', 'Other'],
};

const MoneyInput = z.object({
  k: z.enum(['expense', 'income']),
  amt: z.coerce.number().positive('Enter an amount above zero').max(1e10),
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  cat: z.string().trim().min(1, 'Pick a category').max(60),
  desc: z.string().trim().max(500),
  who: uuidOrEmpty,
  m: z.string().trim().max(40),
  pj: uuidOrEmpty,
  rc: uuidOrEmpty,
});

const moneyOut = (r: Record<string, any>) => ({
  id: r.id, k: r.kind, amt: Number(r.amount), d: ymd(r.day), cat: r.category, desc: r.description, who: r.person_id || '', m: r.method,
  pj: r.project_id || '', rc: r.receipt_id || '', rn: r.receipt_name || '', by: r.created_by || '', at: r.created_at,
});

export async function listMoney() {
  const rows = await sql`select e.*, f.name as receipt_name from public.money_entries e left join public.files f on f.id = e.receipt_id
    order by e.day desc, e.created_at desc limit 5000`;
  return rows.map(moneyOut);
}

const nullIfEmpty = (s?: string) => s || null;

export async function createMoney(me: Member, raw: unknown) {
  const v = MoneyInput.parse(raw);
  const [r] = await sql`insert into public.money_entries (kind, amount, day, category, description, person_id, method, project_id, receipt_id, created_by, updated_by)
    values (${v.k}, ${v.amt}, ${v.d}, ${v.cat}, ${v.desc}, ${nullIfEmpty(v.who)}, ${v.m}, ${nullIfEmpty(v.pj)}, ${nullIfEmpty(v.rc)}, ${me.id}, ${me.id}) returning id`;
  await logActivity(me.id, 'added', v.k, r.id, { title: `₹${v.amt.toLocaleString('en-IN')} ${v.cat}${v.desc ? ': ' + v.desc : ''}`.slice(0, 160) });
  const [row] = await sql`select e.*, f.name as receipt_name from public.money_entries e left join public.files f on f.id = e.receipt_id where e.id = ${r.id}`;
  return moneyOut(row);
}

/** Whoever added an entry can change it; admins can change any. */
async function ownMoney(me: Member, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Entry not found.');
  const [e] = await sql`select created_by from public.money_entries where id = ${id}`;
  if (!e) throw new HttpError(404, 'Entry not found.');
  if (e.created_by !== me.id && !canAct(me, 'admin')) throw new HttpError(403, 'Only the person who added this entry, or an admin, can change it.');
}

export async function updateMoney(me: Member, id: string, raw: unknown) {
  await ownMoney(me, id);
  const v = MoneyInput.parse(raw);
  await sql`update public.money_entries set kind = ${v.k}, amount = ${v.amt}, day = ${v.d}, category = ${v.cat}, description = ${v.desc},
    person_id = ${nullIfEmpty(v.who)}, method = ${v.m}, project_id = ${nullIfEmpty(v.pj)}, receipt_id = ${nullIfEmpty(v.rc)}, updated_by = ${me.id} where id = ${id}`;
  await logActivity(me.id, 'updated', v.k, id, { title: `₹${v.amt.toLocaleString('en-IN')} ${v.cat}`.slice(0, 160) });
  const [row] = await sql`select e.*, f.name as receipt_name from public.money_entries e left join public.files f on f.id = e.receipt_id where e.id = ${id}`;
  return moneyOut(row);
}

export async function deleteMoney(me: Member, id: string) {
  await ownMoney(me, id);
  const [r] = await sql`delete from public.money_entries where id = ${id} returning kind, amount, category`;
  await logActivity(me.id, 'deleted', r.kind, id, { title: `₹${Number(r.amount).toLocaleString('en-IN')} ${r.category}` });
}

/* ---------------- ideas ---------------- */

export const IDEA_STATUS = ['new', 'exploring', 'planned', 'done', 'parked'] as const;

const ideaOut = (r: Record<string, any>) => ({
  id: r.id as string,
  t: r.title as string,
  body: r.body as string,
  s: r.status as string,
  tag: r.tag as string,
  img: ((r.images as string[] | null) ?? []).map(String),
  att: ((r.attachments as any[] | null) ?? []).map((a) => (typeof a === 'string' ? { id: a, name: 'PDF', size: 0 } : a)),
  votes: ((r.votes as string[] | null) ?? []).map(String),
  by: (r.author_id as string) ?? '',
  at: r.created_at,
  up: r.updated_at,
});

const IdeaInput = z.object({
  t: z.string().trim().max(200),
  body: z.string().max(50000),
  s: z.enum(IDEA_STATUS),
  tag: z.string().trim().max(40),
  img: z.array(z.string().uuid()).max(12, 'An idea can have up to 12 images.'),
  att: z.array(z.string().uuid()).max(10, 'An idea can have up to 10 PDFs.'),
}).partial();

/** Rows with each attachment's file name and size, for the cards and the panel. */
async function ideaRows(where: { id?: string } = {}) {
  return sql`select i.*, coalesce((select json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size) order by a.n)
        from unnest(i.attachments) with ordinality a(fid, n) join public.files f on f.id = a.fid), '[]') as attachments
      from public.ideas i where (${where.id ?? null}::uuid is null or i.id = ${where.id ?? null}) order by i.updated_at desc`;
}

export async function listIdeas() {
  return (await ideaRows()).map(ideaOut);
}

/** New files on an idea must be fresh uploads of the right kind that nothing else uses, so removing one can't delete anything else. */
async function checkIdeaFiles(ids: string[], keep: string[], kind: 'image' | 'pdf') {
  const added = ids.filter((id) => !keep.includes(id));
  if (!added.length) return;
  const ok = await sql`select f.id from public.files f
    where f.id = any(${added}::uuid[]) and (case when ${kind} = 'pdf' then f.mime = 'application/pdf' else f.mime like 'image/%' end)
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.tasks t where f.id = any(t.images))
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))
      and not exists (select 1 from public.daily_items y where y.file_id = f.id or f.id = any(y.attachments))
      and not exists (select 1 from public.leads z where f.id = any(z.files))`;
  if (ok.length !== new Set(added).size) throw new HttpError(400, `One of the ${kind === 'pdf' ? 'PDFs' : 'images'} could not be found. Add it again.`);
}

export async function createIdea(me: Member, raw: unknown) {
  const v = IdeaInput.parse(raw ?? {});
  await checkIdeaFiles(v.img ?? [], [], 'image');
  await checkIdeaFiles(v.att ?? [], [], 'pdf');
  const [r] = await sql`insert into public.ideas (title, body, status, tag, images, attachments, author_id, updated_by)
    values (${v.t ?? ''}, ${v.body ?? ''}, ${v.s ?? 'new'}, ${v.tag ?? ''}, ${v.img ?? []}, ${v.att ?? []}, ${me.id}, ${me.id}) returning id`;
  if (v.t) await logActivity(me.id, 'shared', 'idea', r.id, { title: v.t });
  return ideaOut((await ideaRows({ id: r.id }))[0]);
}

async function findIdea(id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Idea not found.');
  const [cur] = await ideaRows({ id });
  if (!cur) throw new HttpError(404, 'Idea not found.');
  return ideaOut(cur);
}

/** Anyone on the team can add to an idea: it's a shared board. */
export async function updateIdea(me: Member, id: string, raw: unknown) {
  const cur = await findIdea(id);
  const v = IdeaInput.parse(raw ?? {});
  const curAtt = cur.att.map((a: any) => a.id as string);
  if (v.img) await checkIdeaFiles(v.img, cur.img, 'image');
  if (v.att) await checkIdeaFiles(v.att, curAtt, 'pdf');
  const next = { t: v.t ?? cur.t, body: v.body ?? cur.body, s: v.s ?? cur.s, tag: v.tag ?? cur.tag, img: v.img ?? cur.img, att: v.att ?? curAtt };
  await sql`update public.ideas set title = ${next.t}, body = ${next.body}, status = ${next.s}, tag = ${next.tag},
      images = ${next.img}, attachments = ${next.att}, updated_by = ${me.id} where id = ${id}`;
  const gone = [...cur.img.filter((x) => !next.img.includes(x)), ...curAtt.filter((x) => !next.att.includes(x))];
  if (gone.length) await sql`delete from public.files where id = any(${gone}::uuid[])`;
  if (!cur.t && next.t) await logActivity(me.id, 'shared', 'idea', id, { title: next.t });
  else if (v.s && v.s !== cur.s) await logActivity(me.id, 'moved', 'idea', id, { title: next.t, status: v.s });
  return ideaOut((await ideaRows({ id }))[0]);
}

/** Adds or takes back your upvote. */
export async function voteIdea(me: Member, id: string) {
  await findIdea(id);
  const [r] = await sql`update public.ideas set votes = case when ${me.id}::uuid = any(votes) then array_remove(votes, ${me.id}::uuid) else array_append(votes, ${me.id}::uuid) end
    where id = ${id} returning votes`;
  return { votes: (r.votes as string[]).map(String) };
}

/** Whoever shared an idea, or an editor or admin, can delete it. Its images and PDFs go with it. */
export async function deleteIdea(me: Member, id: string) {
  const cur = await findIdea(id);
  if (cur.by && cur.by !== me.id && !canAct(me, 'editor')) throw new HttpError(403, 'Only the person who shared this idea, or an editor or admin, can delete it.');
  await sql`delete from public.ideas where id = ${id}`;
  const files = [...cur.img, ...cur.att.map((a: any) => a.id as string)];
  if (files.length) await sql`delete from public.files where id = any(${files}::uuid[])`;
  if (cur.t) await logActivity(me.id, 'deleted', 'idea', id, { title: cur.t });
}

/** A PDF for an idea. */
export async function saveIdeaPdf(me: Member, f: Upload) {
  const t = sniff(f.name, f.bytes);
  if (!t || t.kind !== 'pdf') throw new HttpError(415, 'Attachments must be PDF files.');
  return { id: await saveFile(me, { ...f, mime: t.mime }), name: f.name.slice(0, 200), size: f.bytes.length };
}

/* ---------------- analytics ---------------- */

export async function analyticsSummary(days: number) {
  const since = `${Math.max(1, Math.min(365, days))} days`;
  const [series, totals, clicks, sources, pages, devices, countries, prev] = await Promise.all([
    sql`select to_char(g.d, 'YYYY-MM-DD') as day,
          count(distinct e.session_id) filter (where e.event = 'pageview') as v,
          count(*) filter (where e.event = 'click') as c
        from generate_series((now() at time zone ${TZ})::date - (${since})::interval + interval '1 day', (now() at time zone ${TZ})::date, interval '1 day') g(d)
        left join public.analytics_events e on (e.created_at at time zone ${TZ})::date = g.d::date
        group by g.d order by g.d`,
    sql`select count(distinct session_id) filter (where event='pageview')::int as visitors, count(*) filter (where event='pageview')::int as views,
          count(*) filter (where event='click')::int as clicks, count(*) filter (where event='form_submit')::int as briefs
        from public.analytics_events where created_at > now() - (${since})::interval`,
    sql`select label, path, count(*)::int as n from public.analytics_events where event='click' and created_at > now() - (${since})::interval
        group by label, path order by n desc limit 8`,
    sql`select coalesce(nullif(source,''),'Direct') as k, count(distinct session_id)::int as n from public.analytics_events
        where event='pageview' and created_at > now() - (${since})::interval group by 1 order by n desc limit 6`,
    sql`select path as k, count(*)::int as n from public.analytics_events where event='pageview' and created_at > now() - (${since})::interval
        group by 1 order by n desc limit 8`,
    sql`select coalesce(device,'desktop') as k, count(distinct session_id)::int as n from public.analytics_events
        where event='pageview' and created_at > now() - (${since})::interval group by 1 order by n desc`,
    sql`select coalesce(country,'Unknown') as k, count(distinct session_id)::int as n from public.analytics_events
        where event='pageview' and created_at > now() - (${since})::interval group by 1 order by n desc limit 6`,
    sql`select count(distinct session_id) filter (where event='pageview')::int as visitors, count(*) filter (where event='click')::int as clicks
        from public.analytics_events where created_at > now() - 2 * (${since})::interval and created_at <= now() - (${since})::interval`,
  ]);
  return {
    series: series.map((r) => ({ day: r.day, v: Number(r.v), c: Number(r.c) })),
    totals: totals[0],
    previous: prev[0],
    clicks, sources, pages, devices, countries,
  };
}

const TrackInput = z.object({
  event: z.enum(['pageview', 'click', 'form_submit']),
  path: z.string().max(300),
  label: z.string().max(120).optional(),
  referrer: z.string().max(500).optional(),
  session_id: z.string().max(64),
  device: z.enum(['mobile', 'desktop', 'tablet']).optional(),
});

function sourceFrom(referrer?: string) {
  if (!referrer) return 'Direct';
  try {
    const h = new URL(referrer).hostname.replace(/^www\./, '');
    if (h.includes('thirdbots')) return 'Direct';
    for (const [k, n] of [['google', 'Google'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['facebook', 'Facebook'], ['t.co', 'X'], ['x.com', 'X'], ['bing', 'Bing'], ['youtube', 'YouTube']] as const)
      if (h.includes(k)) return n;
    return h;
  } catch {
    return 'Other';
  }
}

export async function recordEvent(raw: unknown, country: string | null) {
  const v = TrackInput.parse(raw);
  await sql`insert into public.analytics_events (event, path, label, referrer, source, device, country, session_id)
    values (${v.event}, ${v.path}, ${v.label ?? null}, ${v.referrer ?? null}, ${sourceFrom(v.referrer)}, ${v.device ?? null}, ${country}, ${v.session_id})`;
}

/* ---------------- everything the workspace needs on load ---------------- */

export async function loadState(me: Member) {
  const [team, projects, tasks, settings, leads, checkins, inbox, activity, docs, money, ideas] = await Promise.all([
    listTeam(),
    sql`select id, name, color, status, target_date, created_by, coalesce(client_id::text, '') as lead from public.projects where status <> 'archived' order by created_at`,
    listTasks(),
    getSettingsFlat(),
    listLeads(),
    sql`select member_id, body from public.checkins where day = (now() at time zone ${TZ})::date`,
    sql`select id, kind, title, link, read_at, created_at from public.notifications where member_id = ${me.id} order by created_at desc limit 40`,
    sql`select a.action, a.entity, a.entity_id, a.detail, a.created_at, a.actor_id from public.activity_log a order by a.created_at desc limit 15`,
    sql`select d.id, d.title, d.category, d.body, d.format, d.file_id, d.file_name, d.file_size, d.updated_at, d.author_id from public.docs d order by d.updated_at desc`,
    listMoney(),
    listIdeas(),
  ]);
  return { me, team, projects, tasks, settings, leads, checkins, inbox, activity, docs, money, ideas, moneyCategories: MONEY_CATEGORIES, today: new Date().toISOString().slice(0, 10) };
}
