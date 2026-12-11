'use client';

import { useEffect, useState } from 'react';
import { creditPhrase, money, type PublicPricing } from '../../../../lib/billing-format';
import { creditsApi, type TeamCredits } from '../../../../lib/credits-api';
import { button, card, fieldStyle, message } from './parts';

const SHARED = 'shared';

export function BuyPack({ pricing, team }: { pricing: PublicPricing; team: TeamCredits }) {
  const [who, setWho] = useState(SHARED);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(null);
    };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  async function buy(packId: string) {
    setBusy(packId);
    setError(null);
    try {
      const { url } = await creditsApi.buy(packId, who === SHARED ? null : who);
      window.location.href = url;
    } catch (err) {
      setError(message(err, 'The payment page could not be opened.'));
      setBusy(null);
    }
  }

  return (
    <div style={card}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>Buy more credits</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
        Credits you buy do not run out at the end of the month.
      </p>
      <label style={{ fontSize: 14 }}>
        Who gets them?{' '}
        <select value={who} onChange={(e) => setWho(e.target.value)} style={fieldStyle}>
          <option value={SHARED}>Shared by the whole team</option>
          {team.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 12,
          marginTop: 14,
        }}
      >
        {pricing.packs.map((p) => (
          <div key={p.id} style={{ border: '1px solid var(--color-border)', borderRadius: 10, padding: 14 }}>
            <div style={{ fontWeight: 600 }}>{p.name}</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '2px 0 10px' }}>
              {p.credits.toLocaleString('en-US')} {creditPhrase(p.creditType)}
            </div>
            <button type="button" style={button} disabled={busy !== null} onClick={() => void buy(p.id)}>
              {busy === p.id ? 'Opening…' : `Buy for ${money(p.priceCents)}`}
            </button>
          </div>
        ))}
      </div>
      {pricing.packs.length === 0 && <p style={{ fontSize: 14 }}>No credit packs are on sale right now.</p>}
      {error && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 14, margin: '10px 0 0' }}>
          {error}
        </p>
      )}
    </div>
  );
}
