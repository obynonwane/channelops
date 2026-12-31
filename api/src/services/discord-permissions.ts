// Bot permission integer: View Channel (1<<10), Send Messages (1<<11), Add Reactions (1<<6), Read Message History
// (1<<16), Create Public Threads (1<<35, forum and media posts), Send Messages in Threads (1<<38).
export const BOT_PERMISSIONS = String((1n << 10n) | (1n << 11n) | (1n << 6n) | (1n << 16n) | (1n << 35n) | (1n << 38n));
