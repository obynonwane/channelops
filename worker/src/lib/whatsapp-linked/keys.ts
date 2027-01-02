const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertId(label: string, value: string): void {
  if (!UUID.test(value)) throw new Error(`${label} must be a UUID`);
}

/** Every Redis key of a linked number starts with its organisation and connection, so one number can never touch another's. */
export function walKeys(orgId: string, connectionId: string) {
  assertId('orgId', orgId);
  assertId('connectionId', connectionId);
  const prefix = `wal:${orgId}:${connectionId}`;
  return {
    prefix,
    session: `${prefix}:session`,
    sendLock: `${prefix}:lock:send`,
    batch: `${prefix}:batch`,
    daily: (day: string) => `${prefix}:daily:${day}`,
    errors: `${prefix}:errors`,
    circuit: `${prefix}:circuit`,
    heartbeat: `${prefix}:heartbeat`,
    qr: `${prefix}:qr`,
    code: `${prefix}:code`,
    linkRequest: `${prefix}:link-request`,
    targets: `${prefix}:targets`,
    targetsRequest: `${prefix}:targets-request`,
    media: (announcementId: string, fileHash: string, audience: string) =>
      `${prefix}:media:${announcementId}:${fileHash}:${audience}`,
    parts: (announcementId: string, channelId: string) => `${prefix}:parts:${announcementId}:${channelId}`,
    authCreds: `${prefix}:auth:creds`,
    authKey: (type: string, id: string) => `${prefix}:auth:keys:${type}:${id}`,
    authPattern: `${prefix}:auth:*`,
  };
}

export const WAL_EVENTS_QUEUE = 'wal-events';
export const WAL_SEND_QUEUE = 'wal-send';
