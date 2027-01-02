export default function PoweredBySako() {
  return (
    <a
      href="https://getsako.app"
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 16,
        fontSize: 11.5,
        color: 'var(--color-text-muted, #6B6560)',
        textDecoration: 'none',
      }}
    >
      Powered by <img src="/brand/sako-logo.svg" alt="Sako" style={{ height: 14, width: 'auto' }} />
    </a>
  );
}
