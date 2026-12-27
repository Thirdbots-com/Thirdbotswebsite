/** Vercel opens this once a day (see vercel.json) to send the morning summary. If CRON_SECRET is set, only Vercel can. */
import { connection, NextResponse, type NextRequest } from 'next/server';
import { sendMorning } from '@/lib/clients';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  await connection(); // only ever runs for a real visit, never while the site is being built
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  try {
    console.log('Morning summary', await sendMorning());
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
