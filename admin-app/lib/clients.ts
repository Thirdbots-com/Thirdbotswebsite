/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
/**
 * Call history on leads, and the morning summary sent to phones and computers.
 * Clients themselves are leads whose deal is done, so they are in lib/data.ts with the leads.
 */
import { z } from 'zod';
import { sql } from '@/lib/db';
import { canAct, HttpError, logActivity, type Member } from '@/lib/member';
import { getLead, TZ } from '@/lib/data';
import { sendPush } from '@/lib/push';

/* ---------------- calls ---------------- */

const callOut = (c: Record<string, any>) => ({ id: c.id as string, by: (c.member_id as string) ?? '', how: c.how as string, res: c.result as string, note: c.note as string, at: new Date(c.created_at).toISOString() });

const CallInput = z.object({
  how: z.enum(['call', 'whatsapp', 'meeting', 'email']),
  res: z.enum(['spoke', 'yes', 'none', 'no']),
  note: z.string().trim().max(2000).default(''),
  /** The day to call again. Empty means no reminder. */
  nx: z.string().refine((d) => !d || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d)), 'Choose a real date.').default(''),
});

export async function listCalls(leadId: string) {
  await getLead(leadId);
  return (await sql`select * from public.lead_calls where lead_id = ${leadId} order by created_at desc limit 500`).map(callOut);
}

/** Saves a call, sets (or clears) the day to call again, and marks a new lead Contacted once someone has answered. */
export async function addCall(me: Member, leadId: string, raw: unknown) {
  const lead = await getLead(leadId), v = CallInput.parse(raw ?? {});
  // One statement, so the call and the reminder are saved together or not at all.
  const [c] = await sql`with l as (
      update public.leads set next_call = ${v.nx || null}::date, status = case when status = 'new' and ${v.res} <> 'none' then 'contacted' else status end where id = ${leadId} returning id)
    insert into public.lead_calls (lead_id, member_id, how, result, note) select l.id, ${me.id}::uuid, ${v.how}, ${v.res}, ${v.note} from l returning *`;
  if (!c) throw new HttpError(404, 'Lead not found.');
  await logActivity(me.id, 'saved a call with', 'lead', leadId, { name: lead.c || lead.n });
  return { call: callOut(c), lead: await getLead(leadId) };
}

export async function deleteCall(me: Member, leadId: string, id: string) {
  const [c] = z.string().uuid().safeParse(id).success && z.string().uuid().safeParse(leadId).success ? await sql`select member_id from public.lead_calls where id = ${id} and lead_id = ${leadId}` : [];
  if (!c) throw new HttpError(404, 'Call not found.');
  if (c.member_id !== me.id && !canAct(me, 'editor')) throw new HttpError(403, 'Only the person who saved this call, or an editor or admin, can delete it.');
  await sql`delete from public.lead_calls where id = ${id}`;
  return getLead(leadId);
}

/* ---------------- morning summary ---------------- */

type Day = { id: string; name: string; due: number; late: number; calls: number; enquiries: number };

/** What each of these people has to do today. Leads to call are theirs, or nobody's yet. My day in public/app.js counts the same way. */
async function days(memberIds: string[] | null): Promise<Day[]> {
  const rows = await sql`with today as (select (now() at time zone ${TZ})::date as d),
      enq as (select count(*)::int as n from public.leads where source = 'website' and status = 'new')
    select m.id, coalesce(nullif(m.name, ''), split_part(m.email, '@', 1)) as name, enq.n as enquiries,
      (select count(*)::int from public.tasks t where t.assignee_id = m.id and t.status <> 'done' and t.due_date = today.d) as due,
      (select count(*)::int from public.tasks t where t.assignee_id = m.id and t.status <> 'done' and t.due_date < today.d) as late,
      (select count(*)::int from public.leads l where l.next_call <= today.d and l.status <> 'lost' and (l.owner_id is null or l.owner_id = m.id)) as calls
    from public.team_members m, today, enq
    where m.active and (case when ${memberIds === null}::boolean then exists (select 1 from public.push_subscriptions s where s.member_id = m.id and s.morning) else m.id = any(${memberIds ?? []}::uuid[]) end)`;
  return rows as unknown as Day[];
}

/** "3 tasks due, 1 overdue, 2 leads to call, 1 new enquiry", or empty when nothing needs them. */
export function dayText(d: Omit<Day, 'id' | 'name'>) {
  const n = (x: number, one: string, many: string) => (x ? `${x} ${x === 1 ? one : many}` : '');
  return [n(d.due, 'task due', 'tasks due'), n(d.late, 'overdue', 'overdue'), n(d.calls, 'lead to call', 'leads to call'), n(d.enquiries, 'new enquiry', 'new enquiries')].filter(Boolean).join(', ');
}

/** Sends someone their own summary now, to all their devices with notifications on. */
export async function sendMyDay(me: Member) {
  const [d] = await days([me.id]), body = d && dayText(d);
  if (!body) throw new HttpError(400, 'Nothing needs you today, so there is no summary to send.');
  const n = await sendPush(me.id, { title: 'Your day', body, url: '/#home', tag: 'morning-now' });
  if (!n) throw new HttpError(502, 'The summary could not be delivered. Turn notifications off and on again.');
}

/**
 * The daily send, started by Vercel (see vercel.json). It works only between 8 and 11 in the morning and once a day,
 * so an extra or unexpected visit to its address can't send anything twice.
 */
export async function sendMorning(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (hour < 8 || hour >= 11) return { sent: 0, skipped: 'outside the morning' };
  const first = await sql`insert into public.morning_sent (day) values ((now() at time zone ${TZ})::date) on conflict (day) do nothing returning day`;
  if (!first.length) return { sent: 0, skipped: 'already sent today' };
  const sent = await Promise.all((await days(null)).map(async (d) => {
    const body = dayText(d);
    if (!body) return 0;
    try { return await sendPush(d.id, { title: `Good morning, ${d.name.split(' ')[0]}`, body, url: '/#home', tag: 'morning' }) } catch (e) { console.error('Morning summary failed', e); return 0 }
  }));
  return { sent: sent.reduce<number>((a, b) => a + b, 0) };
}
