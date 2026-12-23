import Link from 'next/link';
import { NO_TEST_CHANNEL } from '../lib/test-channel';

/** An error from "Send test". With no test channel it also says where to make one. */
export function TestSendError({ message }: { message: string }) {
  return (
    <>
      {message}
      {message.includes(NO_TEST_CHANNEL) && (
        <>
          {' '}
          <Link href="/channels" style={{ color: 'inherit', textDecoration: 'underline' }}>
            Go to Channels
          </Link>
        </>
      )}
    </>
  );
}
