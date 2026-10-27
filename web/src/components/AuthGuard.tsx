'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { auth } from '../lib/api';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    auth
      .session()
      .then(s => {
        if (s.user) {
          setReady(true);
        } else {
          router.replace('/sign-in');
        }
      })
      .catch(() => {
        router.replace('/sign-in');
      });
  }, [router]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span
          className="w-6 h-6 rounded-full border-2 border-blue-400 border-t-transparent inline-block"
          style={{ animation: 'spin 0.7s linear infinite' }}
        />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return <>{children}</>;
}
