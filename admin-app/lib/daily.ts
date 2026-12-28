/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
/**
 * Daily notes: a shared drive of folders, written docs and uploaded files, kept by day.
 * Everyone on the team can read, add and edit. Only whoever added something can delete it, admins included.
 * The one exception: an admin can delete what someone who has left the team added, or it could never be cleared.
 */
import { z } from 'zod';
import { sql } from '@/lib/db';
import { canAct, HttpError, logActivity, type Member } from '@/lib/member';
import { saveFile, TZ, type Upload } from '@/lib/data';

const MAX_ATT = 20;
const id = z.string().uuid();
const Input = z.object({
  name: z.string().trim().min(1, 'Give it a name.').max(160),
  body: z.string().max(200000),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Choose a real date.'),
  parent: id.nullable(),
  att: z.array(id).max(MAX_ATT, `A note can have up to ${MAX_ATT} files.`),
}).partial();

const out = (r: Record<string, any>) => ({
  id: r.id as string,
  k: r.kind as 'folder' | 'note' | 'file',
  p: (r.parent_id as string) ?? null,
  n: r.name as string,
  body: r.body as string,
  d: r.day as string,
  file: (r.file as { id: string; name: string; size: number; mime: string } | null) ?? null,
  att: (r.att as { id: string; name: string; size: number; mime: string; by: string }[]) ?? [],
  by: (r.author_id as string) ?? '',
  at: r.created_at,
  up: r.updated_at,
});

/** Rows without the bytes of their files. Lists carry only the start of each doc's text. */
async function rows(o: { id?: string; q?: string; full?: boolean }) {
  const like = o.q ? `%${o.q.replace(/[\\%_]/g, '\\$&')}%` : null;
  return (await sql`select i.id, i.kind, i.parent_id, i.name, case when ${!!o.full} then i.body else left(i.body, 240) end as body, to_char(i.day, 'YYYY-MM-DD') as day,
        i.author_id, i.created_at, i.updated_at,
        (select json_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime) from public.files f where f.id = i.file_id) as file,
        coalesce((select json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'by', coalesce(f.created_by::text, '')) order by a.n)
          from unnest(i.attachments) with ordinality a(fid, n) join public.files f on f.id = a.fid), '[]') as att
      from public.daily_items i
      where (${o.id ?? null}::uuid is null or i.id = ${o.id ?? null})
        and (${like}::text is null or i.name ilike ${like} or i.body ilike ${like}
          or exists (select 1 from public.files f where (f.id = i.file_id or f.id = any(i.attachments)) and f.name ilike ${like}))
      order by i.day desc, i.created_at desc`).map(out);
}

export const listDaily = (q: string | null) => rows({ q: q?.trim().slice(0, 100) || undefined });

export async function getDaily(raw: string) {
  const [r] = id.safeParse(raw).success ? await rows({ id: raw, full: true }) : [];
  if (!r) throw new HttpError(404, 'That was not found. It may have been deleted.');
  return r;
}

async function checkFolder(parent: string | null | undefined) {
  if (!parent) return;
  const [f] = await sql`select 1 from public.daily_items where id = ${parent} and kind = 'folder'`;
  if (!f) throw new HttpError(400, 'That folder was not found. It may have been deleted.');
}

/** Files added to a doc must be the person's own fresh uploads, so removing one can't delete anything else. */
async function checkFiles(me: Member, ids: string[], keep: string[] = []) {
  const added = [...new Set(ids.filter((x) => !keep.includes(x)))];
  if (!added.length) return;
  const ok = await sql`select f.id from public.files f where f.id = any(${added}::uuid[]) and f.created_by = ${me.id} and f.mime not like 'audio/%'
      and not exists (select 1 from public.docs d where d.file_id = f.id)
      and not exists (select 1 from public.money_entries e where e.receipt_id = f.id)
      and not exists (select 1 from public.tasks t where f.id = any(t.images))
      and not exists (select 1 from public.ideas i where f.id = any(i.images) or f.id = any(i.attachments))
      and not exists (select 1 from public.chat_messages c where f.id = any(c.images))
      and not exists (select 1 from public.daily_items y where y.file_id = f.id or f.id = any(y.attachments))
      and not exists (select 1 from public.leads z where f.id = any(z.files))`;
  if (ok.length !== added.length) throw new HttpError(400, 'One of the files could not be found. Add it again.');
}

export async function createDaily(me: Member, raw: any) {
  const kind = z.enum(['folder', 'note']).parse(raw?.kind), v = Input.parse(raw);
  if (!v.name) throw new HttpError(400, 'Give it a name.');
  await checkFolder(v.parent);
  const att = kind === 'note' ? [...new Set(v.att ?? [])] : [];
  await checkFiles(me, att);
  const [r] = await sql`insert into public.daily_items (kind, parent_id, name, body, day, attachments, author_id, updated_by)
    values (${kind}, ${v.parent ?? null}, ${v.name}, ${kind === 'note' ? v.body ?? '' : ''}, coalesce(${v.day ?? null}::date, (now() at time zone ${TZ})::date), ${att}, ${me.id}, ${me.id}) returning id`;
  if (kind === 'folder') await logActivity(me.id, 'created', 'folder', r.id, { title: v.name });
  return getDaily(r.id);
}

const starts = (b: Buffer, hex: string) => b.subarray(0, hex.length / 2).toString('hex') === hex;
const OOXML = 'application/vnd.openxmlformats-officedocument.';
const ZIPPED: Record<string, string> = { docx: OOXML + 'wordprocessingml.document', xlsx: OOXML + 'spreadsheetml.sheet', pptx: OOXML + 'presentationml.presentation', zip: 'application/zip' };
const OLD: Record<string, string> = { doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint' };
const TEXT: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv' };

/** What a file really is, from its first bytes and its name. Null when it isn't a kind the team can keep here (web pages and programs are left out). */
export function dailyMime(name: string, b: Buffer): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (starts(b, '89504e47')) return 'image/png';
  if (starts(b, 'ffd8ff')) return 'image/jpeg';
  if (starts(b, '47494638')) return 'image/gif';
  if (starts(b, '52494646') && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (starts(b, '504b0304')) return ZIPPED[ext] ?? null;
  if (starts(b, 'd0cf11e0')) return OLD[ext] ?? null;
  return !b.subarray(0, 8000).includes(0) ? TEXT[ext] ?? null : null;
}

async function keep(me: Member, f: Upload) {
  const mime = dailyMime(f.name, f.bytes);
  if (!mime) throw new HttpError(415, `${f.name.slice(0, 80)} can't be added. Use a PDF, an image (PNG, JPEG, WebP, GIF), Word, Excel, PowerPoint, CSV, text or ZIP file.`);
  return { id: await saveFile(me, { ...f, mime }), name: f.name.slice(0, 200), size: f.bytes.length, mime };
}

/** A file to put inside a written doc. */
export const saveDailyAttachment = keep;

/** A file that sits in a folder by itself. */
export async function createDailyFile(me: Member, f: Upload, folder: string) {
  const parent = folder ? id.parse(folder) : null;
  await checkFolder(parent);
  const saved = await keep(me, f);
  const [r] = await sql`insert into public.daily_items (kind, parent_id, name, day, file_id, author_id, updated_by)
    values ('file', ${parent}, ${f.name.trim().slice(0, 160) || 'File'}, (now() at time zone ${TZ})::date, ${saved.id}, ${me.id}, ${me.id}) returning id`;
  await logActivity(me.id, 'added', 'file', r.id, { title: f.name.slice(0, 160) });
  return getDaily(r.id);
}

/** True when this person may delete everything these people added: it is all their own, or they are an admin and the others have left the team. */
async function mayDelete(me: Member, authors: (string | null)[]) {
  const others = [...new Set(authors.filter((x): x is string => !!x && x !== me.id))];
  if (!others.length && !authors.includes(null)) return true;
  return canAct(me, 'admin') && !(await sql`select 1 from public.team_members where id = any(${others}::uuid[]) and active`).length;
}

export async function updateDaily(me: Member, raw: string, body: unknown) {
  const cur = await getDaily(raw), v = Input.parse(body ?? {});
  // Folders stay where they were made, so one can never end up inside itself.
  if (cur.k === 'folder' && v.parent !== undefined && v.parent !== cur.p) throw new HttpError(400, 'Folders can’t be moved.');
  if (v.parent !== cur.p) await checkFolder(v.parent);
  const was = cur.att.map((a) => a.id), att = cur.k === 'note' && v.att ? [...new Set(v.att)] : was;
  await checkFiles(me, att, was);
  // Taking a file out deletes it, so that is for the note's writer or whoever added the file.
  const out = cur.att.filter((a) => !att.includes(a.id) && a.by !== me.id);
  if (out.length && !(await mayDelete(me, [cur.by || null]))) throw new HttpError(403, 'Only the person who wrote this note, or who added the file, can remove it.');
  await sql`update public.daily_items set name = ${v.name ?? cur.n}, body = ${cur.k === 'note' ? v.body ?? cur.body : ''}, day = ${v.day ?? cur.d}::date,
      parent_id = ${v.parent === undefined ? cur.p : v.parent}, attachments = ${att}, updated_by = ${me.id} where id = ${cur.id}`;
  const gone = was.filter((x) => !att.includes(x));
  if (gone.length) await sql`delete from public.files where id = any(${gone}::uuid[])`;
  return getDaily(cur.id);
}

/** Deletes a doc or file, or a folder with everything inside it. */
export async function deleteDaily(me: Member, raw: string) {
  const cur = await getDaily(raw);
  const all = await sql`with recursive t as (select * from public.daily_items where id = ${cur.id} union all select c.* from public.daily_items c join t on c.parent_id = t.id)
    select id, file_id, attachments, author_id from t`;
  if (!(await mayDelete(me, all.map((x) => x.author_id)))) {
    throw new HttpError(403, cur.k === 'folder' && cur.by === me.id ? 'This folder has other people’s work in it, so it can’t be deleted.' : 'Only the person who added this can delete it.');
  }
  const files = all.flatMap((x) => [x.file_id, ...((x.attachments as string[]) ?? [])]).filter(Boolean);
  await sql`delete from public.daily_items where id = ${cur.id}`;
  if (files.length) await sql`delete from public.files where id = any(${files}::uuid[])`;
  if (cur.k !== 'note' || cur.body || cur.att.length) await logActivity(me.id, 'deleted', cur.k === 'note' ? 'daily note' : cur.k, cur.id, { title: cur.n });
}
