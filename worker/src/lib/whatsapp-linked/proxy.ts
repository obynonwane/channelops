import { eq } from 'drizzle-orm';
import type { Agent } from 'node:https';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { whatsappLinkedSessions } from '../../db/index.js';
import type { createDb } from '../../db/client.js';
import { decryptSecret } from '../../db/lib/secrets.js';

type Db = ReturnType<typeof createDb>;

/**
 * The agent that sends a number's traffic through its staff-set proxy, or none when it has no proxy. A proxy that
 * cannot be read throws: the number must never fall back to a direct connection that the proxy was meant to hide.
 */
export function agentFromEncrypted(encrypted: string | null | undefined): Agent | undefined {
  if (!encrypted) return undefined;
  return new HttpsProxyAgent(decryptSecret(encrypted)) as unknown as Agent;
}

export async function proxyAgentFor(db: Db, connectionId: string): Promise<Agent | undefined> {
  const [row] = await db
    .select({ proxyEnc: whatsappLinkedSessions.proxyEnc })
    .from(whatsappLinkedSessions)
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
  return agentFromEncrypted(row?.proxyEnc);
}
