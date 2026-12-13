import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth/server';

/**
 * Finishes "Continue with Google". Neon Auth sends the browser back with a
 * one-time `neon_auth_session_verifier` in the URL; this swaps it for the
 * workspace's sign-in cookie. Without it, Google sign-in never completes.
 *
 * It runs only on that return (see `config.matcher`). Access to the workspace
 * is still decided in lib/member.ts, and the public website API is untouched.
 */
const finishOAuth = auth.middleware({ loginUrl: '/sign-in', publicRoutes: ['/', '/sign-in'] });

export function proxy(request: NextRequest) {
  return finishOAuth(request);
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|api/|favicon.ico).*)',
      has: [{ type: 'query', key: 'neon_auth_session_verifier' }],
    },
  ],
};
