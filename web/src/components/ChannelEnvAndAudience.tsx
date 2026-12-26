'use client';

import { useEffect, useId, useRef } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import AddingToSpace from './AddingToSpace';
import AudiencePicker from './AudiencePicker';

export type ChannelEnv = 'live' | 'test';

/** A live channel needs an audience; a test channel never does. */
export const audienceReady = (env: ChannelEnv, audienceNames: string[]) => env === 'test' || audienceNames.length > 0;

/** The fields every add-channel request carries. */
export const envAndAudiences = (env: ChannelEnv, audienceNames: string[]) => ({
  env,
  audiences: env === 'test' ? [] : audienceNames,
});

type Props = {
  env: ChannelEnv;
  onEnvChange: (env: ChannelEnv) => void;
  audienceNames: string[];
  onAudienceNamesChange: (names: string[]) => void;
};

const OPTIONS: Array<{ value: ChannelEnv; title: string; hint: string }> = [
  { value: 'live', title: 'Live', hint: 'Real announcements go here.' },
  { value: 'test', title: 'Test', hint: 'Only test sends go here. No audience needed.' },
];

export default function ChannelEnvAndAudience({ env, onEnvChange, audienceNames, onAudienceNamesChange }: Props) {
  const name = useId();
  const { activeSpaceId } = useSpace();
  const seenSpace = useRef(activeSpaceId);
  useEffect(() => {
    if (seenSpace.current === activeSpaceId) return;
    seenSpace.current = activeSpaceId;
    onAudienceNamesChange([]);
  }, [activeSpaceId, onAudienceNamesChange]);
  return (
    <div className="space-y-3 text-sm">
      <AddingToSpace />
      <fieldset>
        <legend className="text-slate-600 mb-2">Live or Test?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className="flex items-start gap-2 cursor-pointer rounded-lg p-3"
              style={{
                border: `1px solid ${env === o.value ? 'var(--color-accent)' : 'var(--color-border)'}`,
                background: env === o.value ? 'var(--color-surface-subtle)' : 'var(--color-surface)',
              }}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={env === o.value}
                onChange={() => onEnvChange(o.value)}
                className="mt-1"
              />
              <span>
                <span className="font-semibold text-slate-800 block">{o.title}</span>
                <span className="text-slate-600">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {env === 'live' && <AudiencePicker value={audienceNames} onChange={onAudienceNamesChange} />}
    </div>
  );
}
