import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      entries: [
        {
          id: 'e1',
          action: 'managed_request.rejected',
          targetType: 'managed_bot_request',
          targetId: 'r1',
          metadata: null,
          createdAt: new Date().toISOString(),
          actorId: null,
          spaceId: null,
          actorName: null,
          actorEmail: null,
        },
      ],
    }),
  })),
);

import AuditLogPage from '../app/(app)/settings/audit/page';

describe('an Audit log entry made by the team, not a person', () => {
  it('names the ChannelOps team instead of a dash', async () => {
    render(<AuditLogPage />);
    expect(await screen.findByText('ChannelOps team')).toBeTruthy();
  });
});
