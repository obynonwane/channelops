export type WhoGetsSummaryInput = {
  mode: 'all' | 'audiences' | 'channels';
  audienceCount: number;
  channelCount: number;
  everyoneCount: number;
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function whoGetsSummary({ mode, audienceCount, channelCount, everyoneCount }: WhoGetsSummaryInput): string {
  if (mode === 'all') {
    return everyoneCount > 0
      ? `Sending to everyone (${count(everyoneCount, 'channel', 'channels')})`
      : 'Sending to everyone';
  }
  const n = mode === 'audiences' ? audienceCount : channelCount;
  if (n === 0) return 'Choose who gets this';
  return `Sending to ${mode === 'audiences' ? count(n, 'audience', 'audiences') : count(n, 'channel', 'channels')}`;
}

export type FormatBlock = { loading: boolean; noChannel: boolean; hasTitleAndMessage: boolean; canFormat: boolean };

/** Why the "Format" button is off, in plain words; null when it is on or the page is busy. */
export function formatBlockReason({ loading, noChannel, hasTitleAndMessage, canFormat }: FormatBlock): string | null {
  if (canFormat || loading) return null;
  if (noChannel) return 'Connect a channel first';
  return hasTitleAndMessage ? null : 'Add a title and a message first';
}
