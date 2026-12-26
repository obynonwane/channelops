import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

let activeSpaceId: string | null = 'a';
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    spacesLoaded: false,
    activeSpaceId,
    activeSpace: null,
    joinedSpaces: [],
    setActiveSpaceId: vi.fn(),
  }),
}));
vi.mock('../components/AudiencePicker', () => ({ default: () => <div /> }));

import ChannelEnvAndAudience from '../components/ChannelEnvAndAudience';

describe('ChannelEnvAndAudience when the Space changes', () => {
  it('clears the chosen audiences, which belong to the other Space', () => {
    const onAudienceNamesChange = vi.fn();
    const props = { env: 'live' as const, onEnvChange: vi.fn(), audienceNames: ['Nigeria'], onAudienceNamesChange };
    const { rerender } = render(<ChannelEnvAndAudience {...props} />);
    expect(onAudienceNamesChange).not.toHaveBeenCalled();
    activeSpaceId = 'b';
    rerender(<ChannelEnvAndAudience {...props} />);
    expect(onAudienceNamesChange).toHaveBeenCalledWith([]);
  });
});
