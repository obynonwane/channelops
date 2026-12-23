import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  uploadLogo: vi.fn(),
  removeLogo: vi.fn(),
  setTelegramPicture: vi.fn(),
  getTelegram: vi.fn(),
  saveTelegram: vi.fn(),
}));
vi.mock('../lib/api', () => ({ branding: h }));

import { LogoField } from '../components/LogoField';
import { WhatPartnersSee } from '../components/WhatPartnersSee';
import { TelegramBrandingSection } from '../components/TelegramBrandingSection';
import { TelegramPicture } from '../components/TelegramPicture';

beforeEach(() => {
  h.uploadLogo.mockReset();
  h.removeLogo.mockReset();
  h.setTelegramPicture.mockReset();
  h.getTelegram.mockReset();
  h.saveTelegram.mockReset();
});
afterEach(cleanup);

const pick = (file: File) => fireEvent.change(screen.getByLabelText('Choose a logo'), { target: { files: [file] } });

describe('LogoField', () => {
  it('uploads a PNG and hands the new address to the page', async () => {
    h.uploadLogo.mockResolvedValue({ logoUrl: 'https://files.test/logos/o/1.png' });
    const onChange = vi.fn();
    render(<LogoField logoUrl={null} canEdit onChange={onChange} />);
    pick(new File(['x'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('https://files.test/logos/o/1.png'));
  });

  it('says so in plain words for a wrong type, without calling the server', () => {
    render(<LogoField logoUrl={null} canEdit onChange={vi.fn()} />);
    pick(new File(['x'], 'logo.gif', { type: 'image/gif' }));
    expect(screen.getByRole('alert').textContent).toBe('Use a PNG or JPG picture.');
    expect(h.uploadLogo).not.toHaveBeenCalled();
  });

  it('says so for a picture over 1 MB', () => {
    render(<LogoField logoUrl={null} canEdit onChange={vi.fn()} />);
    pick(new File([new Uint8Array(1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    expect(screen.getByRole('alert').textContent).toBe('That picture is larger than 1 MB. Use a smaller one.');
  });

  it('shows the server message when the upload fails', async () => {
    h.uploadLogo.mockRejectedValue(
      new Error('Picture upload is not set up on this server yet. Ask your administrator.'),
    );
    render(<LogoField logoUrl={null} canEdit onChange={vi.fn()} />);
    pick(new File(['x'], 'logo.png', { type: 'image/png' }));
    await screen.findByText(/not set up on this server yet/);
  });

  it('shows the saved logo with Replace and Remove, and Remove clears it', async () => {
    h.removeLogo.mockResolvedValue(undefined);
    const onChange = vi.fn();
    render(<LogoField logoUrl="https://files.test/logos/o/1.png" canEdit onChange={onChange} />);
    expect(screen.getByAltText('Your logo')).toBeTruthy();
    expect(screen.getByText('Replace')).toBeTruthy();
    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));
  });

  it('says so when the saved logo cannot be loaded', () => {
    render(<LogoField logoUrl="https://gone.test/logo.png" canEdit onChange={vi.fn()} />);
    fireEvent.error(screen.getByAltText('Your logo'));
    expect(screen.getByText('We could not load your saved logo. Upload it again.')).toBeTruthy();
  });

  it('shows no buttons to someone who cannot edit', () => {
    render(<LogoField logoUrl="https://files.test/logos/o/1.png" canEdit={false} onChange={vi.fn()} />);
    expect(screen.queryByText('Replace')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
  });
});

describe('WhatPartnersSee', () => {
  it('says Slack shows the name and logo when there is a logo', () => {
    render(<WhatPartnersSee hasLogo slackNeedsReconnect={false} />);
    expect(screen.getByText('Your name and your logo.')).toBeTruthy();
    expect(screen.queryByText(/Reconnect Slack/)).toBeNull();
    expect(screen.getByText('A Slack app under your own name is planned.')).toBeTruthy();
  });

  it('says what Slack shows without a logo', () => {
    render(<WhatPartnersSee hasLogo={false} slackNeedsReconnect={false} />);
    expect(screen.getByText(/ChannelOps picture/)).toBeTruthy();
  });

  it('warns to reconnect Slack when the connection predates custom names and logos', () => {
    render(<WhatPartnersSee hasLogo slackNeedsReconnect />);
    expect(screen.getByText(/Reconnect Slack to show your name and logo/)).toBeTruthy();
    expect(screen.getByText('Go to connections').getAttribute('href')).toBe('/settings/integrations');
  });

  it('keeps plan words out of the page', () => {
    const { container } = render(<WhatPartnersSee hasLogo slackNeedsReconnect />);
    expect(container.textContent).not.toMatch(/Growth|add-on|upgrade/i);
  });
});

describe('TelegramPicture', () => {
  it('explains the shared bot and shows no button', () => {
    render(<TelegramPicture ownBot={false} logoUrl="https://x/logos/o/1.jpg" jpeg />);
    expect(screen.getByText(/needs your own Telegram bot/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks for a JPG when the own bot has a PNG logo', () => {
    render(<TelegramPicture ownBot logoUrl="https://x/logos/o/1.png" jpeg={false} />);
    expect(screen.getByText(/Telegram needs a JPG picture/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no button to someone who cannot edit branding', () => {
    render(<TelegramPicture ownBot logoUrl="https://x/logos/o/1.jpg" jpeg canEdit={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks for a logo first when there is none', () => {
    render(<TelegramPicture ownBot logoUrl={null} jpeg={false} />);
    expect(screen.getByText(/Upload a logo above/)).toBeTruthy();
  });

  it('sets the picture with one button and says it can take a few minutes', async () => {
    h.setTelegramPicture.mockResolvedValue(undefined);
    render(<TelegramPicture ownBot logoUrl="https://x/logos/o/1.jpg" jpeg />);
    fireEvent.click(screen.getByRole('button'));
    await screen.findByText('Done. Telegram can take a few minutes to show it.');
  });

  it('shows the plain message when Telegram does not accept it', async () => {
    h.setTelegramPicture.mockRejectedValue(
      new Error('Telegram did not accept the picture. Try again, or set it in BotFather.'),
    );
    render(<TelegramPicture ownBot logoUrl="https://x/logos/o/1.jpg" jpeg />);
    fireEvent.click(screen.getByRole('button'));
    await screen.findByText(/Telegram did not accept the picture/);
  });
});

describe('TelegramBrandingSection', () => {
  it('loads and saves the bot name through the API client, not the web address', async () => {
    h.getTelegram.mockResolvedValue({ displayName: 'Acme', aboutText: 'Hi', ownBot: false });
    h.saveTelegram.mockResolvedValue({ ok: true });
    render(<TelegramBrandingSection logoUrl={null} canEdit />);
    await waitFor(() => expect((screen.getByPlaceholderText(/Display name/) as HTMLInputElement).value).toBe('Acme'));
    fireEvent.click(screen.getByText('Save bot name'));
    await screen.findByText('Saved');
    expect(h.saveTelegram).toHaveBeenCalledWith({ displayName: 'Acme', aboutText: 'Hi' });
  });

  it('shows the server message instead of Saved when saving fails', async () => {
    h.getTelegram.mockResolvedValue({ ownBot: false });
    h.saveTelegram.mockRejectedValue(new Error('Telegram did not accept the name.'));
    render(<TelegramBrandingSection logoUrl={null} canEdit />);
    fireEvent.click(screen.getByText('Save bot name'));
    await screen.findByText('Telegram did not accept the name.');
  });

  it('says nothing about the picture until the bot details have loaded', () => {
    h.getTelegram.mockReturnValue(new Promise(() => {}));
    render(<TelegramBrandingSection logoUrl={null} canEdit />);
    expect(screen.queryByText(/needs your own Telegram bot/)).toBeNull();
  });

  it('offers the picture button for an own bot with a stored JPG logo', async () => {
    h.getTelegram.mockResolvedValue({ ownBot: true });
    render(<TelegramBrandingSection logoUrl="https://files.test/logos/o/1.jpg" canEdit />);
    await screen.findByText('Use my logo as the bot’s picture');
  });
});
