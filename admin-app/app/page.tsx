import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import Script from 'next/script';
import { getAccess } from '@/lib/member';
import { APP_HTML, SPRITE } from '@/lib/shell';
import { assistantName } from '@/lib/assistant';
import { Logo } from './logo';
import { SignOutButton } from './sign-out';

/** Checks the session and team membership at request time, then loads the workspace. */
async function Gate() {
  await connection(); // always per request: reads the session cookie
  const access = await getAccess();
  if (access.state === 'signed-out') redirect('/sign-in');
  if (access.state === 'no-access') {
    return (
      <div className="login">
        <div className="lbox">
          <Logo />
          <h1>You&apos;re not on the team yet</h1>
          <p className="muted">
            {access.email} is signed in, but it isn&apos;t on the Thirdbots team list, or the email isn&apos;t confirmed yet. Ask an admin to invite you
            in Settings, Team access.
          </p>
          <div style={{ marginTop: 24 }}>
            <SignOutButton />
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: SPRITE + APP_HTML.replaceAll('Claude', assistantName()) }} />
      <Script src="/app.js" strategy="afterInteractive" />
    </>
  );
}

export default function Workspace() {
  return (
    <Suspense fallback={<div className="login"><p className="muted">Opening your workspace…</p></div>}>
      <Gate />
    </Suspense>
  );
}
