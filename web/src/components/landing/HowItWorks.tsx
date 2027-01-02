const STEPS = [
  {
    n: '1',
    title: 'Write once',
    text: 'Type your message in plain words. Sako shows how it will look on each platform.',
  },
  {
    n: '2',
    title: 'Sako sends it everywhere',
    text: 'It goes out natively to every connected channel at the same moment.',
  },
  {
    n: '3',
    title: 'See who confirmed',
    text: 'Replies and confirmations come back to one place. Sako follows up with whoever has not.',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="lp-wrap lp-section">
      <h2 className="lp-h2">How it works</h2>
      <div className="lp-steps">
        {STEPS.map((s) => (
          <div key={s.n} className="lp-step">
            <h3 style={{ fontSize: 20 }}>{s.title}</h3>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
