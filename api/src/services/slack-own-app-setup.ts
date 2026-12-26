import { apiPublicUrl } from '../lib/public-url.js';

export type Described = { name: string; plain: string };

/** What an own Slack app asks for at install. The install link, the on-screen lists and the manifest are all built from this. */
export const OWN_APP_SCOPE_INFO: Described[] = [
  { name: 'channels:read', plain: 'See the public channels of the workspace' },
  { name: 'groups:read', plain: 'See the private channels the app is in' },
  { name: 'channels:join', plain: 'Join a public channel when you add it' },
  { name: 'chat:write', plain: 'Post announcements' },
  { name: 'chat:write.public', plain: 'Post in a public channel the app has not joined' },
  { name: 'chat:write.customize', plain: 'Post with the name and picture you choose' },
  { name: 'users:read', plain: 'Show who replied by name' },
  { name: 'files:write', plain: 'Attach files to announcements' },
  { name: 'channels:history', plain: 'Read replies in public channels, to track confirmations' },
  { name: 'groups:history', plain: 'Read replies in private channels, to track confirmations' },
  { name: 'reactions:read', plain: 'See reactions that confirm an announcement' },
];

export const OWN_APP_EVENT_INFO: Described[] = [
  { name: 'message.channels', plain: 'A reply in a public channel' },
  { name: 'message.groups', plain: 'A reply in a private channel' },
  { name: 'channel_archive', plain: 'A channel was archived' },
  { name: 'channel_deleted', plain: 'A channel was deleted' },
  { name: 'group_archive', plain: 'A private channel was archived' },
  { name: 'group_deleted', plain: 'A private channel was deleted' },
  { name: 'app_uninstalled', plain: 'The app was removed from the workspace' },
  { name: 'tokens_revoked', plain: 'The app lost its access' },
];

export const OWN_APP_SCOPE_LIST = OWN_APP_SCOPE_INFO.map((s) => s.name);
export const OWN_APP_EVENT_LIST = OWN_APP_EVENT_INFO.map((e) => e.name);

const appBase = (connectionId: string) => `${apiPublicUrl()}/api/connectors/slack/apps/${connectionId}`;
export const redirectUrlOf = (connectionId: string) => `${appBase(connectionId)}/callback`;
export const eventsUrlOf = (connectionId: string) => `${appBase(connectionId)}/events`;
export const interactionsUrlOf = (connectionId: string) => `${appBase(connectionId)}/interactions`;

const NAME_LIMIT = 35;

/** A Slack app manifest holding every permission, event and address, ready to paste into the app's App Manifest page. */
export function ownAppManifest(appName: string, connectionId: string): Record<string, unknown> {
  const name = appName.trim().slice(0, NAME_LIMIT) || 'ChannelOps';
  return {
    display_information: { name },
    features: { bot_user: { display_name: name, always_online: false } },
    oauth_config: { redirect_urls: [redirectUrlOf(connectionId)], scopes: { bot: OWN_APP_SCOPE_LIST } },
    settings: {
      event_subscriptions: { request_url: eventsUrlOf(connectionId), bot_events: OWN_APP_EVENT_LIST },
      interactivity: { is_enabled: true, request_url: interactionsUrlOf(connectionId) },
      org_deploy_enabled: false,
      socket_mode_enabled: false,
      token_rotation_enabled: false,
    },
  };
}

/** The required permissions that Slack did not grant at install. */
export function missingScopes(granted: string[]): string[] {
  const have = new Set(granted);
  return OWN_APP_SCOPE_LIST.filter((scope) => !have.has(scope));
}
