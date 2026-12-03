// A bot of the organisation's own keeps its token in `token`; connections made before that were saved as `customBotToken`.
export function telegramBotToken(meta: Record<string, unknown> | null | undefined): string | undefined {
  const token = meta?.['token'] ?? meta?.['customBotToken'];
  return typeof token === 'string' && token !== '' ? token : undefined;
}

export function connectionToken(
  platform: string,
  meta: Record<string, unknown> | null | undefined,
): string | undefined {
  return platform === 'telegram' ? telegramBotToken(meta) : (meta?.['token'] as string | undefined);
}
