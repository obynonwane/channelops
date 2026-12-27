const LOCAL = /^r\+([A-Za-z0-9_-]{22})$/;

/** The thread tokens named by the recipients, each with the domain it arrived on. */
export function tokensIn(recipients: string[]): { token: string; domain: string }[] {
  const found: { token: string; domain: string }[] = [];
  for (const address of recipients) {
    const at = address.lastIndexOf('@');
    if (at < 1) continue;
    const match = LOCAL.exec(address.slice(0, at));
    if (match) found.push({ token: match[1]!, domain: address.slice(at + 1).toLowerCase() });
  }
  return found;
}
