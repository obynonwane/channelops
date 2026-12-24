import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/api', () => ({ BASE: 'http://api.test' }));

import { slackAppInstallUrl } from '../lib/connections-api';

describe('slackAppInstallUrl', () => {
  it('names the active Space so the channels land there', () => {
    expect(slackAppInstallUrl('app-1', 'space-1')).toBe(
      'http://api.test/api/connectors/slack/apps/app-1/install?spaceId=space-1',
    );
  });

  it('adds nothing when no Space is active', () => {
    expect(slackAppInstallUrl('app-1', null)).toBe('http://api.test/api/connectors/slack/apps/app-1/install');
  });
});
