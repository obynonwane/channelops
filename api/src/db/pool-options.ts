const DEFAULT_IDLE_TIMEOUT_SECONDS = 20;
const DEFAULT_CONNECT_TIMEOUT_SECONDS = 10;

function seconds(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Options for the live pools. The Supabase pooler drops idle server connections on its side; without an idle timeout the
 * pool keeps the dead socket and the next query waits on it forever.
 */
export function poolOptions(env: Record<string, string | undefined>, max?: number) {
  return {
    prepare: false,
    idle_timeout: seconds(env['DB_IDLE_TIMEOUT_SECONDS'], DEFAULT_IDLE_TIMEOUT_SECONDS),
    connect_timeout: seconds(env['DB_CONNECT_TIMEOUT_SECONDS'], DEFAULT_CONNECT_TIMEOUT_SECONDS),
    ...(max && { max }),
  };
}
