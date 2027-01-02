import { linkWarnings } from '../lib/link-warnings';

function Note({ children }: { children: string }) {
  return (
    <p
      role="status"
      style={{
        margin: '8px 0 0',
        padding: '8px 12px',
        fontSize: 12,
        lineHeight: 1.5,
        borderRadius: 7,
        border: '1px solid var(--color-border)',
        background: 'var(--color-warning-light)',
        color: 'var(--color-text)',
      }}
    >
      {children}
    </p>
  );
}

/** Under the message box: a note for each shortened link. Nothing when there is none. */
export function LinkWarnings({ text }: { text: string }) {
  return (
    <>
      {linkWarnings(text).map((w) => (
        <Note key={w}>{w}</Note>
      ))}
    </>
  );
}

/** A file a chosen linked channel cannot take, in the words the api gives when the message is sent. */
export function FileProblemNote({ problem }: { problem: string | null | undefined }) {
  return problem ? <Note>{problem}</Note> : null;
}
