import PlatformMark, { PLATFORM_ORDER } from './PlatformMark';

const MORE = ['Google Chat', 'Viber', 'Rocket.Chat', 'SMS'];

export default function Platforms() {
  return (
    <section id="platforms" className="lp-wrap lp-section">
      <h2 className="lp-h2">Your partners are already on these</h2>
      <div className="lp-names">
        {PLATFORM_ORDER.map((n) => (
          <span key={n} className="lp-name">
            <PlatformMark name={n} size={32} />
            {n}
          </span>
        ))}
        {MORE.map((n) => (
          <span key={n} className="lp-name lp-name-more">
            {n}
          </span>
        ))}
      </div>
    </section>
  );
}
