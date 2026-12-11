'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { creditLabel, type PublicPricing } from '../../../../lib/billing-format';
import { fetchPricing } from '../../../../lib/billing-api';
import { creditsApi, type CreditBalance, type CreditRequestRow, type TeamCredits } from '../../../../lib/credits-api';
import { CREDIT_TYPE_ORDER, card } from './parts';
import { RequestCredits } from './RequestCredits';
import { PendingRequests } from './PendingRequests';
import { BuyPack } from './BuyPack';
import { TeamTable } from './TeamTable';

const total = (b: CreditBalance | undefined): number => (b ? b.allowance + b.topup : 0);

function Balances({ title, balances }: { title: string; balances: CreditBalance[] }) {
  return (
    <div style={card}>
      <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>{title}</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
        {CREDIT_TYPE_ORDER.map((type) => (
          <div key={type}>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{total(balances.find((b) => b.type === type))}</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{creditLabel(type)} left</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PaymentNotice({ status }: { status: string | null }) {
  if (!status) return null;
  const done = status === 'successful' || status === 'completed';
  const failed = status === 'cancelled' || status === 'canceled' || status === 'failed';
  return (
    <div role="status" style={{ ...card, borderColor: failed ? 'var(--color-error)' : 'var(--color-border)' }}>
      {failed
        ? 'The payment was not completed, so nothing was charged. You can try again below.'
        : done
          ? 'Thanks. Your credits will show here in a moment, once the payment is confirmed.'
          : 'We are confirming your payment. Your credits will show here once it goes through.'}
    </div>
  );
}

function CreditsPage() {
  const status = useSearchParams().get('status');
  const [mine, setMine] = useState<CreditBalance[]>([]);
  const [team, setTeam] = useState<TeamCredits | null>(null);
  const [requests, setRequests] = useState<CreditRequestRow[]>([]);
  const [pricing, setPricing] = useState<PublicPricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = await creditsApi.mine();
      setMine(me.wallets);
      setIsAdmin(me.reserve !== undefined);
      if (me.reserve) {
        const [t, r] = await Promise.all([creditsApi.team(), creditsApi.requests()]);
        setTeam(t);
        setRequests(r.requests);
        fetchPricing()
          .then(setPricing)
          .catch(() => setPricing(null));
      } else {
        setRequests((await creditsApi.requests()).requests);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credits could not be loaded.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirming = status === 'successful' || status === 'completed' || status === 'pending';
  useEffect(() => {
    if (!confirming) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > 60_000) clearInterval(timer);
      else void load();
    }, 4000);
    return () => clearInterval(timer);
  }, [confirming, load]);

  return (
    <div style={{ maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>Credits</h1>
      <p style={{ margin: '0 0 20px', color: 'var(--color-text-secondary)' }}>
        Emails, texts, WhatsApp, Line and Viber messages, and AI help use credits. Every seat comes with some each
        month.
      </p>
      <PaymentNotice status={status} />
      {error && (
        <div role="alert" style={{ ...card, borderColor: 'var(--color-error)' }}>
          {error}
        </div>
      )}
      {!loaded && <p>Loading…</p>}
      {loaded && <Balances title="Your credits" balances={mine} />}
      {loaded && (
        <RequestCredits
          requests={requests.filter((r) => r.status === 'pending')}
          canRequest={!isAdmin}
          onChanged={load}
        />
      )}
      {team && (
        <>
          <Balances title="Shared by the team" balances={team.reserve} />
          <PendingRequests requests={requests.filter((r) => r.status === 'pending')} onChanged={load} />
          {pricing && <BuyPack pricing={pricing} team={team} />}
          <TeamTable team={team} onChanged={load} />
        </>
      )}
    </div>
  );
}

export default function CreditsPageWrapper() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <CreditsPage />
    </Suspense>
  );
}
