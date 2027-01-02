'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { auth } from '../lib/api';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

function redirectFor(me: { spaceChosen?: boolean; twoFactorSetupRequired?: boolean }, pathname: string): string | null {
  if (me.twoFactorSetupRequired) return '/two-factor-setup';
  if (me.spaceChosen === false && pathname !== '/choose-space') return '/choose-space';
  return null;
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const choiceChecked = useRef(false);
  const settled = useRef(false);

  useEffect(() => {
    if (settled.current) return;
    let setupPending = false;
    const proceed = async (s: { user?: unknown }): Promise<void> => {
      if (!s.user) {
        router.replace('/sign-in');
        return;
      }

      // Check if the org setup step has been completed.
      // Invited users join an existing org that's already set up, so this
      // only gates users who signed up directly and haven't named their org yet.
      try {
        const res = await fetch(`${BASE}/api/onboarding/status`, {
          credentials: 'include',
        });
        if (res.ok) {
          const data = (await res.json()) as { orgSetupComplete: boolean };
          if (!data.orgSetupComplete) {
            setupPending = true;
            if (pathname !== '/setup') {
              router.replace('/setup');
              return;
            }
          }
        }
      } catch {
        /* non-fatal — let them through if check fails */
      }

      try {
        if (!choiceChecked.current) {
          const me = await auth.me();
          const target = redirectFor(me, pathname);
          if (target) {
            router.replace(target);
            return;
          }
          choiceChecked.current = true;
        }
      } catch {
        /* non-fatal: never lock someone out because this check failed */
        choiceChecked.current = true;
      }

      settled.current = !setupPending && choiceChecked.current;
      setReady(true);
    };
    auth
      .session()
      .then(proceed, (e: unknown) => {
        // Only a refused session means signed out. A rate limit or a network failure must not sign anyone out;
        // a page that really needs the session answers 401 and sends them to sign in itself.
        if ((e as { status?: number }).status === 401) return proceed({});
        setReady(true);
      })
      .catch(() => {
        router.replace('/sign-in');
      });
  }, [router, pathname]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--color-bg)' }}>
        <span
          className="w-6 h-6 rounded-full border-2 border-t-transparent inline-block"
          style={{
            borderColor: 'var(--color-brand)',
            borderTopColor: 'transparent',
            animation: 'spin 0.7s linear infinite',
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
}
