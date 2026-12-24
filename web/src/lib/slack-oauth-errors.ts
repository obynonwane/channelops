const SENTENCES: Record<string, string> = {
  slack_denied: 'Slack authorisation was cancelled.',
  slack_invalid: 'Slack did not send back what we need. Start the install again.',
  slack_nouser: 'You were signed out. Sign in again, then start the install again.',
  slack_state: 'The install link has expired or was already used. Start the install again.',
  slack_forbidden: 'Only an organisation admin can connect a Slack app.',
  slack_token: 'Slack did not accept the app keys. Check the Client ID and Client Secret, then try again.',
};

export const slackErrorText = (code: string): string | undefined => SENTENCES[code];
