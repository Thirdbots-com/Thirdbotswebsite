import { auth } from '@/lib/auth/server';
import { sql } from '@/lib/db';

export const TEAM_DOMAIN = '@thirdbots.com';
export type Role = 'admin' | 'editor' | 'member';
export type Member = {
  id: string;
  email: string;
  name: string | null;
  title: string | null;
  role: Role;
  active: boolean;
  user_id: string | null;
};

const RANK: Record<Role, number> = { member: 0, editor: 1, admin: 2 };
export const canAct = (m: Member, min: Role) => RANK[m.role] >= RANK[min];

export type Access =
  | { state: 'signed-out' }
  | { state: 'no-access'; email: string }
  | { state: 'ok'; member: Member };

const adminEmails = () =>
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.endsWith(TEAM_DOMAIN));

/**
 * Who is calling, and are they on the team?
 * A Neon Auth account alone is not enough: the email must be in team_members and active.
 */
export async function getAccess(): Promise<Access> {
  let email: string | undefined;
  let userId: string | undefined;
  let name: string | undefined;

  // Local testing only: pretend to be this team member. Ignored in production builds.
  if (process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_EMAIL) {
    email = process.env.DEV_AUTH_EMAIL.toLowerCase();
  } else {
    const { data } = await auth.getSession();
    const user = data?.user;
    if (!user?.email) return { state: 'signed-out' };
    if (!user.emailVerified) return { state: 'no-access', email: user.email };
    email = user.email.toLowerCase();
    userId = user.id;
    name = user.name || undefined;
  }

  let [row] = await sql`select id, email, name, title, role, active, user_id from public.team_members where email = ${email}`;

  // First sign-in of an owner listed in ADMIN_EMAILS creates their Admin seat.
  if (!row && adminEmails().includes(email)) {
    [row] = await sql`insert into public.team_members (email, name, role, joined_at)
      values (${email}, ${name ?? null}, 'admin', now())
      on conflict (email) do update set active = true
      returning id, email, name, title, role, active, user_id`;
  }
  if (!row || !row.active) return { state: 'no-access', email };

  if (userId && row.user_id !== userId) {
    [row] = await sql`update public.team_members
      set user_id = ${userId}, joined_at = coalesce(joined_at, now()), name = coalesce(name, ${name ?? null})
      where id = ${row.id}
      returning id, email, name, title, role, active, user_id`;
  }
  return { state: 'ok', member: row as Member };
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireMember(min: Role = 'member'): Promise<Member> {
  const a = await getAccess();
  if (a.state === 'signed-out') throw new HttpError(401, 'Please sign in.');
  if (a.state === 'no-access') throw new HttpError(403, 'Your account is not on the Thirdbots team.');
  if (!canAct(a.member, min)) throw new HttpError(403, `This needs the ${min} role.`);
  return a.member;
}

export async function logActivity(
  actorId: string | null,
  action: string,
  entity: string,
  entityId: string | number | null,
  detail: Record<string, unknown> | null = null,
  byClaude = false,
) {
  await sql`insert into public.activity_log (actor_id, by_claude, action, entity, entity_id, detail)
    values (${actorId}, ${byClaude}, ${action}, ${entity}, ${entityId === null ? null : String(entityId)}, ${detail ? JSON.stringify(detail) : null})`;
}
