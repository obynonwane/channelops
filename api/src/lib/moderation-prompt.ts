import type { MergeFieldSources } from '../db/schema.js';

const MAX_SOURCE_LENGTH = 2000;
const MAX_WORDS_LENGTH = 2000;

function typedWords(sources: MergeFieldSources): string {
  const lines = Object.entries(sources)
    .filter(([, s]) => s.source === 'message_value' && s.value)
    .map(([name, s]) => `${name}: ${s.value}`);
  return lines.join('\n').slice(0, MAX_WORDS_LENGTH);
}

/**
 * The question put to the model before a send. A message may hold merge fields, which the platform fills for each receiver.
 * Only a field's name is exempt: the text after "|" and the words typed for a field are part of what every receiver reads.
 */
export function moderationPrompt(source: string, sources: MergeFieldSources = {}): string {
  const words = typedWords(sources);
  return (
    'Is the following business announcement message spam, phishing, or abusive? Reply with JSON: {"flagged": boolean, "reason": string}.\n\n' +
    "The message may hold merge fields written {{name}} or {{name|fallback}}. The platform fills each one with that receiver's own words before sending, so the field name itself is normal and is not a sign of spam, phishing or a broken template. Text after the | in a field and the words listed under the message are sent to receivers as they are, so judge them like the rest of the message.\n\n" +
    `Message:\n${source.slice(0, MAX_SOURCE_LENGTH)}` +
    (words ? `\n\nWords typed for fields:\n${words}` : '')
  );
}
