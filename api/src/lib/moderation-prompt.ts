const MAX_SOURCE_LENGTH = 2000;

/** The question put to the model before a send. A message may hold merge fields, which the platform fills for each receiver. */
export function moderationPrompt(source: string): string {
  return (
    'Is the following business announcement message spam, phishing, or abusive? Reply with JSON: {"flagged": boolean, "reason": string}.\n\n' +
    "The message may hold merge fields written {{name}} or {{name|fallback}}. The platform fills each one with that receiver's own words before sending, so a field is normal and is not a sign of spam, phishing or a broken template.\n\n" +
    `Message:\n${source.slice(0, MAX_SOURCE_LENGTH)}`
  );
}
