/** Team chat: one room for everyone on the team, with work updates that can be read on their own. */
import { z } from 'zod';
import { sql } from '@/lib/db';
import { HttpError, type Member } from '@/lib/member';
import { pushLater } from '@/lib/push';

const PAGE = 50;

const MessageInput = z.object({
  body: z.string().trim().max(4000, 'Messages can be up to 4000 characters.').default(''),
  kind: z.enum(['message', 'update']).default('message'),
  img: z.array(z.string().uuid()).max(6, 'A message can have up to 6 images.').default([]),
}).refine((v) => v.body || v.img.length, 'Write a message or add an image.');

type Row = Awaited<ReturnType<typeof sql>>[number];
const out = (r: Row) => ({
  id: Number(r.id),
  by: (r.member_id as string | null) ?? '',
  kind: r.kind as 'message' | 'update',
  body: r.body as string,
  img: ((r.images as string[] | null) ?? []).map(String),
  task: r.task ? Number(r.task) : null,
  at: r.created_at,
});

const messageId = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, 'Message not found.');
  return id;
};

/** The newest messages, oldest first. `before` pages back through history; `kind` "update" lists work updates only. */
export async function listChat(before: string | null, kind: string | null) {
  const cut = before ? messageId(before) : null;
  const only = kind === 'update' ? 'update' : null;
  const rows = await sql`select m.id, m.member_id, m.kind, m.body, m.images, m.created_at, t.number as task
    from public.chat_messages m left join public.tasks t on t.number = m.task_number
    where (${cut}::int is null or m.id < ${cut}) and (${only}::text is null or m.kind = ${only})
    order by m.id desc limit ${PAGE + 1}`;
  return { messages: rows.slice(0, PAGE).reverse().map(out), more: rows.length > PAGE };
}

/** How many messages from other people are waiting, and who wrote the latest one. */
export async function chatUnread(me: Member) {
  const rows = await sql`select member_id, count(*) over ()::int as n from public.chat_messages
    where id > coalesce((select last_id from public.chat_reads where member_id = ${me.id}), 0) and member_id is distinct from ${me.id}
    order by id desc limit 1`;
  return { unread: (rows[0]?.n as number) ?? 0, by: (rows[0]?.member_id as string) ?? '' };
}

export async function markChatRead(me: Member, raw: unknown) {
  const { id } = z.object({ id: z.number().int().min(0).max(2147483647) }).parse(raw);
  // Never past the newest message, so a wrong number can't hide later ones.
  await sql`insert into public.chat_reads (member_id, last_id)
    values (${me.id}, least(${id}::int, (select coalesce(max(id), 0) from public.chat_messages)))
    on conflict (member_id) do update set last_id = greatest(public.chat_reads.last_id, excluded.last_id)`;
}

/** Saves a message, then notifies everyone else on the devices where they turned notifications on. */
export async function sendChat(me: Member, raw: unknown) {
  const v = MessageInput.parse(raw ?? {});
  if (v.img.length) {
    // Only fresh image uploads: deleting a message deletes its images, so they can't belong to anything else.
    const ok = await sql`select f.id from public.files f where f.id = any(${v.img}::uuid[]) and f.mime like 'image/%' and f.created_by = ${me.id}
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.tasks t where f.id = any(t.images))
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))`;
    if (ok.length !== v.img.length) throw new HttpError(400, 'One of the images could not be found. Add it again.');
  }
  const [r] = await sql`insert into public.chat_messages (member_id, kind, body, images) values (${me.id}, ${v.kind}, ${v.body}, ${v.img}) returning *`;
  const from = me.name || me.email.split('@')[0];
  const text = Array.from(v.body.replace(/\s+/g, ' '));
  const body = text.length > 160 ? text.slice(0, 159).join('') + '…' : text.join('') || (v.img.length > 1 ? `Sent ${v.img.length} images` : 'Sent an image');
  const others = await sql`select id from public.team_members where active and id <> ${me.id}`;
  for (const m of others) pushLater(m.id, { title: v.kind === 'update' ? `${from} posted a work update` : `${from} in Team chat`, body, url: '/#chat', tag: 'chat' });
  return out(r);
}

/** Only the person who wrote a message can delete it. Its images go with it. */
export async function deleteChat(me: Member, raw: string) {
  const [r] = await sql`delete from public.chat_messages where id = ${messageId(raw)} and member_id = ${me.id} returning images`;
  if (!r) throw new HttpError(404, 'You can only delete your own messages.');
  if (r.images?.length) await sql`delete from public.files where id = any(${r.images}::uuid[])`;
}

/** Remembers which task was made from a message. */
export async function linkChatTask(raw: string, body: unknown) {
  const { task } = z.object({ task: z.number().int().positive() }).parse(body);
  const [r] = await sql`update public.chat_messages set task_number = ${task}
    where id = ${messageId(raw)} and exists (select 1 from public.tasks where number = ${task}) returning id`;
  if (!r) throw new HttpError(404, 'Message or task not found.');
}

/** Copies a message's images for a task, so deleting the message or the task never removes the other's images. */
export async function copyChatImages(me: Member, raw: string) {
  const rows = await sql`insert into public.files (name, mime, size, data, created_by)
    select f.name, f.mime, f.size, f.data, ${me.id} from public.files f
    where f.id = any(select unnest(images) from public.chat_messages where id = ${messageId(raw)}) returning id`;
  return { img: rows.map((r) => String(r.id)) };
}
