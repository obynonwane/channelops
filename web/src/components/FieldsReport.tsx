'use client';

import { useEffect, useState } from 'react';
import { announcements, type FieldsReportData } from '../lib/api';

const box = {
  background: 'var(--color-surface-subtle)',
  border: '1px solid var(--color-border)',
  borderRadius: 10,
  padding: '14px 18px',
  marginBottom: 24,
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What each field in a draft will say, and who has nothing to put there. Shows nothing when the message has no fields. */
export function FieldsReport({ announcementId }: { announcementId: string }) {
  const [report, setReport] = useState<FieldsReportData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    setReport(null);
    setFailed(false);
    announcements
      .fields(announcementId)
      .then((r) => !stale && setReport(r))
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [announcementId]);

  if (failed) {
    return (
      <div style={box} data-testid="fields-report">
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-warning)' }}>
          ⚠ We could not check the message fields. Look at the preview before you send.
        </p>
      </div>
    );
  }
  if (!report || report.fields.length === 0) return null;
  const lacking = report.fields.filter((f) => f.missing > 0);

  return (
    <div style={box} data-testid="fields-report">
      <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Message fields</p>
      {lacking.length === 0 ? (
        <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-success)' }}>
          ✓ Everyone has a value for every field.
        </p>
      ) : (
        lacking.map((f) => (
          <p key={f.name} style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-warning)' }}>
            ⚠ {plural(f.missing, 'person has', 'people have')} no value for {`{{${f.name}}}`}
            {f.missingNames.length > 0 &&
              ` (${f.missingNames.join(', ')}${f.missing > f.missingNames.length ? ', …' : ''})`}
            . {f.fallback !== null ? `They will see “${f.fallback}”.` : 'They will see nothing there.'}
          </p>
        ))
      )}
      {report.samples.map((s) => (
        <p key={s.label} style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
          <strong>{s.label}:</strong>{' '}
          {Object.entries(s.values)
            .map(([name, value]) => `${name} → ${value ?? '(nothing)'}`)
            .join(' · ')}
        </p>
      ))}
    </div>
  );
}
