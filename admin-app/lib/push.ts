/**
 * Notifications on a phone or computer, delivered even when the workspace is closed (Web Push).
 * Each device is registered by its owner; the browser maker's push service does the delivery.
 */
import * as webpush from 'web-push';
import { after } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { HttpError, type Member } from '@/lib/member';

export type Alert = { title: string; body: string; url: string; tag: string };

/** Only real browser push services, so a made-up address can't point our server somewhere else. */
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];
function isPushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch {
    return false;
  }
}

const Endpoint = z.string().max(2000).refine(isPushService, 'This browser is not supported for notifications.');
const Subscription = z.object({
  endpoint: Endpoint,
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{20,30}=*$/) }),
});

async function keys() {
  let [k] = await sql`select public_key, private_key from public.push_keys where id = 1`;
  if (!k) {
    const made = webpush.generateVAPIDKeys();
    // Two first requests at once: the first one saved wins, and both read that one back.
    await sql`insert into public.push_keys (id, public_key, private_key) values (1, ${made.publicKey}, ${made.privateKey}) on conflict (id) do nothing`;
    [k] = await sql`select public_key, private_key from public.push_keys where id = 1`;
  }
  return { publicKey: k.public_key as string, privateKey: k.private_key as string };
}

/** What a browser needs to register. The private half never leaves the server. */
export async function pushKey() {
  return { key: (await keys()).publicKey };
}

const choices = (r: Record<string, unknown>) => ({ tasks: r.tasks as boolean, chat: r.chat as boolean, morning: r.morning as boolean });

/** Registers this device and returns what it is told about. If someone else used it before, it now belongs to the person signed in, and their choices are cleared. */
export async function subscribe(me: Member, raw: unknown) {
  const v = Subscription.parse(raw);
  const [r] = await sql`insert into public.push_subscriptions as s (endpoint, member_id, p256dh, auth) values (${v.endpoint}, ${me.id}, ${v.keys.p256dh}, ${v.keys.auth})
    on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth,
      tasks = s.tasks or s.member_id <> excluded.member_id, chat = s.chat or s.member_id <> excluded.member_id, morning = s.morning or s.member_id <> excluded.member_id
    returning tasks, chat, morning`;
  return choices(r);
}

/** Chooses what this device is told about. */
export async function choosePush(me: Member, raw: unknown) {
  const v = z.object({ endpoint: Endpoint, tasks: z.boolean(), chat: z.boolean(), morning: z.boolean().optional() }).parse(raw);
  const [r] = await sql`update public.push_subscriptions set tasks = ${v.tasks}, chat = ${v.chat}, morning = coalesce(${v.morning ?? null}, morning) where endpoint = ${v.endpoint} and member_id = ${me.id} returning tasks, chat, morning`;
  if (!r) throw new HttpError(404, 'Notifications are off for this device. Turn them on again.');
  return choices(r);
}

export async function unsubscribe(me: Member, raw: unknown) {
  const { endpoint } = z.object({ endpoint: Endpoint }).parse(raw);
  await sql`delete from public.push_subscriptions where endpoint = ${endpoint} and member_id = ${me.id}`;
}

/** Sends to the devices of one active team member that want this kind of alert, going by its tag. Returns how many accepted it. Devices that are gone are forgotten. */
export async function sendPush(memberId: string, alert: Alert) {
  const chat = alert.tag.startsWith('chat'), task = alert.tag.startsWith('task-'), morning = alert.tag === 'morning';
  const devices = await sql`select s.endpoint, s.p256dh, s.auth from public.push_subscriptions s
    join public.team_members m on m.id = s.member_id where s.member_id = ${memberId} and m.active
      and (s.chat or not ${chat}::boolean) and (s.tasks or not ${task}::boolean) and (s.morning or not ${morning}::boolean)`;
  if (!devices.length) return 0;
  const vapidDetails = { subject: 'https://team.thirdbots.com', ...(await keys()) };
  const sent = await Promise.all(devices.map(async (d) => {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(alert), { vapidDetails, TTL: alert.tag.startsWith('morning') ? 43200 : 7 * 86400, /* yesterday's summary is no use today */ urgency: 'high', timeout: 10000 });
      return 1;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await sql`delete from public.push_subscriptions where endpoint = ${d.endpoint}`;
      else console.error('Push failed', status ?? (e as Error).message);
      return 0;
    }
  }));
  return sent.reduce<number>((a, b) => a + b, 0);
}

/** Sends once the reply has gone out, so saving a task never waits for, or fails because of, a notification. */
export function pushLater(memberId: string, alert: Alert) {
  after(() => sendPush(memberId, alert).catch((e) => console.error('Push failed', e)));
}

export async function sendTest(me: Member) {
  const n = await sendPush(me.id, { title: 'Notifications are on', body: 'Your notifications will show up like this.', url: '/#inbox', tag: 'test' });
  if (!n) throw new HttpError(502, 'The test could not be delivered. Turn notifications off and on again.');
}
