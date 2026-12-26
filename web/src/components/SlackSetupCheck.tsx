'use client';

import { useEffect, useState } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import { slackAppInstallUrl } from '../lib/connections-api';
import { bringSlackAppApi, type SlackAppSetup } from '../lib/bring-slack-app-api';

/** After installing your own Slack app: names the workspace and any permission Slack did not grant. Nothing for a shared app. */
export default function SlackSetupCheck({ connectionId }: { connectionId: string }) {
  const { activeSpaceId } = useSpace();
  const [setup, setSetup] = useState<SlackAppSetup | null>(null);

  useEffect(() => {
    let live = true;
    bringSlackAppApi.slackAppSetup(connectionId).then(
      (s) => live && setSetup(s),
      () => live && setSetup(null),
    );
    return () => {
      live = false;
    };
  }, [connectionId]);

  if (!setup?.installed) return null;
  const plain = new Map(setup.scopes.map((s) => [s.name, s.plain]));

  return (
    <div className="rounded-lg p-3 text-sm space-y-2" role="status" style={{ border: '1px solid var(--color-border)' }}>
      <p>
        <strong>{setup.name}</strong> is installed in <strong>{setup.teamName}</strong>.
      </p>
      {setup.missingScopes.length > 0 && (
        <>
          <p>
            Slack did not give the app these permissions. Add them under OAuth &amp; Permissions, then install again.
          </p>
          <ul className="space-y-1">
            {setup.missingScopes.map((scope) => (
              <li key={scope} className="flex gap-2">
                <code>{scope}</code>
                <span style={{ color: 'var(--color-text-secondary)' }}>{plain.get(scope)}</span>
              </li>
            ))}
          </ul>
          <a className="underline" href={slackAppInstallUrl(setup.connectionId, activeSpaceId)}>
            Install again
          </a>
        </>
      )}
    </div>
  );
}
