'use client';

import { authClient } from '@/lib/auth/client';

export function SignOutButton() {
  return (
    <button
      className="btn"
      type="button"
      onClick={async () => {
        try {
          await authClient.signOut();
        } finally {
          window.location.assign('/sign-in');
        }
      }}
    >
      Sign out
    </button>
  );
}
