const NAMES = [
  'Slack',
  'Telegram',
  'WhatsApp',
  'Discord',
  'Microsoft Teams',
  'Google Chat',
  'LINE',
  'Viber',
  'Mattermost',
  'Email',
  'SMS',
];

export default function Platforms() {
  return (
    <section id="platforms" className="lp-wrap lp-section">
      <h2 className="lp-h2">Your partners are already on these</h2>
      <div className="lp-names">
        {NAMES.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
    </section>
  );
}
