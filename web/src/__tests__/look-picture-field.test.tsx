import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  listAll: vi.fn(),
  saveLook: vi.fn(),
  saveSpaceLook: vi.fn(),
  uploadLookPicture: vi.fn(),
  uploadSpaceLookPicture: vi.fn(),
  audiences: vi.fn(),
  spaceList: vi.fn(),
}));
vi.mock('../lib/connections-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectionsApi: api,
}));
vi.mock('../lib/api', () => ({
  BASE: 'http://api.test',
  audiences: { list: vi.fn() },
  spaces: { list: (...a: unknown[]) => api.spaceList(...a) },
}));

import LookPictureField from '../components/LookPictureField';
import BotsAndApps from '../components/BotsAndApps';
import SpaceLookForm from '../components/SpaceLookForm';

const png = (size = 10, type = 'image/png') => new File([new Uint8Array(size)], 'logo.png', { type });
const pick = (file: File) => fireEvent.change(screen.getByLabelText('Choose a picture'), { target: { files: [file] } });

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('LookPictureField', () => {
  it('says what picture is allowed, next to the field', () => {
    render(
      <LookPictureField value="" onChange={() => {}} upload={async () => ''} addressLabel="Picture address (https)" />,
    );
    expect(screen.getByText(/PNG or JPG, up to 1 MB/)).toBeTruthy();
  });

  it('uploads a chosen picture and hands back its address', async () => {
    const upload = vi.fn().mockResolvedValue('https://files.test/logos/o/look-1.png');
    const onChange = vi.fn();
    render(<LookPictureField value="" onChange={onChange} upload={upload} addressLabel="Picture address (https)" />);
    const file = png();
    pick(file);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('https://files.test/logos/o/look-1.png'));
    expect(upload).toHaveBeenCalledWith(file);
  });

  it('refuses a GIF or a picture over 1 MB without sending it', async () => {
    const upload = vi.fn();
    render(<LookPictureField value="" onChange={() => {}} upload={upload} addressLabel="Picture address (https)" />);
    pick(png(10, 'image/gif'));
    expect((await screen.findByRole('alert')).textContent).toBe('Use a PNG or JPG picture.');
    pick(png(1024 * 1024 + 1));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('That picture is larger than 1 MB. Use a smaller one.'),
    );
    expect(upload).not.toHaveBeenCalled();
  });

  it('shows the message when the upload fails', async () => {
    render(
      <LookPictureField
        value=""
        onChange={() => {}}
        upload={async () => Promise.reject(new Error('We could not save the picture. Try again.'))}
        addressLabel="Picture address (https)"
      />,
    );
    pick(png());
    expect((await screen.findByRole('alert')).textContent).toBe('We could not save the picture. Try again.');
  });

  it('still takes a pasted address, and Remove clears the picture', () => {
    const onChange = vi.fn();
    render(
      <LookPictureField
        value="https://x.test/a.png"
        onChange={onChange}
        upload={async () => ''}
        addressLabel="Picture address (https)"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Or paste a picture address' }));
    fireEvent.change(screen.getByLabelText('Picture address (https)'), { target: { value: 'https://x.test/b.png' } });
    expect(onChange).toHaveBeenCalledWith('https://x.test/b.png');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('cannot upload while there is nowhere to upload to, and says why', () => {
    render(
      <LookPictureField
        value=""
        onChange={() => {}}
        upload={null}
        whyNot="Choose a Space first."
        addressLabel="Picture address (https)"
      />,
    );
    expect((screen.getByRole('button', { name: 'Upload a picture' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Choose a Space first\./)).toBeTruthy();
  });
});

const bot = {
  id: 'acme',
  platform: 'telegram',
  name: '@acme',
  status: 'active',
  shared: false,
  channelCount: 2,
  needsAttention: 0,
  look: { displayName: null, description: null, logoUrl: null },
  spaceLooks: 0,
};

describe('the look forms', () => {
  it('a Telegram bot look has no picture control, because Telegram does not use it', async () => {
    api.spaceList.mockResolvedValue({ spaces: [] });
    api.listAll.mockImplementation((p: string) => Promise.resolve(p === 'telegram' ? [bot] : []));
    render(<BotsAndApps />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Manage/ }))[0]!);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Name and picture' }));
    await screen.findByLabelText(/Name in your list/);
    expect(screen.queryByRole('button', { name: 'Upload a picture' })).toBeNull();
    expect(screen.queryByLabelText('Picture address (https)')).toBeNull();
  });

  it('clears an old error when a picture address is pasted or the picture is removed', async () => {
    render(
      <LookPictureField value="" onChange={() => {}} upload={async () => ''} addressLabel="Picture address (https)" />,
    );
    pick(png(10, 'image/gif'));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Or paste a picture address' }));
    fireEvent.change(screen.getByLabelText('Picture address (https)'), { target: { value: 'https://x.test/b.png' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a bot or app look saves the uploaded picture', async () => {
    api.spaceList.mockResolvedValue({ spaces: [] });
    api.listAll.mockImplementation((p: string) =>
      Promise.resolve(p === 'slack' ? [{ ...bot, platform: 'slack' }] : []),
    );
    api.uploadLookPicture.mockResolvedValue('https://files.test/logos/o/look-9.png');
    api.saveLook.mockResolvedValue({ ok: true });
    render(<BotsAndApps platform="slack" />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Manage/ }))[0]!);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Name and picture' }));
    const file = png();
    pick(file);
    await waitFor(() => expect(api.uploadLookPicture).toHaveBeenCalledWith('acme', file));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.saveLook).toHaveBeenCalledWith(
        'acme',
        expect.objectContaining({ logoUrl: 'https://files.test/logos/o/look-9.png' }),
      ),
    );
  });

  it('a Space look can upload only once a Space is chosen, and uploads for that Space', async () => {
    api.spaceList.mockResolvedValue({ spaces: [{ id: 'sp1', name: 'Asia' }] });
    api.uploadSpaceLookPicture.mockResolvedValue('https://files.test/logos/o/look-3.png');
    render(<SpaceLookForm connectionId="acme" noun="bot" onSaved={() => {}} onCancel={() => {}} />);
    await screen.findByText('Asia');
    expect((screen.getByRole('button', { name: 'Upload a picture' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sp1' } });
    const file = png();
    pick(file);
    await waitFor(() => expect(api.uploadSpaceLookPicture).toHaveBeenCalledWith('acme', 'sp1', file));
  });
});
