/** Team chat: one room for everyone on the team, with work updates that can be read on their own. */
import { z } from 'zod';
import { sql } from '@/lib/db';
import { HttpError, type Member } from '@/lib/member';
import { STATUS_FROM_DB } from '@/lib/data';
import { pushLater } from '@/lib/push';

const PAGE = 50;

const MessageInput = z.object({
  body: z.string().trim().max(4000, 'Messages can be up to 4000 characters.').default(''),
  kind: z.enum(['message', 'update']).default('message'),
  img: z.array(z.string().uuid()).max(6, 'A message can have up to 6 images.').default([]),
  tasks: z.array(z.number().int().positive().max(2147483647)).max(5, 'A message can link up to 5 tasks.').default([]),
  reply: z.number().int().positive().max(2147483647).nullable().default(null),
  voice: z.object({ id: z.string().uuid(), secs: z.number().int().min(1).max(600) }).nullable().default(null),
}).refine((v) => v.body || v.img.length || v.tasks.length || v.voice, 'Write a message, record a voice note, add an image or link a task.');

type Row = Awaited<ReturnType<typeof sql>>[number];
const out = (r: Row) => ({
  id: Number(r.id),
  by: (r.member_id as string | null) ?? '',
  kind: r.kind as 'message' | 'update',
  body: r.body as string,
  img: ((r.images as string[] | null) ?? []).map(String),
  task: r.task ? Number(r.task) : null,
  tasks: ((r.linked as { id: number; t: string; s: string; a: string | null }[] | null) ?? []).map((t) => ({ id: t.id, t: t.t, s: STATUS_FROM_DB[t.s] ?? t.s, a: t.a ?? '' })),
  reply: r.quote as { id: number; by: string; body: string; img: boolean; voice: boolean; task: number | null } | null,
  voice: r.voice ? { id: String(r.voice), secs: Number(r.voice_secs) || 0 } : null,
  at: r.created_at,
});

const messageId = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, 'Message not found.');
  return id;
};

/**
 * Who a message tags. "@Name" tags that person, a first name is enough when only one person has it, and "@everyone" or "@all" tags the whole team.
 * public/app.js highlights tags by the same rules (tagRules), so keep the two in step.
 */
export function taggedIn(body: string, team: { id: string; name: string | null; email: string }[]) {
  const labels = new Map<string, string[]>();
  const add = (label: string, id: string) => labels.set(label, [...(labels.get(label) ?? []), id]);
  const names = team.map((m) => ({ id: m.id, name: (m.name?.trim() || m.email.split('@')[0]).toLowerCase() }));
  names.forEach((m) => add(m.name, m.id));
  names.forEach((m) => {
    const first = m.name.split(/\s+/)[0];
    if (first !== m.name && names.filter((x) => x.name.split(/\s+/)[0] === first).length === 1) add(first, m.id);
  });
  for (const all of ['everyone', 'all']) labels.set(all, team.map((m) => m.id));
  const any = [...labels.keys()].sort((a, b) => b.length - a.length).map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const found = body.matchAll(new RegExp(`(^|[^\\p{L}\\p{N}_.@/=-])@(${any})(?![\\p{L}\\p{N}_])`, 'giu'));
  return [...new Set([...found].flatMap((f) => labels.get(f[2].toLowerCase()) ?? []))];
}

/** Linked tasks are read fresh each time, so a card shows the task's title and status as they are now. Deleted tasks drop off. */
async function chatRows(where: { id?: number; before?: number | null; only?: string | null }, limit: number) {
  return sql`select m.id, m.member_id, m.kind, m.body, m.images, m.voice, m.voice_secs, m.created_at, t.number as task,
      (select json_agg(json_build_object('id', l.number, 't', l.title, 's', l.status, 'a', l.assignee_id) order by array_position(m.tasks, l.number::int))
        from public.tasks l where l.number = any(m.tasks) and l.status <> 'cancelled') as linked,
      (select json_build_object('id', q.id, 'by', coalesce(q.member_id::text, ''), 'body', left(q.body, 200), 'img', cardinality(q.images) > 0, 'voice', q.voice is not null, 'task', q.tasks[1])
        from public.chat_messages q where q.id = m.reply_to) as quote
    from public.chat_messages m left join public.tasks t on t.number = m.task_number
    where (${where.id ?? null}::int is null or m.id = ${where.id ?? null}) and (${where.before ?? null}::int is null or m.id < ${where.before ?? null})
      and (${where.only ?? null}::text is null or m.kind = ${where.only ?? null})
    order by m.id desc limit ${limit}`;
}

/** The newest messages, oldest first. `before` pages back through history; `kind` "update" lists work updates only. */
export async function listChat(before: string | null, kind: string | null) {
  const cut = before ? messageId(before) : null;
  const only = kind === 'update' ? 'update' : null;
  const rows = await chatRows({ before: cut, only }, PAGE + 1);
  return { messages: rows.slice(0, PAGE).reverse().map(out), more: rows.length > PAGE };
}

/** How many messages from other people are waiting, who wrote the latest one, and how many of this person's tags are unread. */
export async function chatUnread(me: Member) {
  const [rows, [t]] = await Promise.all([
    sql`select member_id, count(*) over ()::int as n from public.chat_messages
      where id > coalesce((select last_id from public.chat_reads where member_id = ${me.id}), 0) and member_id is distinct from ${me.id}
      order by id desc limit 1`,
    sql`select count(*)::int as n from public.notifications where member_id = ${me.id} and read_at is null and link like '#chat/%'`,
  ]);
  return { unread: (rows[0]?.n as number) ?? 0, by: (rows[0]?.member_id as string) ?? '', tags: t.n as number };
}

export async function markChatRead(me: Member, raw: unknown) {
  const { id } = z.object({ id: z.number().int().min(0).max(2147483647) }).parse(raw);
  // Never past the newest message, so a wrong number can't hide later ones.
  await sql`insert into public.chat_reads (member_id, last_id)
    values (${me.id}, least(${id}::int, (select coalesce(max(id), 0) from public.chat_messages)))
    on conflict (member_id) do update set last_id = greatest(public.chat_reads.last_id, excluded.last_id)`;
  // A tag seen in the chat doesn't need to wait in the inbox as well.
  await sql`update public.notifications set read_at = now() where member_id = ${me.id} and read_at is null
    and case when link like '#chat/%' then split_part(link, '/', 2)::int <= ${id} else false end`;
}

/** Saves a message, puts it in the inbox of anyone it tags, then notifies everyone else on the devices where they turned notifications on. */
export async function sendChat(me: Member, raw: unknown) {
  const v = MessageInput.parse(raw ?? {});
  if (v.img.length) {
    // Only fresh image uploads: deleting a message deletes its images, so they can't belong to anything else.
    const ok = await sql`select f.id from public.files f where f.id = any(${v.img}::uuid[]) and f.mime like 'image/%' and f.created_by = ${me.id}
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.tasks t where f.id = any(t.images))
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))
      and not exists (select 1 from public.daily_items y where y.file_id = f.id or f.id = any(y.attachments))
      and not exists (select 1 from public.leads z where f.id = any(z.files))`;
    if (ok.length !== v.img.length) throw new HttpError(400, 'One of the images could not be found. Add it again.');
  }
  if (v.voice) {
    // A fresh recording by the sender: deleting the message deletes it.
    const ok = await sql`select f.id from public.files f where f.id = ${v.voice.id} and f.mime like 'audio/%' and f.created_by = ${me.id}
      and not exists (select 1 from public.chat_messages c where c.voice = f.id)
      and not exists (select 1 from public.tasks t where t.voice @> jsonb_build_array(jsonb_build_object('id', f.id::text)))`;
    if (!ok.length) throw new HttpError(400, 'The voice note could not be found. Record it again.');
  }
  const numbers = [...new Set(v.tasks)];
  if (numbers.length) {
    const found = await sql`select number from public.tasks where number = any(${numbers}::int[])`;
    if (found.length !== numbers.length) throw new HttpError(400, 'One of the linked tasks no longer exists. Remove it and send again.');
  }
  if (v.reply && !(await sql`select 1 from public.chat_messages where id = ${v.reply}`).length) throw new HttpError(400, 'The message you are replying to was deleted. Remove the reply and send again.');
  const from = me.name || me.email.split('@')[0];
  const text = Array.from(v.body.replace(/\s+/g, ' '));
  const team = (await sql`select id, name, email from public.team_members where active`) as { id: string; name: string | null; email: string }[];
  const others = team.filter((m) => m.id !== me.id);
  const tagged = taggedIn(v.body, team).filter((id) => id !== me.id);
  const note = `${from} tagged you in Team chat: ${text.length > 120 ? text.slice(0, 119).join('') + '…' : text.join('')}`;
  // One statement, so a message is never saved without its tags.
  const [saved] = await sql`with m as (insert into public.chat_messages (member_id, kind, body, images, tasks, reply_to, voice, voice_secs) values (${me.id}, ${v.kind}, ${v.body}, ${v.img}, ${numbers}, ${v.reply}, ${v.voice?.id ?? null}, ${v.voice?.secs ?? null}) returning id),
      n as (insert into public.notifications (member_id, kind, title, link) select t.id, 'mention', ${note}, '#chat/' || m.id from m, unnest(${tagged}::uuid[]) as t(id))
    select id from m`;
  const message = out((await chatRows({ id: saved.id }, 1))[0]);
  const body = text.length > 160 ? text.slice(0, 159).join('') + '…' : text.join('') || (v.voice ? `Sent a voice note (${Math.floor(v.voice.secs / 60)}:${String(v.voice.secs % 60).padStart(2, '0')})` : message.tasks.length ? Array.from(`Linked TB-${message.tasks[0].id}: ${message.tasks[0].t}`).slice(0, 160).join('') : v.img.length > 1 ? `Sent ${v.img.length} images` : 'Sent an image');
  // A tag has its own notification, so the next chat message doesn't replace it on screen.
  for (const m of others) pushLater(m.id, tagged.includes(m.id) ? { title: `${from} tagged you in Team chat`, body, url: `/#chat/${message.id}`, tag: 'chat-tag' } : { title: message.reply?.by === m.id ? `${from} replied to you` : v.kind === 'update' ? `${from} posted a work update` : `${from} in Team chat`, body, url: '/#chat', tag: 'chat' });
  return message;
}

/** Only the person who wrote a message can delete it. Its images and voice note go with it. */
export async function deleteChat(me: Member, raw: string) {
  const [r] = await sql`delete from public.chat_messages where id = ${messageId(raw)} and member_id = ${me.id} returning images, voice`;
  if (!r) throw new HttpError(404, 'You can only delete your own messages.');
  await sql`delete from public.notifications where link = ${'#chat/' + messageId(raw)}`;
  const files = [...(r.images ?? []), ...(r.voice ? [r.voice] : [])];
  if (files.length) await sql`delete from public.files where id = any(${files}::uuid[])`;
}

/** Remembers which task was made from a message. */
export async function linkChatTask(raw: string, body: unknown) {
  const { task } = z.object({ task: z.number().int().positive() }).parse(body);
  const [r] = await sql`update public.chat_messages set task_number = ${task}
    where id = ${messageId(raw)} and exists (select 1 from public.tasks where number = ${task}) returning id`;
  if (!r) throw new HttpError(404, 'Message or task not found.');
}

/** Copies a message's images and voice note for a task, so deleting the message or the task never removes the other's files. */
export async function copyChatImages(me: Member, raw: string) {
  const rows = await sql`insert into public.files (name, mime, size, data, created_by)
    select f.name, f.mime, f.size, f.data, ${me.id} from public.files f
    where f.id = any(select unnest(images) from public.chat_messages where id = ${messageId(raw)}) returning id`;
  const [v] = await sql`with src as (select f.name, f.mime, f.size, f.data, m.voice_secs from public.chat_messages m join public.files f on f.id = m.voice where m.id = ${messageId(raw)}),
      made as (insert into public.files (name, mime, size, data, created_by) select name, mime, size, data, ${me.id} from src returning id)
    select made.id, src.voice_secs as secs from made, src`;
  return { img: rows.map((r) => String(r.id)), voice: v ? [{ id: String(v.id), secs: Number(v.secs) || 1, by: me.id }] : [] };
}
