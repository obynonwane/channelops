'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? '';

type Person = { name: string; email: string; role: string };
type Texts = { noToken: string; invalid: string; failed: string };

/** Loads the person behind an emailed link, then sets their password. `path` is `setup` or `reset`. */
export function useTokenForm(path: 'setup' | 'reset', texts: Texts) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';
  const [info, setInfo] = useState<Person | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) {
      setLoadError(texts.noToken);
      return;
    }
    void fetch(`${API_URL}/admin/auth/${path}?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = (await r.json()) as Partial<Person> & { error?: string };
        if (!r.ok) return setLoadError(d.error ?? texts.invalid);
        setInfo({ name: d.name ?? '', email: d.email ?? '', role: d.role ?? '' });
        setTimeout(() => passwordRef.current?.focus(), 50);
      })
      .catch(() => setLoadError('Could not reach the server. Try again.'));
  }, [token, path, texts.noToken, texts.invalid]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 12) return setError('Password must be at least 12 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/admin/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) return setError(data.error ?? texts.failed);
      setDone(true);
      setTimeout(() => router.push('/login'), 2500);
    } catch {
      setError('Network error — check your connection.');
    } finally {
      setSubmitting(false);
    }
  }

  return {
    info,
    loadError,
    done,
    error,
    submitting,
    passwordRef,
    handleSubmit,
    password,
    setPassword,
    confirm,
    setConfirm,
  };
}
