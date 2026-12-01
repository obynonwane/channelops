/**
 * The integration tests sign up and delete real users and organisations in whatever DATABASE_URL points to.
 * Refuse anything that is not a local or container database, unless the caller says so explicitly.
 */
export function assertThrowawayDatabase(databaseUrl: string | undefined, allowRemote: boolean): void {
  if (!databaseUrl || allowRemote) return;

  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    throw new Error('DATABASE_URL is not a valid URL, so it cannot be checked. Refusing to run the tests.');
  }

  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  // A single-label name such as `postgres` is a container service name, not a hosted database.
  const containerService = !host.includes('.') && !host.includes(':');
  if (loopback || containerService) return;

  throw new Error(
    `Refusing to run the tests: DATABASE_URL points to "${host}", which looks like a hosted database. ` +
      'The tests create and delete real users and organisations. Use a throwaway local Postgres ' +
      '(the root docker-compose.yml has one), for example ' +
      'DATABASE_URL=postgresql://postgres@localhost:5432/channelops_test npm test. ' +
      'To run against a hosted database on purpose, set ALLOW_REMOTE_TEST_DB=1.',
  );
}
