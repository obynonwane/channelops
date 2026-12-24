import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../components/AudiencePicker', () => ({
  default: ({ value }: { value: string[] }) => <div data-testid="picker">{value.join(',')}</div>,
}));

import ChannelEnvAndAudience, { audienceReady, envAndAudiences } from '../components/ChannelEnvAndAudience';

describe('ChannelEnvAndAudience', () => {
  it('asks Live or Test, with Live chosen and the audience picker showing', () => {
    render(
      <ChannelEnvAndAudience
        env="live"
        onEnvChange={vi.fn()}
        audienceNames={['RPC']}
        onAudienceNamesChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Live or Test?')).toBeTruthy();
    expect((screen.getByLabelText(/Live/) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('picker').textContent).toBe('RPC');
  });

  it('hides the audience picker for Test and says no audience is needed', () => {
    render(
      <ChannelEnvAndAudience env="test" onEnvChange={vi.fn()} audienceNames={[]} onAudienceNamesChange={vi.fn()} />,
    );
    expect(screen.queryByTestId('picker')).toBeNull();
    expect(screen.getByText(/No audience needed/)).toBeTruthy();
  });

  it('reports the choice when Test is picked', () => {
    const onEnvChange = vi.fn();
    render(
      <ChannelEnvAndAudience env="live" onEnvChange={onEnvChange} audienceNames={[]} onAudienceNamesChange={vi.fn()} />,
    );
    fireEvent.click(screen.getByLabelText(/Test/));
    expect(onEnvChange).toHaveBeenCalledWith('test');
  });
});

describe('audienceReady and envAndAudiences', () => {
  it('needs an audience for Live and none for Test', () => {
    expect(audienceReady('live', [])).toBe(false);
    expect(audienceReady('live', ['RPC'])).toBe(true);
    expect(audienceReady('test', [])).toBe(true);
  });

  it('sends no audiences for Test even if some were typed before switching', () => {
    expect(envAndAudiences('test', ['RPC'])).toEqual({ env: 'test', audiences: [] });
    expect(envAndAudiences('live', ['RPC'])).toEqual({ env: 'live', audiences: ['RPC'] });
  });
});
