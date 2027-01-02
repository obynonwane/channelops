const FAQS = [
  {
    q: 'Do my partners need to install anything?',
    a: "No. Partners receive messages in the platforms they already use. They don't sign up for Sako or install an app.",
  },
  {
    q: 'Which platforms are supported?',
    a: 'Slack, Telegram, WhatsApp, Discord, Microsoft Teams, Google Chat, LINE, Viber, Mattermost, email and SMS.',
  },
  {
    q: 'Can recipients reply, and will I see those replies?',
    a: 'Yes. Replies from every platform appear in one view inside Sako. Where the platform allows it, your answer goes back into the same conversation.',
  },
  {
    q: 'How are confirmations tracked?',
    a: 'You set a deadline. Sako shows who has confirmed and reminds whoever has not, until everyone has or the deadline passes.',
  },
  {
    q: 'Is there a free trial?',
    a: 'Yes. Every account starts with 14 days free. No payment details are needed to start.',
  },
];

export default function Faq() {
  return (
    <section id="faq" className="lp-wrap lp-section lp-faq">
      <h2 className="lp-h2" style={{ marginBottom: 24 }}>
        Questions
      </h2>
      {FAQS.map((f) => (
        <details key={f.q}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
    </section>
  );
}
