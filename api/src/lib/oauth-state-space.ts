/** The space a state was made for. Read it only from a state that has been verified. */
export function readOAuthStateSpace(state: string): string | null {
  const parts = Buffer.from(state, 'base64url').toString('utf8').split(':');
  return parts.length === 4 ? (parts[2] ?? null) : null;
}
