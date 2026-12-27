import type { EmailProvider, OutgoingEmail } from './provider.js';

/** An email provider that keeps what it was given in memory, for tests. */
export class FakeEmailProvider implements EmailProvider {
  readonly name = 'fake';
  readonly sent: OutgoingEmail[] = [];
  private sentCount = 0;

  async send(message: OutgoingEmail): Promise<{ messageId: string }> {
    this.sent.push(message);
    if (this.sent.length > 200) this.sent.shift();
    return { messageId: `fake-msg-${++this.sentCount}` };
  }
}
