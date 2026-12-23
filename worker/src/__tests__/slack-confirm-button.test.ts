import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPostMessage } = vi.hoisted(() => ({ mockPostMessage: vi.fn() }));
vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['chat'] = { postMessage: mockPostMessage };
  }),
}));
vi.mock('../db/index.js', () => ({ decryptSecret: (s: string) => s }));

import { sendSlackMessage } from '../senders/slack.js';
import { clipKeepingConfirm, withConfirmLine } from '../lib/confirm-line.js';
import { confirmBlocks } from '../senders/slack.js';

const TOKEN = 'a'.repeat(32);
type Block = Record<string, unknown> & { text?: { text: string } };
const sent = () => mockPostMessage.mock.calls[0]![0] as Record<string, unknown> & { blocks?: Block[] };

beforeEach(() => {
  vi.clearAllMocks();
  mockPostMessage.mockResolvedValue({ ok: true, ts: '1.2' });
});

describe('Slack Confirm button', () => {
  it('has no blocks when confirmation was not asked for', async () => {
    await sendSlackMessage('t', 'C1', { title: 'T', text: 'Hello' });
    expect(sent().blocks).toBeUndefined();
  });

  it('adds a Confirm button carrying the token, and keeps the text as the fallback', async () => {
    await sendSlackMessage('t', 'C1', { title: 'T', text: 'Hello' }, undefined, { ackToken: TOKEN });
    const { blocks, text } = sent();
    expect(text).toContain('Hello');
    expect(blocks!.at(-1)).toMatchObject({
      type: 'actions',
      elements: [{ type: 'button', text: { text: 'Confirm' }, action_id: 'confirm_ack', value: TOKEN }],
    });
    expect(blocks![0]).toMatchObject({ type: 'section' });
  });

  it('splits long text into sections of at most 3,000 characters, none empty', async () => {
    const line = 'x'.repeat(99);
    const long = Array.from({ length: 100 }, () => line).join('\n');
    await sendSlackMessage('t', 'C1', { title: '', text: long }, undefined, { ackToken: TOKEN });
    const sections = sent().blocks!.filter((b) => b['type'] === 'section');
    expect(sections.length).toBeGreaterThan(2);
    for (const s of sections) {
      expect(s.text!.text.length).toBeLessThanOrEqual(3000);
      expect(s.text!.text.length).toBeGreaterThan(0);
    }
    expect(
      sections
        .map((s) => s.text!.text)
        .join('\n')
        .replace(/\n/g, ''),
    ).toBe(long.replace(/\n/g, ''));
  });
});

describe('Confirm line for platforms without a control', () => {
  beforeEach(() => vi.stubEnv('APP_URL', 'https://api.example.com'));

  it.each(['discord', 'sms', 'teams', 'google_chat', 'line'])('adds the link on %s', (platform) => {
    expect(withConfirmLine(platform, 'Hello', TOKEN)).toBe(`Hello\n\nConfirm: https://api.example.com/ack/${TOKEN}`);
  });

  it.each(['slack', 'telegram', 'email'])('leaves %s alone, it has its own control', (platform) => {
    expect(withConfirmLine(platform, 'Hello', TOKEN)).toBe('Hello');
  });

  it('adds nothing when confirmation was not asked for', () => {
    expect(withConfirmLine('discord', 'Hello', null)).toBe('Hello');
  });
});

describe('Confirm line details', () => {
  beforeEach(() => vi.stubEnv('APP_URL', 'https://api.example.com'));

  it('puts the link on the same line for WhatsApp, whose template parameters cannot hold a line break', () => {
    const out = withConfirmLine('whatsapp', 'Hello', TOKEN);
    expect(out).toBe(`Hello Confirm: https://api.example.com/ack/${TOKEN}`);
    expect(out).not.toContain('\n');
  });

  it('never cuts the link when a long message is cut to fit', () => {
    const body = withConfirmLine('sms', 'x'.repeat(1700), TOKEN) + '\n\nAttachments:\nhttps://files.example.com/a';
    const clipped = clipKeepingConfirm(body, 1600);
    expect(clipped.length).toBeLessThanOrEqual(1600);
    expect(clipped).toContain(`Confirm: https://api.example.com/ack/${TOKEN}`);
  });

  it('leaves a message that fits as it is, and cuts one with no link plainly', () => {
    expect(clipKeepingConfirm('short', 1600)).toBe('short');
    expect(clipKeepingConfirm('y'.repeat(2000), 1600)).toHaveLength(1600);
  });
});

describe('Slack blocks after a correction', () => {
  it('keeps the button on a corrected message nobody has confirmed', () => {
    expect(confirmBlocks('Corrected', TOKEN).at(-1)).toMatchObject({ type: 'actions' });
  });

  it('shows "Confirmed" instead of a button once the recipient has confirmed', () => {
    const blocks = confirmBlocks('Corrected', null);
    expect(blocks.at(-1)).toMatchObject({ type: 'context' });
    expect(blocks.some((b) => b['type'] === 'actions')).toBe(false);
  });
});
