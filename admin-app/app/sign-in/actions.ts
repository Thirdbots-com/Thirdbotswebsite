'use server';

import { sql } from '@/lib/db';

/** Before creating an account, check an admin has invited this email (work or personal). */
export async function checkInvite(email: string): Promise<string | null> {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Enter a valid email address.';
  const owners = (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase());
  if (owners.includes(e)) return null;
  const [row] = await sql`select active from public.team_members where email = ${e}`;
  if (!row || !row.active) return 'This email has not been invited yet. Ask an admin to add you in Settings, Team access.';
  return null;
}
