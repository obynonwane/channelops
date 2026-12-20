import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

const me = vi.fn();
const session = vi.fn();
const markTourSeen = vi.fn();
let pathname = '/dashboard';

vi.mock('../lib/api', () => ({
  auth: {
    me: (...a: unknown[]) => me(...a),
    session: (...a: unknown[]) => session(...a),
    markTourSeen: (...a: unknown[]) => markTourSeen(...a),
  },
}));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { WelcomeTour } from '../components/WelcomeTour';

const rect = { x: 20, y: 40, left: 20, top: 40, right: 220, bottom: 80, width: 200, height: 40, toJSON: () => ({}) };

function renderTour(targets: string[] = ['compose', 'channels', 'help']) {
  const onOpenSidebar = vi.fn();
  const onCloseSidebar = vi.fn();
  render(
    <div>
      {targets.map((t) => (
        <button key={t} data-tour={t}>
          {t}
        </button>
      ))}
      <WelcomeTour onOpenSidebar={onOpenSidebar} onCloseSidebar={onCloseSidebar} />
    </div>,
  );
  return { onOpenSidebar, onCloseSidebar };
}

const startTour = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Show me around' }));
};

beforeEach(() => {
  vi.resetAllMocks();
  pathname = '/dashboard';
  localStorage.clear();
  me.mockResolvedValue({ orgRole: 'org_owner', tourSeen: false });
  session.mockResolvedValue({ user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' } });
  markTourSeen.mockResolvedValue({ ok: true });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => vi.restoreAllMocks());

describe('the welcome window', () => {
  it('greets a person who has not seen the tour, by first name', async () => {
    renderTour();
    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('Welcome to ChannelOps, Ada')).toBeTruthy();
    expect(screen.getByText('Write once. Deliver everywhere. Track every response.')).toBeTruthy();
  });

  it('does not appear for a person who has seen the tour', async () => {
    me.mockResolvedValue({ orgRole: null, tourSeen: true });
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not appear when the browser already holds the seen mark', async () => {
    localStorage.setItem('channelops_tour_seen', '1');
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not appear on the connect-a-platform setup page', async () => {
    pathname = '/onboarding';
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never blocks the app when the account cannot be read', async () => {
    me.mockRejectedValue(new Error('down'));
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is greeted without a name when the name is unknown', async () => {
    session.mockRejectedValue(new Error('down'));
    renderTour();
    expect(await screen.findByText('Welcome to ChannelOps')).toBeTruthy();
  });

  it('is marked as seen, once, by "Skip for now"', async () => {
    renderTour();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(markTourSeen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps a browser mark and closes when the account cannot be updated', async () => {
    markTourSeen.mockRejectedValue(new Error('down'));
    renderTour();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(localStorage.getItem('channelops_tour_seen')).toBe('1'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the tour', () => {
  it('starts at the first step whose target is on the screen and counts only those', async () => {
    renderTour(['channels', 'help']);
    await startTour();
    expect(screen.getByText('Channels')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
  });

  it('moves with Next and Back and ends with Done, which marks the tour as seen', async () => {
    renderTour();
    await startTour();
    expect(screen.getByText('1 of 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('1 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('3 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(markTourSeen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('moves with the arrow keys and closes, marking it seen, on Escape', async () => {
    renderTour();
    await startTour();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(screen.getByText('2 of 3')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(screen.getByText('1 of 3')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(markTourSeen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('can be skipped from any step', async () => {
    renderTour();
    await startTour();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(markTourSeen).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('puts focus on the card so the keyboard works at once', async () => {
    renderTour();
    await startTour();
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy();
  });

  it('opens the sidebar for a step that points into it and closes it when the tour ends', async () => {
    const { onOpenSidebar, onCloseSidebar } = renderTour();
    await startTour();
    expect(onOpenSidebar).toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCloseSidebar).toHaveBeenCalled();
  });

  it('does not slide the highlight for a person who prefers reduced motion', async () => {
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    renderTour();
    await startTour();
    expect(screen.getByTestId('tour-spotlight').style.transition).toBe('none');
  });
});

describe('Take the tour', () => {
  it('replays from the first step for someone who has seen it, without changing the stored mark', async () => {
    me.mockResolvedValue({ orgRole: null, tourSeen: true });
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    act(() => {
      window.dispatchEvent(new Event('channelops:start-tour'));
    });
    expect(await screen.findByText('1 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(markTourSeen).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('review fixes', () => {
  it('ends and marks the tour seen when no step has anything to point at', async () => {
    const { onCloseSidebar } = renderTour([]);
    await startTour();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(markTourSeen).toHaveBeenCalledTimes(1);
    expect(onCloseSidebar).toHaveBeenCalled();
  });

  it('marks an unseen person as having seen it when they finish a replay from the setup page', async () => {
    pathname = '/onboarding';
    renderTour();
    await waitFor(() => expect(me).toHaveBeenCalled());
    act(() => {
      window.dispatchEvent(new Event('channelops:start-tour'));
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Skip tour' }));
    expect(markTourSeen).toHaveBeenCalledTimes(1);
  });

  it('scrolls the target into view for each step', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderTour();
    await startTour();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('pulls focus back into the card when Tab is pressed from outside it', async () => {
    renderTour();
    await startTour();
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy();
  });

  it('gives focus back to what had it before the tour', async () => {
    renderTour();
    const trigger = document.querySelector<HTMLElement>('[data-tour="compose"]');
    trigger?.focus();
    await startTour();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
