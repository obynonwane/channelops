import { req } from './api';

export type Described = { name: string; plain: string };
export type SlackAppSetup = {
  connectionId: string;
  name: string;
  installed: boolean;
  teamName: string;
  missingScopes: string[];
  scopes: Described[];
  events: Described[];
  redirectUrl: string;
  eventsUrl: string;
  interactionsUrl: string;
  manifest: Record<string, unknown>;
};

export const bringSlackAppApi = {
  slackAppSetup: (connectionId: string) => req<SlackAppSetup>(`/api/connectors/slack/apps/${connectionId}/setup`),
};
