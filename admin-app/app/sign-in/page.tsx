'use client';

import { useState, type FormEvent } from 'react';
import { authClient } from '@/lib/auth/client';
import { checkInvite } from './actions';
import { Logo } from '../logo';

type Mode = 'in' | 'up' | 'verify';

/* eslint-disable @typescript-eslint/no-explicit-any -- auth client results differ by method */
/** authClient calls either throw or return { error }; turn both into a message. */
async function attempt<T>(fn: () => Promise<T>): Promise<{ data?: any; error?: string; code?: string }> {
  try {
    const r: any = await fn();
    if (r?.error) return { error: r.error.message || 'That did not work. Try again.', code: r.error.code };
    return { data: r?.data ?? r };
  } catch (e: any) {
    return { error: e?.message || 'That did not work. Try again.', code: e?.code };
  }
}

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const done = () => window.location.assign('/');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNote('');
    setBusy(true);
    try {
      if (mode === 'in') {
        const r = await attempt(() => authClient.signIn.email({ email: email.trim(), password }));
        if (r.error) {
          if (/verif/i.test(r.error + (r.code || ''))) {
            setMode('verify');
            setNote(`Enter the code we sent to ${email.trim()}.`);
          } else setError(r.code === 'invalid_credentials' ? 'Wrong email or password.' : r.error);
          return;
        }
        return done();
      }
      if (mode === 'up') {
        const problem = await checkInvite(email);
        if (problem) return setError(problem);
        if (password.length < 8) return setError('Use at least 8 characters for your password.');
        const r = await attempt(() => authClient.signUp.email({ name: name.trim() || email.split('@')[0], email: email.trim(), password }));
        if (r.error) return setError(r.error);
        if (r.data?.user && !r.data.user.emailVerified) {
          setMode('verify');
          setNote(`We sent a 6-digit code to ${email.trim()}. It expires in 15 minutes.`);
          return;
        }
        return done();
      }
      const r = await attempt(() => authClient.emailOtp.verifyEmail({ email: email.trim(), otp: code.trim() }));
      if (r.error) return setError(r.error);
      if (r.data?.session) return done();
      const s = await attempt(() => authClient.signIn.email({ email: email.trim(), password }));
      if (s.error) {
        setMode('in');
        setNote('Email confirmed. Sign in to continue.');
        return;
      }
      done();
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError('');
    const r = await attempt(() => authClient.sendVerificationEmail({ email: email.trim(), callbackURL: window.location.origin + '/' }));
    setNote(r.error ? '' : 'New code sent. Check your inbox.');
    if (r.error) setError(r.error);
  }

  async function google() {
    setError('');
    const r = await attempt(() => authClient.signIn.social({ provider: 'google', callbackURL: window.location.origin + '/' }));
    if (r.error) setError(r.error);
  }

  const title = mode === 'up' ? 'Create your account' : mode === 'verify' ? 'Check your email' : 'Sign in to your workspace';

  return (
    <div className="login">
      <div className="lbox">
        <Logo />
        <h1>{title}</h1>
        <p className="muted">For the Thirdbots team. Use the email you were invited with.</p>
        <form onSubmit={submit}>
          {mode !== 'verify' && (
            <>
              <button className="btn" type="button" onClick={google} disabled={busy}>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.5a3.9 3.9 0 0 1-1.7 2.5v2h2.7c1.6-1.4 2.5-3.6 2.5-6.1zM12 20c2.3 0 4.2-.8 5.5-2.1l-2.7-2a5 5 0 0 1-7.4-2.6H4.6v2.1A8.3 8.3 0 0 0 12 20zM7.4 13.3a5 5 0 0 1 0-3.2V8H4.6a8.3 8.3 0 0 0 0 7.5zM12 6.8c1.3 0 2.4.4 3.3 1.3l2.4-2.4A8.2 8.2 0 0 0 4.6 8l2.8 2.1A5 5 0 0 1 12 6.8z" strokeWidth="1.2" /></svg>
                Continue with Google
              </button>
              <div className="or">or</div>
              {mode === 'up' && (
                <label className="f">Your name<input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></label>
              )}
              <label className="f">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@thirdbots.com or personal email" autoComplete="email" required /></label>
              <label className="f">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={mode === 'up' ? 8 : undefined} required /></label>
            </>
          )}
          {mode === 'verify' && (
            <label className="f">6-digit code<input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus /></label>
          )}
          {error && <p className="lerr" role="alert">{error}</p>}
          {note && <p className="lok" role="status">{note}</p>}
          <button className="btn ink" type="submit" disabled={busy}>
            {busy ? 'One moment…' : mode === 'up' ? 'Create account' : mode === 'verify' ? 'Confirm email' : 'Sign in'}
          </button>
        </form>
        <p className="lswap">
          {mode === 'in' && <>First time here? <button type="button" onClick={() => { setMode('up'); setError(''); setNote(''); }}>Create your account</button></>}
          {mode === 'up' && <>Already have an account? <button type="button" onClick={() => { setMode('in'); setError(''); setNote(''); }}>Sign in</button></>}
          {mode === 'verify' && <>No code? <button type="button" onClick={resend}>Send a new one</button></>}
        </p>
        <p className="lnote">Only emails an admin has invited can open the workspace.</p>
      </div>
    </div>
  );
}
