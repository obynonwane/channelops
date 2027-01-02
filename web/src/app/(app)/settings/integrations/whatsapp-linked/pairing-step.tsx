'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { whatsappLinked, type LinkedPairing } from '@/lib/whatsapp-linked-api';
import { useRefreshWhile } from '@/lib/use-refresh-while';

type Props = {
  connectionId: string;
  method: 'qr' | 'code';
  onLinked: () => void;
  onRestart: () => void;
};

const QR_STEPS = [
  'Open WhatsApp on the phone you are linking.',
  'Tap Linked devices, then Link a device.',
  'Point the phone at this code.',
];
const CODE_STEPS = [
  'Open WhatsApp on the phone you are linking.',
  'Tap Linked devices, then Link a device.',
  'Choose “Link with phone number instead” and type this code.',
];

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="space-y-2 text-sm mb-5" style={{ color: 'var(--color-text-secondary)' }}>
      {items.map((s, i) => (
        <li key={s} className="flex gap-3">
          <span
            className="w-5 h-5 shrink-0 rounded-full text-xs font-semibold flex items-center justify-center"
            style={{ background: 'var(--color-brand-light)', color: 'var(--color-brand)' }}
          >
            {i + 1}
          </span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <div
      className="flex items-center justify-center rounded-xl h-56 w-56 text-sm"
      style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text-muted)' }}
    >
      {text}
    </div>
  );
}

function useQrImage(qr: string | undefined): string {
  const [image, setImage] = useState('');
  useEffect(() => {
    if (!qr) {
      setImage('');
      return;
    }
    QRCode.toDataURL(qr, { margin: 1, width: 224 })
      .then(setImage)
      .catch(() => setImage(''));
  }, [qr]);
  return image;
}

function Display({
  method,
  image,
  code,
  failed,
}: {
  method: 'qr' | 'code';
  image: string;
  code: string | undefined;
  failed: boolean;
}) {
  if (method === 'qr' && image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt="Code to scan with WhatsApp"
        width={224}
        height={224}
        className="rounded-xl"
        style={{ border: '1px solid var(--color-border)' }}
      />
    );
  }
  if (method === 'code' && code) {
    return (
      <p
        className="text-3xl font-semibold tracking-[0.3em] rounded-xl px-6 py-5"
        style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
        aria-label="Your linking code"
      >
        {code}
      </p>
    );
  }
  return <Waiting text={failed ? 'Could not reach the server. Trying again…' : 'Getting your code ready…'} />;
}

export function PairingStep({ connectionId, method, onLinked, onRestart }: Props) {
  const [view, setView] = useState<LinkedPairing | null>(null);
  const [failed, setFailed] = useState(false);

  async function poll(): Promise<void> {
    try {
      const next = await whatsappLinked.pairing(connectionId);
      setView(next);
      setFailed(false);
      if (next.status === 'active') onLinked();
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => {
    poll().catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useRefreshWhile(view?.status !== 'active', poll, 2000);
  const image = useQrImage(view?.qr);
  const stuck = view !== null && view.status !== 'linking' && view.status !== 'active';

  return (
    <>
      <h2 className="text-lg font-bold mb-1">{method === 'qr' ? 'Scan the code' : 'Type the code'}</h2>
      <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
        This takes about a minute. Keep this window open.
      </p>
      <Steps items={method === 'qr' ? QR_STEPS : CODE_STEPS} />
      <div className="mb-5 flex justify-center">
        <Display method={method} image={image} code={view?.code} failed={failed} />
      </div>
      {stuck && (
        <p role="alert" className="text-sm mb-3" style={{ color: 'var(--color-error)' }}>
          {view?.statusText}. Start again to get a new code.
        </p>
      )}
      <button
        type="button"
        onClick={onRestart}
        className="w-full py-2 rounded-lg text-sm border border-slate-300 hover:bg-slate-100 transition-colors"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        Start again
      </button>
    </>
  );
}
