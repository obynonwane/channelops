/**
 * The sender of an email announcement as the processor chooses it: the announcement's domain, else the Space's, else the
 * organisation's primary; the Space's name and address, else the domain's, else the email connection's. The lookup's
 * organisation filter is part of the query and is not visible with a stubbed database; the rows it returns are.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  set: vi.fn(),
  sendEmail: vi.fn(),
  charge: vi.fn(),
  refund: vi.fn(),
  release: vi.fn(),
  failed: vi.fn(),
  hold: vi.fn(),
  dispatch: vi.fn(),
  telegram: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: h.telegram }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: h.hold }));
vi.mock('../lib/credit-holds.js', () => ({ releaseHolds: h.release }));
vi.mock('../lib/channel-disconnect.js', () => ({ recordFailedSend: h.failed }));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../queues/index.js', () => ({ channelDispatchQueue: { add: h.dispatch } }));
vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: h.refund, spendCredits: vi.fn() }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: h.charge,
}));
vi.mock('../db/index.js', () => {
  const tables = [
    'announcements',
    'channels',
    'channelSpaceAssignments',
    'variants',
    'deliveryLog',
    'platformConnections',
    'orgs',
    'users',
    'whatsappSessions',
    'frequencyLog',
    'partners',
    'announcementAcks',
    'spaces',
    'orgEmailDomains',
  ];
  return {
    createDb: vi.fn(() => ({
      query: {
        ...Object.fromEntries(tables.map((t) => [t, { findFirst: h.findFirst, findMany: h.findMany }])),
        blockList: { findFirst: vi.fn().mockResolvedValue(undefined) },
      },
      update: vi.fn(() => ({ set: h.set })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0, channelId: 'ch-1' }]) })),
      })),
    })),
    getSystemSetting: vi.fn().mockResolvedValue('9'),
    ...Object.fromEntries(tables.map((t) => [t, {}])),
    blockList: {},
  };
});

import { processAnnouncement } from '../processors/announcement.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  createdBy: 'creator',
  payerUserId: 'payer-1',
  localTimeSend: false,
  sendAt: null as Date | null,
  trackLinks: false,
  requestAck: false,
  emailDomainId: null as string | null,
  emailSubject: null,
};
const channel = {
  id: 'ch-1',
  platform: 'email',
  env: 'live',
  externalId: 'partner@partner.example',
  platformConnectionId: 'pc-1',
  partnerId: null,
};
const connection = {
  id: 'pc-1',
  meta: { token: 'stored-token', fromEmail: 'conn@connection.example', fromName: 'Connection Name' },
};
const domain = (over: Record<string, unknown>) => ({
  id: 'dom-a',
  orgId: 'org-1',
  domain: 'a.example',
  status: 'verified',
  isPrimary: false,
  fromAddress: 'news',
  fromName: 'A News',
  ...over,
});

/** What POST /api/connectors/email/connect stores: there is no token. */
const connectedConnection = {
  id: 'pc-1',
  meta: {
    domain: 'connection.example',
    fromEmail: 'conn@connection.example',
    fromName: 'Connection Name',
    dnsVerified: true,
  },
};

type Setup = {
  withoutToken?: boolean;
  announcementDomainId?: string;
  space?: Record<string, unknown>;
  primary?: Record<string, unknown> | null;
  candidates?: Array<Record<string, unknown>>;
};

function arrange({ announcementDomainId, space, primary = null, candidates = [], withoutToken = false }: Setup) {
  const rows = [
    { ...announcement, emailDomainId: announcementDomainId ?? null },
    { name: 'T', emergencyStopActive: false },
    { emailDomainId: null, emailFromAddress: '', emailFromName: '', ...space },
    primary,
    { id: 'v1', announcementId: 'ann-1', platform: 'email', payload: { title: 'Hi', text: 'There' } },
    withoutToken ? connectedConnection : connection,
  ];
  let i = 0;
  h.findFirst.mockImplementation(async () => rows[i++] ?? null);
  let call = 0;
  h.findMany.mockImplementation(async () => {
    const n = call++;
    if (n === 0) return [{ channelId: 'ch-1' }];
    if (n === 1) return [channel];
    return candidates;
  });
}

const run = () => processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
const sentFrom = () => ({ address: h.sendEmail.mock.calls[0]?.[0], name: h.sendEmail.mock.calls[0]?.[1] });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.failed.mockResolvedValue(false);
  h.sendEmail.mockResolvedValue({ messageId: 'm1' });
});

describe('an email connection made by the app', () => {
  it('sends to each channel although the connection stores no token', async () => {
    arrange({ withoutToken: true });
    await run();
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(sentFrom()).toEqual({ address: 'conn@connection.example', name: 'Connection Name' });
    expect(h.sendEmail.mock.calls[0]?.[2]).toBe('partner@partner.example');
  });
});

describe('an email that left out an attachment', () => {
  it('is recorded as sent with the note the sender gave', async () => {
    arrange({});
    h.sendEmail.mockResolvedValue({ messageId: 'm1', note: 'Sent, but 1 of 1 attachment did not arrive: a.pdf.' });
    await run();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'sent', error: 'Sent, but 1 of 1 attachment did not arrive: a.pdf.' }),
    );
  });
});

describe('the sender of an email announcement', () => {
  it('uses the announcement’s own verified domain, with that domain’s address and name', async () => {
    arrange({ announcementDomainId: 'dom-a', candidates: [domain({})] });
    await run();
    expect(sentFrom()).toEqual({ address: 'news@a.example', name: 'A News' });
    expect(h.sendEmail.mock.calls[0]?.[2]).toBe('partner@partner.example');
  });

  it('lets the Space’s name and address win over the domain’s', async () => {
    arrange({
      announcementDomainId: 'dom-a',
      space: { emailFromAddress: 'team', emailFromName: 'Team Name' },
      candidates: [domain({})],
    });
    await run();
    expect(sentFrom()).toEqual({ address: 'team@a.example', name: 'Team Name' });
  });

  it('uses the Space’s domain when the announcement names none', async () => {
    arrange({ space: { emailDomainId: 'dom-s' }, candidates: [domain({ id: 'dom-s', domain: 's.example' })] });
    await run();
    expect(sentFrom().address).toBe('news@s.example');
  });

  it('uses the organisation’s primary domain when neither names one, and asks for no domain by id', async () => {
    arrange({ primary: domain({ id: 'dom-p', domain: 'p.example', isPrimary: true, fromName: 'Primary' }) });
    await run();
    expect(sentFrom()).toEqual({ address: 'news@p.example', name: 'Primary' });
    expect(h.findMany).toHaveBeenCalledTimes(2);
  });

  it('falls back to the email connection when the chosen domain is not verified', async () => {
    arrange({ announcementDomainId: 'dom-a', candidates: [domain({ status: 'pending' })] });
    await run();
    expect(sentFrom()).toEqual({ address: 'conn@connection.example', name: 'Connection Name' });
  });

  it('falls back to the email connection when the lookup returns no such domain', async () => {
    arrange({ announcementDomainId: 'dom-other', candidates: [] });
    await run();
    expect(sentFrom()).toEqual({ address: 'conn@connection.example', name: 'Connection Name' });
  });

  it('prefers the announcement’s domain over the Space’s when both are returned', async () => {
    arrange({
      announcementDomainId: 'dom-a',
      space: { emailDomainId: 'dom-s' },
      candidates: [domain({ id: 'dom-s', domain: 's.example' }), domain({})],
    });
    await run();
    expect(sentFrom().address).toBe('news@a.example');
  });

  it('uses the connection’s name when neither the Space nor the domain gives one', async () => {
    arrange({ announcementDomainId: 'dom-a', space: { emailFromName: '   ' }, candidates: [domain({ fromName: '' })] });
    await run();
    expect(sentFrom()).toEqual({ address: 'news@a.example', name: 'Connection Name' });
  });

  it('uses "noreply" when neither the Space nor the domain gives an address', async () => {
    arrange({ announcementDomainId: 'dom-a', candidates: [domain({ fromAddress: '' })] });
    await run();
    expect(sentFrom().address).toBe('noreply@a.example');
  });
});
