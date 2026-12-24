'use client';

import { useId } from 'react';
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
  return (
    <div className="space-y-3 text-sm">
      <fieldset className="space-y-1">
        <legend className="text-slate-600 mb-1">Live or Test?</legend>
        {OPTIONS.map((o) => (
          <label key={o.value} className="flex items-start gap-2 cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={env === o.value}
              onChange={() => onEnvChange(o.value)}
              className="mt-1"
            />
            <span>
              <span className="font-semibold text-slate-800">{o.title}</span>{' '}
              <span className="text-slate-600">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {env === 'live' && <AudiencePicker value={audienceNames} onChange={onAudienceNamesChange} />}
    </div>
  );
}
