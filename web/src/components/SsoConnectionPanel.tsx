'use client';

import { useEffect, useState } from 'react';
import { security, type SsoConfig } from '../lib/api';
import { certificateState, testResultFromAddress } from '../lib/sso-status';

const hint: React.CSSProperties = { fontSize: 12, color: 'var(--color-text-secondary)', margin: '4px 0 0' };
const box: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 6,
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
};

function CopyLine({ label, meaning, value }: { label: string; meaning: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p style={{ fontSize: 13, fontWeight: 500, margin: 0 }}>{label}</p>
      <p style={hint}>{meaning}</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
        <code style={{ fontSize: 12, wordBreak: 'break-all', flex: 1 }}>{value}</code>
        <button
          className="btn"
          style={{ fontSize: 11, padding: '3px 8px' }}
          onClick={() => {
            void navigator.clipboard.writeText(value);
            setCopied(true);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });

function ExpiryNotice({ config }: { config: SsoConfig }) {
  const expiry = certificateState(config.certificateExpiresAt);
  if (expiry === 'fine' || !config.certificateExpiresAt) return null;
  const expired = expiry === 'expired';
  return (
    <div role="alert" style={{ ...box, borderColor: 'var(--color-warning)', background: 'var(--color-warning-light)' }}>
      <p style={{ fontSize: 13, fontWeight: 600, margin: 0 }}>
        {`The certificate your provider signs with ${expired ? 'expired' : 'expires'} on ${dateOf(config.certificateExpiresAt)}.`}
      </p>
      <p style={hint}>
        {expired
          ? 'People cannot sign in with SSO until you save your provider’s new metadata.'
          : 'Ask your provider for its new metadata and save it here before then, or people cannot sign in with SSO.'}
        {config.idpMetadataUrl
          ? ' ChannelOps also reads your metadata address by itself when a sign-in fails, so a certificate your provider has already published is picked up.'
          : ''}
      </p>
    </div>
  );
}

function TestResult({ result }: { result: 'tested' | 'failed' | null }) {
  if (result === 'tested') {
    return (
      <p role="status" style={{ fontSize: 13, color: 'var(--color-success)', margin: '8px 0 0' }}>
        The test passed. Your provider and ChannelOps are connected.
      </p>
    );
  }
  if (result === 'failed') {
    return (
      <p role="alert" style={{ fontSize: 13, color: 'var(--color-error)', margin: '8px 0 0' }}>
        The test did not pass. Check the certificate and that you signed in with an address at your company email
        domain, then try again.
      </p>
    );
  }
  return null;
}

function TestConnection({ config }: { config: SsoConfig }) {
  const [result, setResult] = useState<'tested' | 'failed' | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setResult(testResultFromAddress(window.location.search));
    const url = new URL(window.location.href);
    if (url.searchParams.has('sso')) {
      url.searchParams.delete('sso');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    const restored = () => setStarting(false);
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  async function runTest() {
    setStarting(true);
    setError('');
    try {
      window.location.assign((await security.testSso()).url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the test.');
      setStarting(false);
    }
  }

  return (
    <div style={box}>
      <p style={{ fontSize: 13, fontWeight: 600, margin: 0 }}>Test the connection</p>
      <p style={hint}>
        You sign in at your provider as a test. Nobody is signed in and nothing is created. SSO only can be turned on
        once a test has passed.
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <button
          onClick={() => void runTest()}
          disabled={starting || !config.emailDomainVerified}
          className="btn btn-primary"
          style={{ fontSize: 13, padding: '7px 14px' }}
        >
          {starting ? 'Opening your provider…' : 'Test connection'}
        </button>
        {!config.emailDomainVerified && <span style={hint}>Prove you own your email domain first.</span>}
      </div>
      <TestResult result={result} />
      <p style={hint}>
        {config.testedAt
          ? `Last passed on ${dateOf(config.testedAt)}.`
          : 'Not tested yet. Saving new provider details also clears the last test and turns off SSO only.'}
      </p>
      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}

function ProviderAddresses({ serviceProvider }: { serviceProvider: { replyUrl: string; identifier: string } }) {
  return (
    <div style={box}>
      <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>Give your identity provider these two things</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <CopyLine
          label="Reply address"
          meaning="Where your provider sends people back after they sign in. Some providers call it the ACS URL or the single sign-on URL."
          value={serviceProvider.replyUrl}
        />
        <CopyLine
          label="Identifier"
          meaning="The name your provider knows ChannelOps by. Some providers call it the Entity ID or the audience."
          value={serviceProvider.identifier}
        />
      </div>
      <p style={hint}>
        People start signing in from ChannelOps, with &quot;Sign in with SSO&quot;. Starting from your provider&apos;s
        own app tile does not work. Signing out of ChannelOps ends your ChannelOps session only, not your session at
        your provider.
      </p>
    </div>
  );
}

export function SsoConnectionPanel({
  serviceProvider,
  config,
}: {
  serviceProvider: { replyUrl: string; identifier: string } | null;
  config: SsoConfig | null;
}) {
  const canTest = !!config?.hasIdpCertificate && !!config.idpSsoUrl;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {serviceProvider && <ProviderAddresses serviceProvider={serviceProvider} />}
      {config && <ExpiryNotice config={config} />}
      {config && canTest && <TestConnection config={config} />}
    </div>
  );
}
