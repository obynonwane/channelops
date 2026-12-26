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
