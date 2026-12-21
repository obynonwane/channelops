export interface TourStep {
  id: string;
  target: string;
  title: string;
  body: string;
}

export const TOUR_SEEN_KEY = 'channelops_tour_seen';
export const START_TOUR_EVENT = 'channelops:start-tour';

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'compose',
    target: 'compose',
    title: 'Compose',
    body: 'Write your message once. We format it for every platform.',
  },
  {
    id: 'channels',
    target: 'channels',
    title: 'Channels',
    body: 'The groups and workspaces your messages go to.',
  },
  {
    id: 'announcements',
    target: 'announcements',
    title: 'Announcements',
    body: 'See where each message landed and who confirmed.',
  },
  {
    id: 'conversations',
    target: 'conversations',
    title: 'Conversations',
    body: 'Replies from your partners come back here.',
  },
  {
    id: 'spaces',
    target: 'spaces',
    title: 'Spaces',
    body: 'Move between your Spaces and see who is in each.',
  },
  {
    id: 'checklist',
    target: 'checklist',
    title: 'Your first steps',
    body: 'Connect a channel, send a test, invite a teammate.',
  },
  {
    id: 'help',
    target: 'help',
    title: 'Help',
    body: 'Take this tour again whenever you like.',
  },
];

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const CARD_WIDTH = 340;
const DEFAULT_CARD_HEIGHT = 190;
const GAP = 16;
const EDGE = 12;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** Where the step card goes: beside the target when there is room to its right, else below it, else above it. */
export function placeCard(
  target: Box,
  viewport: { width: number; height: number },
  cardHeight = DEFAULT_CARD_HEIGHT,
): { left: number; top: number; width: number } {
  const width = Math.min(CARD_WIDTH, viewport.width - EDGE * 2);
  const maxLeft = viewport.width - width - EDGE;
  const maxTop = viewport.height - cardHeight - EDGE;
  const right = target.left + target.width + GAP;
  if (right + width <= viewport.width - EDGE) {
    return { left: right, top: clamp(target.top, EDGE, maxTop), width };
  }
  const below = target.top + target.height + GAP;
  const top = below <= maxTop ? below : target.top - cardHeight - GAP;
  return { left: clamp(target.left, EDGE, maxLeft), top: clamp(top, EDGE, maxTop), width };
}
