'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { auth, twoFactor } from '../../lib/api';
import { AuthPage, ErrorBanner } from '../../components/AuthShell';

const inputStyle = {
  width: '100%',
  fontSize: 14,
  padding: '10px 12px',
  borderRadius: 8,
  boxSizing: 'border-box',
} as const;
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6 } as const;
const buttonStyle = { width: '100%', marginTop: 16 } as const;
const helpStyle = { fontSize: 13, color: '#475569', margin: '0 0 16px' } as const;

function secretFrom(totpURI: string): string {
  try {
    return new URL(totpURI).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

function Heading({ title, help }: { title: string; help: string }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 6px' }}>{title}</h1>
      <p style={{ ...helpStyle, margin: 0 }}>{help}</p>
    </div>
  );
}

function PasswordStep({ onDone }: { onDone: (r: { secret: string; qr: string; codes: string[] }) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await twoFactor.enable(password);
      const qr = await QRCode.toDataURL(result.totpURI, { margin: 1, width: 192 });
      onDone({ secret: secretFrom(result.totpURI), qr, codes: result.backupCodes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start setup. Check your password and try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={start}>
      <Heading
        title="Set up two-factor sign-in"
        help="Your organisation asks everyone who signs in with a password to add a second step. Enter your password to begin."
      />
      <label htmlFor="tf-password" style={labelStyle}>
        Your password
      </label>
      <input
        id="tf-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="input"
        style={inputStyle}
      />
      {error && <ErrorBanner message={error} />}
      <button type="submit" className="btn btn-primary" disabled={busy || !password} style={buttonStyle}>
        {busy ? 'Please wait…' : 'Continue'}
      </button>
    </form>
  );
}

function ScanStep({ secret, qr, onDone }: { secret: string; qr: string; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await twoFactor.verify(code.trim().replace(/\s/g, ''));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code is not right. Try the next one.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={confirm}>
      <Heading
        title="Scan this code"
        help="Scan this code with an authenticator app such as Google Authenticator, 1Password or Authy."
      />
      <img
        src={qr}
        alt="Code to scan with your authenticator app"
        width={192}
        height={192}
        style={{ display: 'block', margin: '0 auto 12px' }}
      />
      <p style={{ ...helpStyle, textAlign: 'center' }}>
        Cannot scan it? Type this key into the app instead:
        <br />
        <code style={{ fontSize: 14, letterSpacing: '0.05em', wordBreak: 'break-all' }}>{secret}</code>
      </p>
      <label htmlFor="tf-code" style={labelStyle}>
        Enter the 6-digit code
      </label>
      <input
        id="tf-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="input"
        style={inputStyle}
      />
      {error && <ErrorBanner message={error} />}
      <button type="submit" className="btn btn-primary" disabled={busy || code.length < 6} style={buttonStyle}>
        {busy ? 'Checking…' : 'Turn on'}
      </button>
    </form>
  );
}

function CodesStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div>
      <Heading
        title="Two-factor sign-in is on"
        help="Save these backup codes. Each one works once. You will not see them again."
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 6,
          padding: 16,
          border: '1px solid #E8E5E0',
          borderRadius: 8,
        }}
      >
        {codes.map((c) => (
          <code key={c} style={{ fontSize: 13 }}>
            {c}
          </code>
        ))}
      </div>
      <button type="button" className="btn btn-primary" style={buttonStyle} onClick={onDone}>
        I have saved these codes
      </button>
    </div>
  );
}

export default function TwoFactorSetupPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; qr: string; codes: string[] } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    auth
      .session()
      .then((s) => {
        if (!s.user) router.replace('/sign-in');
      })
      .catch(() => router.replace('/sign-in'));
  }, [router]);

  return (
    <AuthPage cardWidth={440}>
      {!setup ? (
        <PasswordStep onDone={setSetup} />
      ) : !confirmed ? (
        <ScanStep secret={setup.secret} qr={setup.qr} onDone={() => setConfirmed(true)} />
      ) : (
        <CodesStep codes={setup.codes} onDone={() => router.push('/dashboard')} />
      )}
    </AuthPage>
  );
}
