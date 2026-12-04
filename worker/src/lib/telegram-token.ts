// `customBotToken` is the field name older own-bot connections still use.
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
