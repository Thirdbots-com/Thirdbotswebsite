/**
 * Is a website enquiry's email genuine? Two layers:
 *   checkEmail    looks at the address itself: can its domain receive mail, is it a throwaway service, is it a typing mistake
 *   startConfirm / confirmLead   email a 6-digit code, which only the owner of the address can type back
 * An enquiry is saved before the code is sent, so nobody is lost if they skip it or the email fails.
 */
import { createHash, randomInt } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { HttpError } from '@/lib/member';
import { THROWAWAY } from '@/lib/throwaway-domains';

export type EmailCheck = 'ok' | 'throwaway' | 'unknown' | 'dead';

const POPULAR = ['gmail.com', 'yahoo.com', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'icloud.com', 'rediffmail.com'];

/** How many letters must be added, removed, changed or swapped to turn a into b. */
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

const isThrowaway = (domain: string) => domain.split('.').some((_, i, p) => THROWAWAY.has(p.slice(i).join('.')));

/** "dead" is only returned when the domain certainly can't receive email. If the lookup itself fails, the answer is "unknown". */
export async function checkEmail(email: string): Promise<{ check: EmailCheck; hint: string }> {
  const [name, domain] = email.toLowerCase().split('@');
  const near = POPULAR.find((p) => p !== domain && distance(domain, p) <= (p.length > 9 ? 2 : 1));
  const dead = { check: 'dead' as const, hint: near ? `${name}@${near}` : '' };
  // Some throwaway services sit on misspelled names like gmial.com, so a likely typing mistake is pointed out first.
  if (isThrowaway(domain)) return near ? dead : { check: 'throwaway', hint: '' };
  const dns = new Resolver({ timeout: 2500, tries: 2 });
  const code = (e: unknown) => (e as { code?: string }).code;
  try {
    const mx = await dns.resolveMx(domain);
    return mx.some((m) => m.exchange && m.exchange !== '.') ? { check: 'ok', hint: '' } : dead;
  } catch (e) {
    if (code(e) === 'ENOTFOUND') return dead;
    if (code(e) !== 'ENODATA') return { check: 'unknown', hint: '' };
  }
  // No mail server listed. A few old setups receive mail on the website's own address, so those only count as unknown.
  if (near) return dead;
  try {
    await dns.resolve4(domain);
    return { check: 'unknown', hint: '' };
  } catch (e) {
    return ['ENOTFOUND', 'ENODATA'].includes(code(e) ?? '') ? dead : { check: 'unknown', hint: '' };
  }
}

/* ---------------- the 6-digit code ---------------- */

const MINUTES = 15, TRIES = 5, SENDS = 3, PER_DAY = 100;
const hash = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');

/** Emails the code. The message never repeats what the visitor typed, so the form can't be used to send someone else's words. */
async function mailCode(to: string, code: string) {
  const port = Number(process.env.SMTP_PORT || 465), user = process.env.SMTP_USER || 'support@thirdbots.com';
  const t = nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.hostinger.com', port, secure: port === 465, auth: { user, pass: process.env.SMTP_PASSWORD }, connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 8000 });
  await t.sendMail({
    from: { name: 'Thirdbots', address: user }, to, subject: `${code} is your Thirdbots code`,
    text: `Your code is ${code}\n\nType it on thirdbots.com to confirm your email address. It works for ${MINUTES} minutes.\n\nIf you didn't write to Thirdbots, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#141413"><p>Type this code on thirdbots.com to confirm your email address:</p><p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:20px 0">${code}</p><p>It works for ${MINUTES} minutes.</p><p style="color:#6b6a65">If you didn't write to Thirdbots, you can ignore this email.</p></div>`,
  });
}

/** Sends a code for a lead. False means none was sent: email isn't set up, a limit was reached, or sending failed. */
export async function startConfirm(id: string, email: string) {
  if (!process.env.SMTP_PASSWORD) return false;
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  // One statement, so the limits hold: 3 codes for a lead, 3 a day for an address, 100 a day in all, a minute apart.
  const [r] = await sql`insert into public.lead_codes as c (lead_id, email, code_hash)
    select ${id}::uuid, ${email}, ${hash(id, code)}
    where (select coalesce(sum(sends), 0) from public.lead_codes where email = ${email} and sent_at > now() - interval '1 day') < ${SENDS}
      and (select coalesce(sum(sends), 0) from public.lead_codes where sent_at > now() - interval '1 day') < ${PER_DAY}
    on conflict (lead_id) do update set code_hash = excluded.code_hash, sends = c.sends + 1, tries = 0, sent_at = now()
      where c.sends < ${SENDS} and c.sent_at < now() - interval '1 minute'
    returning lead_id`;
  if (!r) return false;
  try {
    await mailCode(email, code);
    return true;
  } catch (e) {
    console.error('Confirmation email failed', e);
    return false;
  }
}

const Id = z.object({ id: z.string().uuid() });

export async function resendCode(raw: unknown) {
  const { id } = Id.parse(raw);
  const [l] = await sql`select c.email from public.lead_codes c join public.leads l on l.id = c.lead_id where c.lead_id = ${id} and l.email = c.email and l.email_confirmed_at is null`;
  if (!l || !(await startConfirm(id, l.email))) throw new HttpError(429, 'We can’t send another code right now. Wait a minute, or skip this step: we already have your message.');
}

export async function confirmLead(raw: unknown) {
  const { id, code } = Id.extend({ code: z.string().trim().regex(/^\d{6}$/) }).parse(raw);
  // Counts the try before looking at the code, so guesses can't be sent side by side.
  const [r] = await sql`update public.lead_codes set tries = tries + 1
    where lead_id = ${id} and tries < ${TRIES} and sent_at > now() - make_interval(mins => ${MINUTES}) returning code_hash, email`;
  if (!r) throw new HttpError(410, 'That code has expired. Press Send again for a new one.');
  if (r.code_hash !== hash(id, code)) throw new HttpError(400, 'That code isn’t right. Check the email and try again.');
  await sql`with done as (update public.leads set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${id} and email = ${r.email})
    update public.lead_codes set tries = ${TRIES} where lead_id = ${id}`;
}
