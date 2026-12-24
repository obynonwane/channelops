import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const add = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ BASE: 'http://api.test' }));
vi.mock('../lib/connections-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectionsApi: { addSlackApp: add },
}));

import SlackOwnAppForm from '../components/SlackOwnAppForm';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function fill() {
  fireEvent.click(screen.getByText(/Use your own Slack app/));
  fireEvent.change(screen.getByLabelText('Name for this app here'), { target: { value: 'Acme' } });
  fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'cid' } });
  fireEvent.change(screen.getByLabelText('Client Secret'), { target: { value: 'csecret' } });
  fireEvent.change(screen.getByLabelText('Signing Secret'), { target: { value: 'ssecret' } });
}

describe('SlackOwnAppForm', () => {
  it('keeps Save off until every box is filled, and hides the secrets', () => {
    render(<SlackOwnAppForm />);
    fireEvent.click(screen.getByText(/Use your own Slack app/));
    expect((screen.getByText('Save app') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Client Secret') as HTMLInputElement).type).toBe('password');
    expect((screen.getByLabelText('Signing Secret') as HTMLInputElement).type).toBe('password');
  });

  it('saves, then shows the two addresses and the install link, and no secret', async () => {
    add.mockResolvedValue({
      connectionId: 'c1',
      redirectUrl: 'https://api.test/redirect',
      eventsUrl: 'https://api.test/events',
    });
    const onSaved = vi.fn();
    render(<SlackOwnAppForm onSaved={onSaved} />);
    fill();
    fireEvent.click(screen.getByText('Save app'));
    expect(await screen.findByDisplayValue('https://api.test/redirect')).toBeTruthy();
    expect(screen.getByDisplayValue('https://api.test/events')).toBeTruthy();
    expect(add).toHaveBeenCalledWith({
      name: 'Acme',
      clientId: 'cid',
      clientSecret: 'csecret',
      signingSecret: 'ssecret',
    });
    expect(screen.getByText('Install in Slack').getAttribute('href')).toBe(
      'http://api.test/api/connectors/slack/apps/c1/install',
    );
    expect(screen.queryByDisplayValue('csecret')).toBeNull();
    expect(onSaved).toHaveBeenCalled();
  });

  it('shows the api sentence when saving fails and keeps what was typed', async () => {
    add.mockRejectedValue(new Error('Only an organisation admin can connect an app.'));
    render(<SlackOwnAppForm />);
    fill();
    fireEvent.click(screen.getByText('Save app'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText('Client ID') as HTMLInputElement).value).toBe('cid'));
  });

  it('closes after Done so another app can be added', async () => {
    add.mockResolvedValue({
      connectionId: 'c1',
      redirectUrl: 'https://api.test/redirect',
      eventsUrl: 'https://api.test/events',
    });
    render(<SlackOwnAppForm />);
    fill();
    fireEvent.click(screen.getByText('Save app'));
    fireEvent.click(await screen.findByText('Done'));
    expect(screen.getByText(/Use your own Slack app/)).toBeTruthy();
  });
});
