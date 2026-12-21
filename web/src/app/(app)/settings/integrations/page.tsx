'use client';

import ConnectionChannels, { RemoveControl, type ConnectionChannel } from '../../../../components/ConnectionChannels';
import ChannelStatus from '../../../../components/ChannelStatus';
import { SharedTag } from '../../../../components/SharedTag';
import { SharedGroupNotice } from '../../../../components/SharedGroupNotice';
import React, { useEffect, useState, useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { connectors, managedBots, type ManagedBotRequest, type TelegramChannelSummary } from '../../../../lib/api';
import { TelegramAddByChatId } from './telegram-add-by-chat-id';
import { TelegramWaitingSteps } from './telegram-waiting-steps';
import { DISCONNECT_FAILED, selfHostedDisconnectNotice, viberDisconnectNotice } from '@/lib/disconnect-notice';
import { NewSecretButton, NewSecretModal, SelfHostedChatModal } from './self-hosted-chat-modal';
import { useSpace } from '../../../../contexts/SpaceContext';
import DiscordSyncModal from '../../../../components/DiscordSyncModal';
import AudiencePicker from '../../../../components/AudiencePicker';

async function connectWhatsApp(accountSid: string, authToken: string): Promise<void> {
  await connectors.whatsapp.connect({ accountSid, authToken });
}

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Connection = {
  id: string;
  platform: string;
  name: string;
  displayName: string | null;
  status: string;
  createdAt: string;
  channels?: ConnectionChannel[];
};

type ModalStep = 'idle' | 'setup' | 'dns' | 'done';

type DnsRecord = {
  type: string;
  name: string;
  value: string;
  purpose: string;
  verified: boolean;
};

const PLATFORM_ICON: Record<string, string> = {
  slack: 'S',
  discord: 'D',
  telegram: 'T',
  email: '✉',
  whatsapp: 'W',
  sms: '#',
  teams: 'M',
  google_chat: 'G',
  line: 'L',
  viber: 'V',
  mattermost: 'MM',
  rocketchat: 'RC',
};

const PLATFORM_COLOR: Record<string, string> = {
  slack: '#E01E5A',
  discord: '#5865F2',
  telegram: '#26A5E4',
  email: '#C84000',
  whatsapp: '#25D366',
  sms: '#6B7280',
  teams: '#6264A7',
  google_chat: '#0078D4',
  line: '#06C755',
  viber: '#7360F2',
  mattermost: '#0058CC',
  rocketchat: '#F5455C',
};

export default function IntegrationsPage() {
  const { activeSpaceId } = useSpace();
  const withSpace = activeSpaceId ? `?spaceId=${activeSpaceId}` : '';
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [arrival, setArrival] = useState(() => ({
    connected: params.get('connected'),
    id: params.get('id'),
    already: params.get('already') === '1',
  }));
  const justConnected = arrival.connected;
  const justConnectedId = arrival.id;
  const oauthError = params.get('error');
  const teamsAdminConsent = params.get('teams_admin_consent');

  const [slackConns, setSlackConns] = useState<Connection[]>([]);
  const [discordConns, setDiscordConns] = useState<Connection[]>([]);
  const [emailConns, setEmailConns] = useState<Connection[]>([]);
  const [mattermostConns, setMattermostConns] = useState<Connection[]>([]);
  const [rocketchatConns, setRocketchatConns] = useState<Connection[]>([]);
  const [teamsConns, setTeamsConns] = useState<Connection[]>([]);
  const [googleChatConns, setGoogleChatConns] = useState<Connection[]>([]);
  const [lineConns, setLineConns] = useState<Connection[]>([]);
  const [viberConns, setViberConns] = useState<Connection[]>([]);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<Record<string, string>>({});

  // Discord webhook (send-only) connect modal
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [discordSyncFor, setDiscordSyncFor] = useState<string | null>(null);
  const [discordWebhookModal, setDiscordWebhookModal] = useState(false);
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');
  const [discordWebhookConnecting, setDiscordWebhookConnecting] = useState(false);
  const [discordWebhookError, setDiscordWebhookError] = useState('');

  // Slack admin install request
  const [slackAdminOpen, setSlackAdminOpen] = useState(false);
  const [slackNotice, setSlackNotice] = useState('');
  const [chatNotices, setChatNotices] = useState<Record<string, string>>({});
  const [slackAdminEmail, setSlackAdminEmail] = useState('');
  const [slackWorkspaceName, setSlackWorkspaceName] = useState('');
  const [slackAdminSending, setSlackAdminSending] = useState(false);
  const [slackAdminMsg, setSlackAdminMsg] = useState('');

  // Mattermost and Rocket.Chat connect modal
  const [selfHostedModal, setSelfHostedModal] = useState<'mattermost' | 'rocketchat' | null>(null);
  const [newSecret, setNewSecret] = useState<{ platform: 'mattermost' | 'rocketchat'; secret: string } | null>(null);

  // Teams connect modal
  const [teamsModal, setTeamsModal] = useState(false);
  const [teamsWebhookUrl, setTeamsWebhookUrl] = useState('');
  const [teamsChannelName, setTeamsChannelName] = useState('');
  const [teamsConnecting, setTeamsConnecting] = useState(false);
  const [teamsError, setTeamsError] = useState('');

  // Google Chat connect modal
  const [gcModal, setGcModal] = useState(false);
  const [gcWebhookUrl, setGcWebhookUrl] = useState('');
  const [gcSpaceName, setGcSpaceName] = useState('');
  const [gcConnecting, setGcConnecting] = useState(false);
  const [gcError, setGcError] = useState('');

  // Line connect modal
  const [lineModal, setLineModal] = useState(false);
  const [lineToken, setLineToken] = useState('');
  const [lineChannelName, setLineChannelName] = useState('');
  const [lineChatId, setLineChatId] = useState('');
  const [lineConnecting, setLineConnecting] = useState(false);
  const [lineError, setLineError] = useState('');

  // Viber connect modal
  const [viberModal, setViberModal] = useState(false);
  const [viberToken, setViberToken] = useState('');
  const [viberBotName, setViberBotName] = useState('');
  const [viberConnecting, setViberConnecting] = useState(false);
  const [viberError, setViberError] = useState('');

  // Telegram — shared-bot model
  const [tgBotUsername, setTgBotUsername] = useState('');
  const [tgStartgroupLink, setTgStartgroupLink] = useState('');
  const [tgInviteCode, setTgInviteCode] = useState(''); // active invite session
  const [tgPolling, setTgPolling] = useState(false);
  const [tgDetected, setTgDetected] = useState<{ id: string; name: string } | null>(null);
  const [tgSharedWithOthers, setTgSharedWithOthers] = useState(false);
  const [tgInviteLoading, setTgInviteLoading] = useState(false);
  const [tgInviteError, setTgInviteError] = useState('');
  const [tgConns, setTgConns] = useState<
    {
      id: string;
      name: string;
      channels: TelegramChannelSummary[];
    }[]
  >([]);
  const [tgNotice, setTgNotice] = useState('');
  const [tgStep, setTgStep] = useState<'idle' | 'waiting' | 'done'>('idle');
  const [tgWaitSeconds, setTgWaitSeconds] = useState(0);

  // Telegram — custom bot (guided BYOT)
  const [tgCustomOpen, setTgCustomOpen] = useState(false);
  const [tgCustomStep, setTgCustomStep] = useState(0);
  const [tgCustomToken, setTgCustomToken] = useState('');
  const [tgCustomConnecting, setTgCustomConnecting] = useState(false);
  const [tgCustomError, setTgCustomError] = useState('');
  const [tgCustomDone, setTgCustomDone] = useState('');

  // Telegram — managed bot request
  const [tgManagedOpen, setTgManagedOpen] = useState(false);
  const [tgManagedRequest, setTgManagedRequest] = useState<ManagedBotRequest | null>(null);
  const [tgManagedDisplayName, setTgManagedDisplayName] = useState('');
  const [tgManagedUsername, setTgManagedUsername] = useState('');
  const [tgManagedNotes, setTgManagedNotes] = useState('');
  const [tgManagedSubmitting, setTgManagedSubmitting] = useState(false);
  const [tgManagedError, setTgManagedError] = useState('');
  const [tgManagedDone, setTgManagedDone] = useState(false);

  // Slack channel picker (shown after OAuth callback)
  const [slackPickerConn, setSlackPickerConn] = useState<string | null>(null);
  const [slackPickerChannels, setSlackPickerChannels] = useState<
    Array<{ id: string; name: string; is_member: boolean; is_private: boolean; is_ext_shared: boolean; added: boolean }>
  >([]);
  const [slackPickerSelected, setSlackPickerSelected] = useState<Set<string>>(new Set());
  const [slackPickerLoading, setSlackPickerLoading] = useState(false);
  const [slackPickerImporting, setSlackPickerImporting] = useState(false);
  const [slackPickerMsg, setSlackPickerMsg] = useState('');

  // Slack scope checks (re-auth prompts)
  const [slackScopeChecks, setSlackScopeChecks] = useState<Record<string, { reauth: SlackReauth | null }>>({});

  // Email setup modal
  const [emailModal, setEmailModal] = useState<ModalStep>('idle');
  const [emailDomain, setEmailDomain] = useState('');
  const [emailFromName, setEmailFromName] = useState('');
  const [emailFromEmail, setEmailFromEmail] = useState('');
  const [emailConnId, setEmailConnId] = useState('');
  const [emailDnsRecords, setEmailDnsRecords] = useState<DnsRecord[]>([]);
  const [emailConnecting, setEmailConnecting] = useState(false);
  const [emailError, setEmailError] = useState('');

  // WhatsApp setup modal
  const [waModal, setWaModal] = useState(false);
  const [waSid, setWaSid] = useState('');
  const [waToken, setWaToken] = useState('');
  const [waStep, setWaStep] = useState(0);
  const [waConnecting, setWaConnecting] = useState(false);
  const [waError, setWaError] = useState('');

  const refreshConnections = useCallback(() => {
    connectors.slack
      .connections()
      .then((r) => {
        const conns = r.connections as Connection[];
        setSlackConns(conns);
        conns.forEach((conn) => {
          fetch(`${API_URL}/api/connectors/slack/connections/${conn.id}/scope-check`, { credentials: 'include' })
            .then((res) =>
              res.ok ? (res.json() as Promise<{ hasMonitoring: boolean; hasAck: boolean; hasUploads: boolean }>) : null,
            )
            .then((d) => {
              if (d) setSlackScopeChecks((prev) => ({ ...prev, [conn.id]: { reauth: slackReauthNeeded(d) } }));
            })
            .catch(() => {});
        });
      })
      .catch(() => {});
    connectors.discord
      .connections()
      .then((r) => setDiscordConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.email
      .connections()
      .then((r) => setEmailConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.mattermost
      .connections()
      .then((r) => setMattermostConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.rocketchat
      .connections()
      .then((r) => setRocketchatConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.teams
      .connections()
      .then((r) => setTeamsConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.google_chat
      .connections()
      .then((r) => setGoogleChatConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.line
      .connections()
      .then((r) => setLineConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.viber
      .connections()
      .then((r) => setViberConns(r.connections as Connection[]))
      .catch(() => {});
    connectors.telegram
      .connections()
      .then((r) => setTgConns(r.connections))
      .catch(() => {});
    connectors.telegram
      .botInfo()
      .then((r) => {
        setTgBotUsername(r.botUsername);
        setTgStartgroupLink(r.startgroupBase);
      })
      .catch(() => {});
    managedBots
      .myRequest()
      .then((r) => setTgManagedRequest(r.request))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refreshConnections();
  }, [refreshConnections]);

  useEffect(() => {
    if (justConnectedId && justConnected === 'discord') setDiscordSyncFor(justConnectedId);
  }, [justConnectedId, justConnected]);

  function openSlackPicker(id: string) {
    setSlackPickerConn(id);
    setSlackPickerLoading(true);
    setSlackPickerMsg('');
    setSlackPickerChannels([]);
    setSlackPickerSelected(new Set());
    fetch(`${API_URL}/api/connectors/slack/connections/${id}/channels`, { credentials: 'include' })
      .then(async (r) => ({ ok: r.ok, body: (await r.json()) as { channels?: typeof slackPickerChannels } }))
      .then(({ ok, body }) => {
        if (!ok || !Array.isArray(body.channels)) throw new Error('Could not load the channels. Try again.');
        setSlackPickerChannels(body.channels);
        setSlackPickerSelected(new Set(body.channels.filter((c) => c.added).map((c) => c.id)));
      })
      .catch(() => setSlackPickerMsg('Could not load the channels. Try again.'))
      .finally(() => setSlackPickerLoading(false));
  }

  useEffect(() => {
    if (!params.get('connected') && !params.get('id') && !params.get('already')) return;
    const rest = new URLSearchParams(params.toString());
    ['connected', 'id', 'already'].forEach((k) => rest.delete(k));
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival; the parameters are read at mount
  }, []);

  function closeSlackPicker() {
    setSlackPickerConn(null);
    setSlackPickerChannels([]);
    setSlackPickerSelected(new Set());
    setSlackPickerMsg('');
    setArrival((a) => ({ ...a, connected: null }));
    refreshConnections();
  }

  useEffect(() => {
    if (!justConnectedId || justConnected !== 'slack') return;
    if (arrival.already) {
      setSlackNotice('This Slack workspace was already connected. Its access has been refreshed.');
    }
    openSlackPicker(justConnectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justConnectedId]);

  async function removeSlackChannel(connectionId: string, channelId: string): Promise<string> {
    const { botLeft } = await connectors.slack.removeChannel(connectionId, channelId);
    const message = botLeft
      ? 'Removed. ChannelOps left the channel.'
      : 'Removed here. Slack would not let ChannelOps leave, so remove the app from that channel in Slack.';
    setSlackNotice(message);
    refreshConnections();
    return message;
  }

  async function removeTelegramGroup(channelId: string): Promise<string> {
    const { botLeft, groupShared } = await connectors.telegram.removeChannel(channelId);
    const message = botLeft
      ? 'Removed. ChannelOps left the group.'
      : groupShared
        ? 'Removed here. Another organisation still uses this group, so the bot stays in it.'
        : 'Removed here. Telegram would not let ChannelOps leave, so remove the bot from the group in Telegram.';
    setTgNotice(message);
    refreshConnections();
    return message;
  }

  async function disconnectSlack(id: string) {
    try {
      const result = await connectors.slack.disconnect(id);
      if (result.keptForOthers) {
        setSlackNotice(
          'Disconnected. The app stays installed in Slack, because another connection uses the same workspace.',
        );
      } else if (result.tokenRevoked === true) {
        setSlackNotice('Disconnected. The access was removed at Slack.');
      } else {
        setSlackNotice(
          'Disconnected. Slack did not confirm that the access was removed. Remove the app in Slack as well.',
        );
      }
    } catch {
      setSlackNotice('Could not disconnect this workspace. Try again.');
    } finally {
      refreshConnections();
    }
  }

  async function disconnectWithNotice<T extends { ok: boolean }>(
    platform: string,
    disconnect: (id: string) => Promise<T>,
    notice: (result: T) => string,
    id: string,
  ) {
    const say = (text: string) => setChatNotices((prev) => ({ ...prev, [platform]: text }));
    say('');
    try {
      say(notice(await disconnect(id)));
      return { ok: true };
    } catch (err) {
      say(err instanceof Error && err.message ? err.message : DISCONNECT_FAILED);
      return { ok: false };
    }
  }

  async function handleSync(platform: 'slack' | 'discord', id: string, audiences: string[] = []) {
    setSyncing(id);
    try {
      if (platform === 'slack') await connectors.slack.sync(id);
      else await connectors.discord.sync(id, audiences);
      setSyncMsg((prev) => ({ ...prev, [id]: 'Synced' }));
      refreshConnections();
    } catch (err) {
      setSyncMsg((prev) => ({ ...prev, [id]: String(err) }));
    } finally {
      setSyncing(null);
    }
  }

  const tgPollRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  function resetTelegramInvite() {
    stopTgPolling();
    setTgStep('idle');
    setTgInviteCode('');
  }

  function retryTelegramInvite() {
    stopTgPolling();
    void startTelegramInvite();
  }

  function stopTgPolling() {
    if (tgPollRef.current) {
      clearInterval(tgPollRef.current);
      tgPollRef.current = null;
    }
    setTgPolling(false);
    setTgWaitSeconds(0);
  }

  async function startTelegramInvite() {
    setTgInviteLoading(true);
    setTgInviteError('');
    setTgDetected(null);
    setTgWaitSeconds(0);
    try {
      const { code, botUsername, startgroupLink } = await connectors.telegram.invite(
        activeSpaceId ?? undefined,
        audienceNames,
      );
      setTgInviteCode(code);
      setTgBotUsername(botUsername);
      setTgStartgroupLink(startgroupLink);
      setTgStep('waiting');

      // Poll every 3 s for detection
      setTgPolling(true);
      tgPollRef.current = setInterval(async () => {
        setTgWaitSeconds((s) => s + 3);
        try {
          const res = await connectors.telegram.pollPending(code);
          if (res.detected && res.channel) {
            stopTgPolling();
            setTgDetected(res.channel);
            setTgSharedWithOthers(res.sharedWithOthers === true);
            setTgStep('done');
            connectors.telegram
              .connections()
              .then((r) => setTgConns(r.connections))
              .catch(() => {});
          } else if (res.expired) {
            stopTgPolling();
            setTgInviteError('Session expired. Click "Add another group" to try again.');
            setTgStep('idle');
          }
        } catch {
          /* ignore transient errors */
        }
      }, 3000);
    } catch (err) {
      setTgInviteError(err instanceof Error ? err.message : 'Failed to create invite link');
    } finally {
      setTgInviteLoading(false);
    }
  }

  React.useEffect(() => () => stopTgPolling(), []);

  async function connectCustomBot() {
    if (!tgCustomToken.trim()) {
      setTgCustomError('Paste the bot token from BotFather.');
      return;
    }
    setTgCustomConnecting(true);
    setTgCustomError('');
    try {
      const res = await fetch(`${API_URL}/api/connectors/telegram/connect-custom-bot`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken: tgCustomToken.trim() }),
      });
      const data = (await res.json()) as { botUsername?: string; error?: string };
      if (!res.ok) {
        setTgCustomError(data.error ?? 'Connection failed.');
        return;
      }
      setTgCustomDone(`@${data.botUsername} connected! Click “Add a Telegram group” to link its groups.`);
      setTgCustomToken('');
      setTgCustomStep(0);
      connectors.telegram
        .connections()
        .then((r) => setTgConns(r.connections))
        .catch(() => {});
    } catch (e) {
      setTgCustomError(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      setTgCustomConnecting(false);
    }
  }

  async function submitManagedRequest() {
    if (!tgManagedDisplayName.trim()) {
      setTgManagedError('Enter the bot display name.');
      return;
    }
    if (!tgManagedUsername.trim()) {
      setTgManagedError('Enter the desired bot username.');
      return;
    }
    setTgManagedSubmitting(true);
    setTgManagedError('');
    try {
      await managedBots.submitRequest({
        botDisplayName: tgManagedDisplayName.trim(),
        botUsername: tgManagedUsername.trim().replace(/^@/, ''),
        notes: tgManagedNotes.trim(),
      });
      setTgManagedDone(true);
      managedBots
        .myRequest()
        .then((r) => setTgManagedRequest(r.request))
        .catch(() => {});
    } catch (e) {
      setTgManagedError(e instanceof Error ? e.message : 'Could not submit request.');
    } finally {
      setTgManagedSubmitting(false);
    }
  }

  async function cancelManagedRequest() {
    try {
      await managedBots.cancelRequest();
      setTgManagedRequest(null);
      setTgManagedDone(false);
    } catch {
      /* ignore */
    }
  }

  async function connectEmail() {
    if (!emailDomain.trim() || !emailFromName.trim() || !emailFromEmail.trim()) return;
    setEmailConnecting(true);
    setEmailError('');
    try {
      const { connectionId } = await connectors.email.connect({
        domain: emailDomain.trim(),
        fromName: emailFromName.trim(),
        fromEmail: emailFromEmail.trim(),
      });
      setEmailConnId(connectionId);
      const { records } = await connectors.email.dns(connectionId);
      setEmailDnsRecords(records);
      setEmailModal('dns');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setEmailConnecting(false);
    }
  }

  function resetEmailModal() {
    setEmailModal('idle');
    setEmailDomain('');
    setEmailFromName('');
    setEmailFromEmail('');
    setEmailConnId('');
    setEmailDnsRecords([]);
    setEmailError('');
  }

  async function connectDiscordWebhookOnly() {
    if (!discordWebhookUrl.trim()) return;
    if (!discordWebhookUrl.startsWith('https://discord.com/api/webhooks/')) {
      setDiscordWebhookError('Paste a Discord webhook URL (starts with https://discord.com/api/webhooks/)');
      return;
    }
    setDiscordWebhookConnecting(true);
    setDiscordWebhookError('');
    try {
      const res = await fetch(`${API_URL}/api/connectors/discord/webhook-connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ webhookUrl: discordWebhookUrl.trim(), audiences: audienceNames }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? 'Connection failed');
      }
      setDiscordWebhookModal(false);
      setDiscordWebhookUrl('');
      setDiscordWebhookError('');
      refreshConnections();
    } catch (err) {
      setDiscordWebhookError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setDiscordWebhookConnecting(false);
    }
  }

  async function connectTeams() {
    if (!teamsWebhookUrl.trim() || !teamsChannelName.trim()) return;
    setTeamsConnecting(true);
    setTeamsError('');
    try {
      await connectors.teams.connect({
        webhookUrl: teamsWebhookUrl.trim(),
        channelName: teamsChannelName.trim(),
        audiences: audienceNames,
      });
      setTeamsModal(false);
      setTeamsWebhookUrl('');
      setTeamsChannelName('');
      refreshConnections();
    } catch (err) {
      setTeamsError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setTeamsConnecting(false);
    }
  }

  async function connectGoogleChat() {
    if (!gcWebhookUrl.trim() || !gcSpaceName.trim()) return;
    setGcConnecting(true);
    setGcError('');
    try {
      await connectors.google_chat.connect({
        webhookUrl: gcWebhookUrl.trim(),
        spaceName: gcSpaceName.trim(),
        audiences: audienceNames,
      });
      setGcModal(false);
      setGcWebhookUrl('');
      setGcSpaceName('');
      refreshConnections();
    } catch (err) {
      setGcError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setGcConnecting(false);
    }
  }

  async function connectLine() {
    if (!lineToken.trim() || !lineChannelName.trim() || !lineChatId.trim()) return;
    setLineConnecting(true);
    setLineError('');
    try {
      await connectors.line.connect({
        channelAccessToken: lineToken.trim(),
        channelName: lineChannelName.trim(),
        chatId: lineChatId.trim(),
        audiences: audienceNames,
      });
      setLineModal(false);
      setLineToken('');
      setLineChannelName('');
      setLineChatId('');
      refreshConnections();
    } catch (err) {
      setLineError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLineConnecting(false);
    }
  }

  async function connectViber() {
    if (!viberToken.trim() || !viberBotName.trim()) return;
    setViberConnecting(true);
    setViberError('');
    try {
      await connectors.viber.connect({ botToken: viberToken.trim(), botName: viberBotName.trim() });
      setViberModal(false);
      setViberToken('');
      setViberBotName('');
      refreshConnections();
    } catch (err) {
      setViberError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setViberConnecting(false);
    }
  }

  const inputCls =
    'w-full px-3 py-2 rounded-lg text-sm bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors';

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold mb-2">Integrations</h1>
      <p className="text-slate-600 mb-8 text-sm">Connect messaging platforms and services to your workspace.</p>

      {justConnected && !(slackPickerMsg && slackPickerChannels.length === 0) && (
        <div
          className="rounded-xl px-4 py-3 mb-6 text-sm text-green-700"
          style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)' }}
        >
          {justConnected.charAt(0).toUpperCase() + justConnected.slice(1)} connected. Syncing channels…
        </div>
      )}

      {oauthError && (
        <div
          className="rounded-xl px-4 py-3 mb-6 text-sm"
          style={{ background: 'rgba(200,64,0,0.08)', border: '1px solid rgba(200,64,0,0.25)', color: '#C84000' }}
        >
          {oauthError === 'discord_server_limit' && (
            <>
              <strong>Discord connection temporarily unavailable.</strong>
              <br />
              We're resolving a platform issue — usually fixed within 24 hours. In the meantime, you can{' '}
              <button
                className="underline font-semibold"
                style={{ color: '#C84000', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                onClick={() => setDiscordWebhookModal(true)}
              >
                connect a send-only webhook
              </button>{' '}
              instead.
            </>
          )}
          {oauthError === 'discord_missing_permissions' && (
            <>
              <strong>You need "Manage Server" permission to install the ChannelOps bot.</strong>
              <br />
              Ask the server owner to connect ChannelOps, or{' '}
              <button
                className="underline font-semibold"
                style={{ color: '#C84000', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                onClick={() => setDiscordWebhookModal(true)}
              >
                use a webhook instead
              </button>{' '}
              (send-only, no acknowledgement tracking).
            </>
          )}
          {oauthError === 'discord_denied' && 'Discord authorisation was cancelled.'}
          {oauthError === 'discord_token' && 'Discord connection failed. Please try again.'}
          {!['discord_server_limit', 'discord_missing_permissions', 'discord_denied', 'discord_token'].includes(
            oauthError,
          ) && `Connection error: ${oauthError}`}
        </div>
      )}

      <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Connected platforms</h2>

      <div className="space-y-3 mb-8">
        {/* Slack */}
        <PlatformCard
          id="slack"
          name="Slack"
          desc="Connect a workspace. One OAuth install, every channel."
          connections={slackConns}
          connectHref={`${API_URL}/api/connectors/slack/install${withSpace}`}
          onSync={openSlackPicker}
          syncLabel="Choose channels"
          removeChannel={removeSlackChannel}
          onDisconnect={disconnectSlack}
          syncing={syncing}
          syncMsg={syncMsg}
          scopeChecks={slackScopeChecks}
        />
        {slackNotice && (
          <p className="text-xs text-slate-600" role="status">
            {slackNotice}
          </p>
        )}
        {/* Slack admin install request */}
        <div
          className="rounded-xl"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--surface-border)',
            marginTop: -8,
            borderTop: 'none',
            borderRadius: '0 0 12px 12px',
            padding: '0 20px 4px',
          }}
        >
          <button
            className="text-xs text-slate-500 hover:text-slate-700 transition-colors py-2"
            onClick={() => setSlackAdminOpen((o) => !o)}
          >
            {slackAdminOpen ? '▾' : '▸'} Can't install? Send a request to your Slack workspace admin
          </button>
          {slackAdminOpen && (
            <div className="pb-4 space-y-3">
              <input
                className="w-full text-sm rounded-lg px-3 py-2"
                style={{
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                }}
                placeholder="Admin's email address"
                type="email"
                value={slackAdminEmail}
                onChange={(e) => setSlackAdminEmail(e.target.value)}
              />
              <input
                className="w-full text-sm rounded-lg px-3 py-2"
                style={{
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                }}
                placeholder="Workspace name (optional)"
                value={slackWorkspaceName}
                onChange={(e) => setSlackWorkspaceName(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                  disabled={slackAdminSending || !slackAdminEmail}
                  onClick={async () => {
                    setSlackAdminSending(true);
                    setSlackAdminMsg('');
                    try {
                      await fetch(`${API_URL}/api/connectors/slack/install-request`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({
                          adminEmail: slackAdminEmail,
                          workspaceName: slackWorkspaceName || undefined,
                        }),
                      });
                      setSlackAdminMsg('Request sent!');
                    } catch {
                      setSlackAdminMsg('Failed to send');
                    }
                    setSlackAdminSending(false);
                  }}
                >
                  {slackAdminSending ? 'Sending…' : 'Send request'}
                </button>
                {slackAdminMsg && (
                  <span className={`text-xs ${slackAdminMsg === 'Request sent!' ? 'text-green-700' : 'text-red-600'}`}>
                    {slackAdminMsg}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Discord */}
        <PlatformCard
          id="discord"
          name="Discord"
          desc="Add the bot to a server to post in text channels. Includes reaction-based acknowledgement tracking."
          connections={discordConns}
          connectHref={`${API_URL}/api/connectors/discord/install${withSpace}`}
          onSync={(id) => setDiscordSyncFor(id)}
          syncing={syncing}
          syncMsg={syncMsg}
        />
        {/* Discord send-only fallback */}
        <div
          className="rounded-xl"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            marginTop: -8,
            borderTop: 'none',
            borderRadius: '0 0 12px 12px',
            padding: '0 20px 4px',
          }}
        >
          <button
            className="text-xs py-2 transition-colors"
            style={{ color: 'var(--color-text-secondary)' }}
            onClick={() => setDiscordWebhookModal(true)}
          >
            ▸ No Manage Server permission? Connect a send-only webhook instead
          </button>
        </div>

        {/* Discord webhook-only modal */}
        {discordWebhookModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.6)' }}
          >
            <div
              className="rounded-2xl p-8 w-full max-w-md"
              style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
            >
              <h2 className="text-lg font-bold mb-1">Connect Discord (send-only)</h2>
              <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
                Paste a Discord webhook URL. Messages will be sent to this channel — but acknowledgement tracking and
                monitoring are not available in send-only mode.
              </p>
              <p className="text-xs mb-3" style={{ color: 'var(--color-text-secondary)' }}>
                To create a webhook: Discord channel Settings → Integrations → Webhooks → New Webhook → Copy URL.
              </p>
              <input
                className="w-full text-sm rounded-lg px-3 py-2 mb-4"
                style={{
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                }}
                placeholder="https://discord.com/api/webhooks/..."
                value={discordWebhookUrl}
                onChange={(e) => setDiscordWebhookUrl(e.target.value)}
              />
              <div className="mb-4">
                <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
              </div>
              {discordWebhookError && (
                <p className="text-xs mb-3" style={{ color: '#C84000' }}>
                  {discordWebhookError}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  className="primary-btn px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                  disabled={discordWebhookConnecting || !discordWebhookUrl.trim() || audienceNames.length === 0}
                  onClick={connectDiscordWebhookOnly}
                >
                  {discordWebhookConnecting ? 'Connecting…' : 'Connect'}
                </button>
                <button
                  className="px-5 py-2 rounded-lg text-sm"
                  style={{ background: 'var(--color-surface-subtle)', color: 'var(--color-text-secondary)' }}
                  onClick={() => {
                    setDiscordWebhookModal(false);
                    setDiscordWebhookUrl('');
                    setDiscordWebhookError('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Telegram */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start gap-4">
            <PlatformDot id="telegram" />
            <div className="flex-1">
              <p className="font-semibold mb-0.5">Telegram</p>

              {tgNotice && (
                <p className="text-sm mb-3" role="status" style={{ color: 'var(--color-text-secondary)' }}>
                  {tgNotice}
                </p>
              )}

              {/* Already-connected groups */}
              {tgConns.flatMap((c) => c.channels).length > 0 && (
                <div className="mb-3 space-y-1">
                  {tgConns
                    .flatMap((c) => c.channels)
                    .map((ch) => (
                      <p
                        key={ch.id}
                        className="text-sm flex flex-wrap items-center gap-x-3"
                        style={{ color: 'var(--color-text)' }}
                      >
                        <span className="font-medium">{ch.name}</span>
                        {ch.isShared && <SharedTag />}
                        <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                          {ch.env}
                        </span>
                        <ChannelStatus
                          healthStatus={ch.healthStatus}
                          disconnectedAt={ch.disconnectedAt}
                          showReconnect={false}
                        />
                        <RemoveControl channel={ch} onRemove={removeTelegramGroup} />
                      </p>
                    ))}
                </div>
              )}

              {/* Step idle — first CTA */}
              {tgStep === 'idle' && (
                <>
                  <p className="text-slate-600 text-sm mb-3">
                    Add the ChannelOps bot{tgBotUsername ? ` (@${tgBotUsername})` : ''} to your Telegram group with the
                    link we give you, and make it an admin. No chat ID needed.
                  </p>
                  <div className="mb-3">
                    <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
                  </div>
                  <button
                    onClick={startTelegramInvite}
                    disabled={tgInviteLoading || audienceNames.length === 0}
                    className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {tgInviteLoading
                      ? '…'
                      : tgConns.flatMap((c) => c.channels).length > 0
                        ? 'Add another group'
                        : 'Add a Telegram group'}
                  </button>
                  {tgInviteError && <p className="text-red-600 text-sm mt-2">{tgInviteError}</p>}
                </>
              )}

              {/* Step waiting — deep link shown, polling */}
              {tgStep === 'waiting' && (
                <TelegramWaitingSteps
                  botUsername={tgBotUsername}
                  startgroupLink={tgStartgroupLink}
                  inviteCode={tgInviteCode}
                  showHelp={tgWaitSeconds >= 20}
                  onCancel={resetTelegramInvite}
                  onRetry={retryTelegramInvite}
                />
              )}

              {/* Step done — group detected */}
              {tgStep === 'done' && tgDetected && (
                <div className="mt-2">
                  <p className="text-green-700 text-sm mb-3">
                    ✓ <strong>{tgDetected.name}</strong> connected successfully.
                  </p>
                  {tgSharedWithOthers && <SharedGroupNotice />}
                  <button
                    onClick={() => {
                      setTgStep('idle');
                      setTgDetected(null);
                      setTgInviteCode('');
                    }}
                    className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    Add another group
                  </button>
                </div>
              )}

              {tgStep === 'idle' && (
                <TelegramAddByChatId
                  onAdded={() =>
                    connectors.telegram
                      .connections()
                      .then((r) => setTgConns(r.connections))
                      .catch(() => {})
                  }
                />
              )}

              {/* Divider */}
              {tgStep === 'idle' && (
                <div style={{ borderTop: '1px solid var(--color-border)', margin: '18px 0 14px' }} />
              )}

              {/* ── Custom / named bot section ─────────────────────────── */}
              {tgStep === 'idle' && !tgCustomOpen && !tgManagedOpen && (
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => setTgCustomOpen(true)}
                    className="text-sm text-slate-600 hover:text-slate-900 underline underline-offset-2"
                  >
                    Use your own named bot →
                  </button>
                  <button
                    onClick={() => setTgManagedOpen(true)}
                    className="text-sm text-[var(--color-brand)] hover:underline underline-offset-2"
                  >
                    Need a custom bot? We'll create it for you →
                  </button>
                </div>
              )}

              {/* ── Guided BYOT wizard ─────────────────────────────────── */}
              {tgCustomOpen && !tgCustomDone && (
                <div
                  className="mt-2 rounded-lg p-4 text-sm space-y-4"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-slate-900">Set up your own Telegram bot</p>
                    <button
                      onClick={() => {
                        setTgCustomOpen(false);
                        setTgCustomStep(0);
                        setTgCustomError('');
                      }}
                      className="text-slate-500 text-xs hover:text-slate-700"
                    >
                      ✕ Close
                    </button>
                  </div>

                  {/* Step indicators */}
                  <div className="flex gap-2">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 600,
                          background: tgCustomStep >= i ? '#C84000' : 'var(--color-surface)',
                          border: `1px solid ${tgCustomStep >= i ? '#C84000' : 'var(--color-border)'}`,
                          color: tgCustomStep >= i ? '#fff' : 'var(--color-text-secondary)',
                          flexShrink: 0,
                        }}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>

                  {tgCustomStep === 0 && (
                    <div className="space-y-3">
                      <p className="text-slate-700">
                        Open Telegram on your phone or desktop and search for{' '}
                        <strong className="text-slate-900">@BotFather</strong>.
                      </p>
                      <p className="text-slate-600 text-xs">
                        BotFather is Telegram&apos;s official bot manager — it&apos;s verified with a blue checkmark.
                      </p>
                      <button
                        onClick={() => setTgCustomStep(1)}
                        className="primary-btn px-4 py-1.5 rounded-lg text-sm font-semibold text-white"
                      >
                        I found BotFather →
                      </button>
                    </div>
                  )}

                  {tgCustomStep === 1 && (
                    <div className="space-y-3">
                      <p className="text-slate-700">In the BotFather chat, send this command:</p>
                      <code className="block bg-slate-800 text-slate-100 rounded px-3 py-2 text-sm font-mono select-all">
                        /newbot
                      </code>
                      <p className="text-slate-600 text-xs">BotFather will ask you for a name next.</p>
                      <button
                        onClick={() => setTgCustomStep(2)}
                        className="primary-btn px-4 py-1.5 rounded-lg text-sm font-semibold text-white"
                      >
                        Done →
                      </button>
                    </div>
                  )}

                  {tgCustomStep === 2 && (
                    <div className="space-y-3">
                      <p className="text-slate-700">
                        BotFather asks:{' '}
                        <em className="text-slate-600">&quot;Alright, a new bot. How are we going to call it?&quot;</em>
                      </p>
                      <p className="text-slate-700">
                        Type your bot&apos;s <strong className="text-slate-900">display name</strong> — this is what
                        users see in chats. Example:
                      </p>
                      <code className="block bg-slate-800 text-slate-100 rounded px-3 py-2 text-sm font-mono">
                        Acme Partner Updates
                      </code>
                      <button
                        onClick={() => setTgCustomStep(3)}
                        className="primary-btn px-4 py-1.5 rounded-lg text-sm font-semibold text-white"
                      >
                        Done →
                      </button>
                    </div>
                  )}

                  {tgCustomStep === 3 && (
                    <div className="space-y-3">
                      <p className="text-slate-700">
                        BotFather asks:{' '}
                        <em className="text-slate-600">&quot;Now let&apos;s choose a username…&quot;</em>
                      </p>
                      <p className="text-slate-700">
                        Type a <strong className="text-slate-900">@username</strong> that ends in{' '}
                        <code className="bg-slate-800 px-1 rounded text-xs">bot</code>. Example:
                      </p>
                      <code className="block bg-slate-800 text-slate-100 rounded px-3 py-2 text-sm font-mono">
                        AcmePartnersBot
                      </code>
                      <p className="text-slate-600 text-xs">
                        If that username is taken, try adding your company name or a number.
                      </p>
                      <button
                        onClick={() => setTgCustomStep(4)}
                        className="primary-btn px-4 py-1.5 rounded-lg text-sm font-semibold text-white"
                      >
                        Done →
                      </button>
                    </div>
                  )}

                  {tgCustomStep === 4 && (
                    <div className="space-y-3">
                      <p className="text-slate-700">
                        BotFather gives you a <strong className="text-slate-900">token</strong> that looks like:
                      </p>
                      <code className="block bg-slate-800 text-slate-400 rounded px-3 py-2 text-xs font-mono">
                        1234567890:ABCDefghIJKLmnopQRSTUVwxyz1234567
                      </code>
                      <p className="text-slate-700">Paste it here:</p>
                      <input
                        type="password"
                        placeholder="Paste bot token"
                        value={tgCustomToken}
                        onChange={(e) => {
                          setTgCustomToken(e.target.value);
                          setTgCustomError('');
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: 7,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface)',
                          color: 'var(--color-text)',
                          fontSize: 13,
                          fontFamily: 'monospace',
                        }}
                      />
                      {tgCustomError && <p className="text-red-600 text-xs">{tgCustomError}</p>}
                      <button
                        onClick={connectCustomBot}
                        disabled={tgCustomConnecting || !tgCustomToken.trim()}
                        className="primary-btn px-4 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {tgCustomConnecting ? 'Connecting…' : 'Connect bot'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tgCustomDone && (
                <div
                  className="mt-2 rounded-lg p-4 text-sm"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <p className="text-green-700 font-semibold mb-1">✓ Bot connected</p>
                  <p className="text-slate-600">{tgCustomDone}</p>
                  <button
                    onClick={() => {
                      setTgCustomDone('');
                      setTgCustomOpen(false);
                    }}
                    className="text-xs text-slate-500 mt-2 underline underline-offset-2"
                  >
                    Done
                  </button>
                </div>
              )}

              {/* ── Managed bot request ────────────────────────────────── */}
              {tgManagedOpen && !tgManagedRequest && !tgManagedDone && (
                <div
                  className="mt-2 rounded-lg p-4 text-sm space-y-4"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-slate-900">Request a custom bot</p>
                    <button
                      onClick={() => {
                        setTgManagedOpen(false);
                        setTgManagedError('');
                      }}
                      className="text-slate-500 text-xs hover:text-slate-700"
                    >
                      ✕ Close
                    </button>
                  </div>
                  <p className="text-slate-600 text-xs leading-relaxed">
                    Our team will create a Telegram bot with your chosen name and handle, then connect it to your
                    account. We&apos;ll email you when it&apos;s ready — usually within one business day.
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Bot display name <span className="text-slate-500">(what users see)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Acme Partner Updates"
                        value={tgManagedDisplayName}
                        onChange={(e) => setTgManagedDisplayName(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: 7,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface)',
                          color: 'var(--color-text)',
                          fontSize: 13,
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Bot username <span className="text-slate-500">(must end in &quot;bot&quot;)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. AcmePartnersBot"
                        value={tgManagedUsername}
                        onChange={(e) => setTgManagedUsername(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: 7,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface)',
                          color: 'var(--color-text)',
                          fontSize: 13,
                        }}
                      />
                      <p className="text-slate-500 text-xs mt-1">
                        We&apos;ll try this username exactly. If it&apos;s taken we&apos;ll suggest an alternative.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Notes <span className="text-slate-500">(optional)</span>
                      </label>
                      <textarea
                        placeholder="Any specific requirements or preferences…"
                        value={tgManagedNotes}
                        onChange={(e) => setTgManagedNotes(e.target.value)}
                        rows={2}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: 7,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface)',
                          color: 'var(--color-text)',
                          fontSize: 13,
                          resize: 'vertical',
                        }}
                      />
                    </div>
                    {tgManagedError && <p className="text-red-600 text-xs">{tgManagedError}</p>}
                    <button
                      onClick={submitManagedRequest}
                      disabled={tgManagedSubmitting || !tgManagedDisplayName.trim() || !tgManagedUsername.trim()}
                      className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {tgManagedSubmitting ? 'Submitting…' : 'Submit request'}
                    </button>
                  </div>
                </div>
              )}

              {/* Managed request submitted — confirmation */}
              {tgManagedDone && !tgManagedRequest && (
                <div
                  className="mt-2 rounded-lg p-4 text-sm"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <p className="text-green-700 font-semibold mb-1">✓ Request submitted</p>
                  <p className="text-slate-600">
                    We&apos;ll create your bot and email you when it&apos;s ready — usually within one business day.
                  </p>
                </div>
              )}

              {/* Managed request — existing status */}
              {tgManagedRequest && (
                <div
                  className="mt-3 rounded-lg p-4 text-sm space-y-2"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <p className="font-medium text-slate-900">Custom bot request</p>
                  <p className="text-slate-600">
                    <span className="font-mono text-slate-700">@{tgManagedRequest.botUsername}</span>
                    {' · '}
                    <span
                      className={
                        tgManagedRequest.status === 'fulfilled'
                          ? 'text-green-700'
                          : tgManagedRequest.status === 'rejected'
                            ? 'text-red-600'
                            : 'text-amber-700'
                      }
                    >
                      {tgManagedRequest.status === 'pending'
                        ? '⏳ Pending'
                        : tgManagedRequest.status === 'fulfilled'
                          ? '✓ Ready'
                          : tgManagedRequest.status === 'rejected'
                            ? '✗ Rejected'
                            : 'Cancelled'}
                    </span>
                  </p>
                  {tgManagedRequest.adminNotes && (
                    <p className="text-slate-600 text-xs">Note from our team: {tgManagedRequest.adminNotes}</p>
                  )}
                  {tgManagedRequest.status === 'pending' && (
                    <button
                      onClick={cancelManagedRequest}
                      className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-700"
                    >
                      Cancel request
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Email */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4 flex-1">
              <PlatformDot id="email" />
              <div className="flex-1">
                <p className="font-semibold mb-0.5">Email</p>
                <p className="text-slate-600 text-sm">Send announcements to partner email addresses via your domain.</p>
                {emailConns.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {emailConns.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0" />
                        <span className="text-slate-700">{c.name}</span>
                        <span className="text-xs text-slate-500">DNS pending verification</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setEmailModal('setup')}
              className="shrink-0 primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
            >
              {emailConns.length > 0 ? 'Add domain' : 'Connect'}
            </button>
          </div>
        </div>

        {/* WhatsApp */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <PlatformDot id="whatsapp" />
              <div>
                <p className="font-semibold mb-0.5">WhatsApp</p>
                <p className="text-slate-600 text-sm">Send via WhatsApp Business API. Meta verification required.</p>
              </div>
            </div>
            <button
              onClick={() => {
                setWaModal(true);
                setWaStep(0);
              }}
              className="shrink-0 primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
            >
              Connect
            </button>
          </div>
        </div>
      </div>

      <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">More platforms</h2>
      <div className="space-y-3 mb-3">
        {/* Microsoft Teams */}
        <WebhookPlatformCard
          id="teams"
          name="Microsoft Teams"
          desc="Post to Teams channels via Microsoft Graph or incoming webhook."
          connections={teamsConns}
          onConnect={() => setTeamsModal(true)}
          onDisconnect={connectors.teams.disconnect}
          onRefresh={refreshConnections}
          oauthReconnectUrl={`${API_URL}/api/connectors/teams/oauth/start`}
        />
        {/* Google Chat */}
        <WebhookPlatformCard
          id="google_chat"
          name="Google Chat"
          desc="Send cards to Google Chat spaces via Google Chat API or webhook."
          connections={googleChatConns}
          onConnect={() => setGcModal(true)}
          onDisconnect={connectors.google_chat.disconnect}
          onRefresh={refreshConnections}
          oauthReconnectUrl={`${API_URL}/api/connectors/google-chat/oauth/start`}
        />
        {/* Mattermost */}
        <WebhookPlatformCard
          id="mattermost"
          notice={chatNotices['mattermost'] ?? ''}
          name="Mattermost"
          desc="Self-hosted Mattermost, with a bot account."
          connections={mattermostConns}
          onConnect={() => setSelfHostedModal('mattermost')}
          onDisconnect={(connId) =>
            disconnectWithNotice(
              'mattermost',
              connectors.mattermost.disconnect,
              () => selfHostedDisconnectNotice('mattermost'),
              connId,
            )
          }
          onNewSecret={async (connId) =>
            setNewSecret({
              platform: 'mattermost',
              secret: (await connectors.mattermost.newSecret(connId)).webhookSecret,
            })
          }
          onRefresh={refreshConnections}
        />
        {/* Rocket.Chat */}
        <WebhookPlatformCard
          id="rocketchat"
          notice={chatNotices['rocketchat'] ?? ''}
          name="Rocket.Chat"
          desc="Self-hosted Rocket.Chat, with a bot user."
          connections={rocketchatConns}
          onConnect={() => setSelfHostedModal('rocketchat')}
          onDisconnect={(connId) =>
            disconnectWithNotice(
              'rocketchat',
              connectors.rocketchat.disconnect,
              () => selfHostedDisconnectNotice('rocketchat'),
              connId,
            )
          }
          onNewSecret={async (connId) =>
            setNewSecret({
              platform: 'rocketchat',
              secret: (await connectors.rocketchat.newSecret(connId)).webhookSecret,
            })
          }
          onRefresh={refreshConnections}
        />
        {/* Line */}
        <WebhookPlatformCard
          id="line"
          name="Line"
          desc="Reach partners on Line via the Messaging API."
          connections={lineConns}
          onConnect={() => setLineModal(true)}
          onDisconnect={connectors.line.disconnect}
          onRefresh={refreshConnections}
        />
        {/* Viber */}
        <WebhookPlatformCard
          id="viber"
          notice={chatNotices['viber'] ?? ''}
          name="Viber"
          desc="Send via Viber Business Messages."
          connections={viberConns}
          onConnect={() => setViberModal(true)}
          onDisconnect={(connId) =>
            disconnectWithNotice('viber', connectors.viber.disconnect, viberDisconnectNotice, connId)
          }
          onRefresh={refreshConnections}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[{ id: 'sms', name: 'SMS', desc: 'Text message delivery via Twilio. US 10DLC registration included.' }].map(
          (p) => (
            <div
              key={p.id}
              className="rounded-xl p-4 flex items-start gap-3"
              style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', opacity: 0.7 }}
            >
              <PlatformDot id={p.id} size={28} />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm mb-0.5">{p.name}</p>
                <p className="text-slate-500 text-xs leading-relaxed">{p.desc}</p>
                <span
                  className="inline-block mt-2 text-xs px-2 py-0.5 rounded-full font-medium"
                  style={{ background: 'rgba(100,116,139,0.15)', color: '#64748B' }}
                >
                  Coming soon
                </span>
              </div>
            </div>
          ),
        )}
      </div>

      {/* Email setup modal */}
      {emailModal !== 'idle' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.7)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) resetEmailModal();
          }}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-lg"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              color: 'var(--color-text)',
            }}
          >
            <h2 className="text-lg font-bold mb-1">Connect Email</h2>

            {emailModal === 'setup' && (
              <>
                <p className="text-slate-600 text-sm mb-5">
                  Enter your sending domain. We'll generate DNS records to add deliverability.
                </p>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Sending domain</label>
                    <input
                      type="text"
                      value={emailDomain}
                      onChange={(e) => setEmailDomain(e.target.value)}
                      placeholder="updates.acmecorp.com"
                      className={inputCls}
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      Partners will see email from @{emailDomain || 'yourdomain.com'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Sender name</label>
                    <input
                      type="text"
                      value={emailFromName}
                      onChange={(e) => setEmailFromName(e.target.value)}
                      placeholder="Acme Corp Operations"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">From email address</label>
                    <input
                      type="email"
                      value={emailFromEmail}
                      onChange={(e) => setEmailFromEmail(e.target.value)}
                      placeholder={`ops@${emailDomain || 'yourdomain.com'}`}
                      className={inputCls}
                    />
                  </div>
                  {emailError && <p className="text-red-600 text-sm">{emailError}</p>}
                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={resetEmailModal}
                      className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={connectEmail}
                      disabled={emailConnecting || !emailDomain || !emailFromName || !emailFromEmail}
                      className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {emailConnecting ? 'Connecting…' : 'Next — get DNS records →'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {emailModal === 'dns' && (
              <>
                <p className="text-slate-600 text-sm mb-5">
                  Add these DNS records to <strong className="text-slate-900">{emailDomain}</strong>. Changes can take
                  up to 48 hours.
                </p>
                <div className="space-y-3 mb-5">
                  {emailDnsRecords.map((r, i) => (
                    <div
                      key={i}
                      className="rounded-lg p-3 text-xs"
                      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono font-bold"
                          style={{ background: 'rgba(200,64,0,0.15)', color: '#C84000' }}
                        >
                          {r.type}
                        </span>
                        <span className="font-mono text-slate-700">{r.name}</span>
                        <span className="ml-auto text-slate-500">{r.purpose}</span>
                      </div>
                      <p className="font-mono text-slate-600 break-all">{r.value}</p>
                    </div>
                  ))}
                </div>
                <div
                  className="rounded-lg px-3 py-2.5 text-xs text-amber-700 mb-5"
                  style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.2)' }}
                >
                  We'll check verification automatically. You can start using the domain once all records are detected.
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={resetEmailModal}
                    className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  >
                    Done for now
                  </button>
                  <button
                    onClick={async () => {
                      if (!emailConnId) return;
                      await connectors.email.verify(emailConnId).catch(() => {});
                      setEmailConns((prev) => [
                        ...prev,
                        {
                          id: emailConnId,
                          platform: 'email',
                          name: emailDomain,
                          displayName: emailDomain,
                          status: 'pending',
                          createdAt: new Date().toISOString(),
                        },
                      ]);
                      resetEmailModal();
                    }}
                    className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    Check DNS records
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {selfHostedModal && (
        <SelfHostedChatModal
          platform={selfHostedModal}
          onClose={() => setSelfHostedModal(null)}
          onConnected={refreshConnections}
        />
      )}

      {newSecret && (
        <NewSecretModal platform={newSecret.platform} secret={newSecret.secret} onClose={() => setNewSecret(null)} />
      )}

      {/* Teams admin consent success banner */}
      {teamsAdminConsent === 'done' && (
        <div
          className="mb-4 rounded-lg px-4 py-3 flex items-center gap-3"
          style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)' }}
        >
          <span style={{ color: '#22c55e' }}>✓</span>
          <p className="text-sm" style={{ color: '#22c55e' }}>
            Microsoft admin consent granted. You can now connect Teams channels.
          </p>
        </div>
      )}

      {/* Teams admin-consent-required error banner */}
      {oauthError === 'teams_admin_required' && (
        <div
          className="mb-4 rounded-lg px-4 py-3"
          style={{ background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.3)' }}
        >
          <p className="text-sm font-medium mb-1" style={{ color: '#B45309' }}>
            Microsoft IT admin approval required
          </p>
          <p className="text-xs text-slate-600 mb-3">
            Your Azure AD tenant requires an administrator to grant consent before users can connect third-party apps.
            Share the link below with your IT admin.
          </p>
          <button
            onClick={async () => {
              const r = await fetch(`${API_URL}/api/connectors/teams/admin-consent-url`, { credentials: 'include' });
              if (r.ok) {
                const { url } = (await r.json()) as { url: string };
                navigator.clipboard
                  .writeText(url)
                  .then(() => alert('Admin consent URL copied to clipboard.'))
                  .catch(() => {});
              }
            }}
            className="text-xs font-medium px-3 py-1.5 rounded-lg"
            style={{ background: 'rgba(251,191,36,0.2)', color: '#B45309' }}
          >
            Copy admin consent URL
          </button>
          <p className="text-xs text-slate-500 mt-3">
            In the meantime, you can connect via incoming webhook below, or use{' '}
            <strong className="text-slate-600">Telegram or Slack</strong> which don't require IT approval.
          </p>
        </div>
      )}

      {/* Teams connect modal */}
      {teamsModal && (
        <ConnectModal title="Connect Microsoft Teams" onClose={() => setTeamsModal(false)}>
          {/* OAuth option — recommended */}
          <div
            className="mb-5 rounded-lg p-4"
            style={{ background: 'rgba(98,100,167,0.12)', border: '1px solid rgba(98,100,167,0.3)' }}
          >
            <p className="text-sm font-medium text-slate-900 mb-1">Connect with Microsoft (Recommended)</p>
            <p className="text-xs text-slate-600 mb-2">
              Sign in with your Microsoft account and pick the exact channel to connect. No webhook setup required.
            </p>
            <p className="text-xs mb-3" style={{ color: '#B45309' }}>
              Note: If your Azure AD tenant requires admin consent, you may need to ask your IT admin to approve the app
              first.
            </p>
            <a
              href={`${process.env['NEXT_PUBLIC_API_URL'] ?? ''}/api/connectors/teams/oauth/start`}
              className="inline-flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-lg"
              style={{ background: '#6264A7', color: '#fff' }}
            >
              Sign in with Microsoft
            </a>
          </div>
          {/* Cross-tenant notice */}
          <div
            className="mb-5 rounded-lg px-3 py-2"
            style={{ background: 'rgba(100,116,139,0.1)', border: '1px solid var(--color-border)' }}
          >
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              <strong className="text-slate-900">Cross-tenant channels require Teams Premium.</strong> You can only
              connect channels within your own Azure AD tenant without Teams Premium. If your partners are on a
              different tenant, use the webhook option below or connect via a shared channel (Teams Premium required).
            </p>
          </div>
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full" style={{ borderTop: '1px solid var(--color-border)' }} />
            </div>
            <div className="relative flex justify-center">
              <span
                className="px-3 text-xs"
                style={{ color: 'var(--color-text-secondary)', background: 'var(--color-surface)' }}
              >
                or connect via webhook
              </span>
            </div>
          </div>
          <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
            Add an Incoming Webhook connector to a Teams channel under{' '}
            <strong className="text-slate-900">channel settings → Connectors → Incoming Webhook</strong>, then paste the
            URL here.
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Incoming notification URL
              </label>
              <input
                type="url"
                value={teamsWebhookUrl}
                onChange={(e) => setTeamsWebhookUrl(e.target.value)}
                placeholder="https://outlook.office.com/webhook/..."
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Channel name (for your reference)
              </label>
              <input
                type="text"
                value={teamsChannelName}
                onChange={(e) => setTeamsChannelName(e.target.value)}
                placeholder="e.g. Partner Ops"
                className={inputCls}
              />
            </div>
            <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
            {teamsError && <p className="text-red-600 text-sm">{teamsError}</p>}
            <ModalActions
              onCancel={() => setTeamsModal(false)}
              onConfirm={connectTeams}
              loading={teamsConnecting}
              disabled={!teamsWebhookUrl || !teamsChannelName || audienceNames.length === 0}
            />
          </div>
        </ConnectModal>
      )}

      {/* Google Chat connect modal */}
      {gcModal && (
        <ConnectModal title="Connect Google Chat" onClose={() => setGcModal(false)}>
          {/* Business Plus prerequisite notice */}
          <div
            className="mb-5 rounded-lg px-3 py-2"
            style={{ background: 'rgba(66,133,244,0.1)', border: '1px solid rgba(66,133,244,0.3)' }}
          >
            <p className="text-xs" style={{ color: 'rgba(147,197,253,1)' }}>
              <strong>Google Workspace Business Plus or higher required</strong> to invite external guests to Chat
              spaces. If your partners are on different Workspace domains, they need to be added as external guests —
              which requires Business Plus. For partners outside Google Workspace entirely, the webhook option works
              without restrictions.
            </p>
          </div>
          {/* OAuth option — recommended */}
          <div
            className="mb-5 rounded-lg p-4"
            style={{ background: 'rgba(0,120,212,0.12)', border: '1px solid rgba(0,120,212,0.3)' }}
          >
            <p className="text-sm font-medium text-slate-900 mb-1">Connect with Google (Recommended)</p>
            <p className="text-xs mb-3" style={{ color: 'var(--color-text-secondary)' }}>
              Sign in with your Google Workspace account and pick the exact Chat space to connect. Requires your Google
              Workspace admin to allow third-party app access.
            </p>
            <a
              href={`${process.env['NEXT_PUBLIC_API_URL'] ?? ''}/api/connectors/google-chat/oauth/start`}
              className="inline-flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-lg"
              style={{ background: '#4285F4', color: '#fff' }}
            >
              Sign in with Google
            </a>
          </div>
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full" style={{ borderTop: '1px solid var(--color-border)' }} />
            </div>
            <div className="relative flex justify-center">
              <span
                className="px-3 text-xs"
                style={{ color: 'var(--color-text-secondary)', background: 'var(--color-surface)' }}
              >
                or connect via webhook
              </span>
            </div>
          </div>
          <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
            Open your Google Chat space, click the space name →{' '}
            <strong className="text-slate-900">Manage webhooks</strong>, create a webhook, and paste the URL here.
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Incoming notification URL</label>
              <input
                type="url"
                value={gcWebhookUrl}
                onChange={(e) => setGcWebhookUrl(e.target.value)}
                placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=..."
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Space name (for your reference)</label>
              <input
                type="text"
                value={gcSpaceName}
                onChange={(e) => setGcSpaceName(e.target.value)}
                placeholder="e.g. Partner Ops Space"
                className={inputCls}
              />
            </div>
            <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
            {gcError && <p className="text-red-600 text-sm">{gcError}</p>}
            <ModalActions
              onCancel={() => setGcModal(false)}
              onConfirm={connectGoogleChat}
              loading={gcConnecting}
              disabled={!gcWebhookUrl || !gcSpaceName || audienceNames.length === 0}
            />
          </div>
        </ConnectModal>
      )}

      {/* Line connect modal */}
      {lineModal && (
        <ConnectModal title="Connect Line" onClose={() => setLineModal(false)}>
          <p className="text-slate-600 text-sm mb-5">
            Open the <strong className="text-slate-900">Line Developer Console → Messaging API</strong> and copy your
            channel access key. Your Chat ID is the group or room ID where messages will be sent.
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Channel access key</label>
              <input
                type="password"
                value={lineToken}
                onChange={(e) => setLineToken(e.target.value)}
                placeholder="Long-lived channel access key"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Channel name (for your reference)
              </label>
              <input
                type="text"
                value={lineChannelName}
                onChange={(e) => setLineChannelName(e.target.value)}
                placeholder="e.g. Partner Bot"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Group / Room Chat ID</label>
              <input
                type="text"
                value={lineChatId}
                onChange={(e) => setLineChatId(e.target.value)}
                placeholder="C..."
                className={inputCls}
              />
              <p className="text-xs text-slate-500 mt-1">
                Found in the Line Developer Console under your channel's group or room settings.
              </p>
            </div>
            <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
            {lineError && <p className="text-red-600 text-sm">{lineError}</p>}
            <ModalActions
              onCancel={() => setLineModal(false)}
              onConfirm={connectLine}
              loading={lineConnecting}
              disabled={!lineToken || !lineChannelName || !lineChatId || audienceNames.length === 0}
            />
          </div>
        </ConnectModal>
      )}

      {/* Viber connect modal */}
      {viberModal && (
        <ConnectModal title="Connect Viber" onClose={() => setViberModal(false)}>
          <p className="text-slate-600 text-sm mb-5">
            Open the <strong className="text-slate-900">Viber Developer Dashboard → My bots</strong> and copy your bot
            authentication key. We'll finish the setup automatically when you connect.
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Bot authentication key</label>
              <input
                type="password"
                value={viberToken}
                onChange={(e) => setViberToken(e.target.value)}
                placeholder="Viber bot authentication key"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Bot name</label>
              <input
                type="text"
                value={viberBotName}
                onChange={(e) => setViberBotName(e.target.value)}
                placeholder="e.g. Partner Updates Bot"
                className={inputCls}
              />
            </div>
            {viberError && <p className="text-red-600 text-sm">{viberError}</p>}
            <ModalActions
              onCancel={() => setViberModal(false)}
              onConfirm={connectViber}
              loading={viberConnecting}
              disabled={!viberToken || !viberBotName}
            />
          </div>
        </ConnectModal>
      )}

      {/* WhatsApp setup modal */}
      {waModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.7)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setWaModal(false);
          }}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-lg"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              color: 'var(--color-text)',
            }}
          >
            <h2 className="text-lg font-bold mb-1">{waStep === 0 ? 'WhatsApp — how it works' : 'Connect WhatsApp'}</h2>

            {waStep === 0 && (
              <>
                <p className="text-slate-600 text-sm mb-4">
                  Before connecting, there&apos;s one important difference between WhatsApp and Telegram or Discord.
                </p>
                <div
                  className="rounded-xl p-4 mb-5"
                  style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)' }}
                >
                  <p className="text-sm font-semibold text-amber-700 mb-2">
                    ⚠ WhatsApp Business API sends as a broadcast, not a group chat
                  </p>
                  <p className="text-xs text-slate-700 mb-2">
                    Each partner receives your message <strong>privately</strong> — they cannot see other recipients and
                    cannot reply to each other. This is great for announcements and confirmations, but not for
                    discussion threads.
                  </p>
                  <p className="text-xs text-slate-700">
                    <strong>Need group discussion?</strong> Telegram is a better fit — partners see each other and can
                    reply in the same channel.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setWaModal(false)}
                    className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setWaStep(1)}
                    className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    I understand — Connect WhatsApp →
                  </button>
                </div>
              </>
            )}

            {waStep === 1 && (
              <>
                <p className="text-slate-600 text-sm mb-5">
                  WhatsApp Business API via Twilio. You&apos;ll need a Twilio account with WhatsApp enabled.
                </p>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Twilio Account SID</label>
                    <input
                      type="text"
                      value={waSid}
                      onChange={(e) => setWaSid(e.target.value)}
                      placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Twilio Auth Token</label>
                    <input
                      type="password"
                      value={waToken}
                      onChange={(e) => setWaToken(e.target.value)}
                      placeholder="••••••••••••••••••••"
                      className={inputCls}
                    />
                  </div>
                  <div
                    className="rounded-lg px-3 py-2.5 text-xs text-slate-600"
                    style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                  >
                    <p className="font-medium text-slate-700 mb-1">Virtual WhatsApp number included</p>
                    <p>
                      We'll provision a dedicated WhatsApp number via Twilio for $2/mo. Your partners will see your
                      organisation name, not "ChannelOps".
                    </p>
                  </div>
                  {waError && <p className="text-red-600 text-sm">{waError}</p>}
                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setWaStep(0)}
                      className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    >
                      ← Back
                    </button>
                    <button
                      onClick={async () => {
                        setWaConnecting(true);
                        setWaError('');
                        try {
                          await connectWhatsApp(waSid, waToken);
                          setWaStep(2);
                        } catch (err) {
                          setWaError(err instanceof Error ? err.message : 'Connection failed');
                        } finally {
                          setWaConnecting(false);
                        }
                      }}
                      disabled={waConnecting || !waSid || !waToken}
                      className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {waConnecting ? 'Connecting…' : 'Next →'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {waStep === 2 && (
              <>
                <p className="text-slate-600 text-sm mb-5">
                  Meta Business verification is required before sending. This typically takes 1–3 days.
                </p>
                <div
                  className="rounded-lg p-4 mb-5"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-2 h-2 rounded-full bg-yellow-400 shrink-0" />
                    <span className="text-sm text-slate-700">Meta Business verification — Pending</span>
                  </div>
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                    <span className="text-sm text-slate-500">WhatsApp number provisioning — Waiting</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                    <span className="text-sm text-slate-500">First message template approved — Waiting</span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mb-5">
                  While you wait, connect Telegram or Discord to start sending immediately.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setWaStep(1)}
                    className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  >
                    ← Back
                  </button>
                  <button
                    onClick={() => setWaModal(false)}
                    className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    Save & check status later
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {discordSyncFor && (
        <DiscordSyncModal
          onClose={() => setDiscordSyncFor(null)}
          onSync={(names) => {
            const id = discordSyncFor;
            setDiscordSyncFor(null);
            void handleSync('discord', id, names);
          }}
        />
      )}

      {/* Slack channel picker modal — shown after OAuth callback */}
      {slackPickerConn && (
        <div
          role="dialog"
          aria-label="Select channels to import"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--overlay-dim)',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              borderRadius: 16,
              width: '100%',
              maxWidth: 480,
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '20px 24px 16px',
                borderBottom: '1px solid var(--surface-border)',
              }}
            >
              <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>Select channels to import</h3>
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                Only the channels you select will be imported.
              </p>
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                Don&apos;t see a private or shared channel? In Slack, open the channel, go to Agents and apps and add
                ChannelOps, then choose channels again.
              </p>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 24px' }}>
              {slackPickerLoading ? (
                <p style={{ color: 'var(--color-text-secondary)', fontSize: 13, padding: '16px 0' }}>
                  Loading channels…
                </p>
              ) : slackPickerMsg && slackPickerChannels.length === 0 ? (
                <p style={{ color: 'var(--color-error)', fontSize: 13, padding: '16px 0' }}>{slackPickerMsg}</p>
              ) : slackPickerChannels.length === 0 ? (
                <p style={{ color: 'var(--color-text-secondary)', fontSize: 13, padding: '16px 0' }}>
                  No channels found in this workspace.
                </p>
              ) : (
                slackPickerChannels.map((ch) => (
                  <label
                    key={ch.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 0',
                      cursor: 'pointer',
                      borderBottom: '1px solid var(--color-border)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={slackPickerSelected.has(ch.id)}
                      onChange={(e) => {
                        setSlackPickerSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(ch.id);
                          else next.delete(ch.id);
                          return next;
                        });
                      }}
                    />
                    <span style={{ fontSize: 13, flex: 1 }}>#{ch.name}</span>
                    {ch.is_private && <span style={{ fontSize: 11, color: '#94A3B8' }}>private</span>}
                    {ch.is_ext_shared && (
                      <span
                        style={{
                          fontSize: 11,
                          color: '#B45309',
                          background: 'rgba(245,158,11,0.1)',
                          padding: '1px 6px',
                          borderRadius: 4,
                        }}
                      >
                        Shared with another company
                      </span>
                    )}
                  </label>
                ))
              )}
            </div>
            {slackPickerChannels.length > 0 && (
              <div style={{ padding: '12px 24px 0', borderTop: '1px solid var(--surface-border)' }}>
                <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
              </div>
            )}
            <div
              style={{
                padding: '16px 24px',
                borderTop: slackPickerChannels.length > 0 ? 'none' : '1px solid var(--surface-border)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 12,
              }}
            >
              {(slackPickerLoading || slackPickerChannels.length > 0) && (
                <button
                  disabled={slackPickerImporting || slackPickerSelected.size === 0 || audienceNames.length === 0}
                  onClick={async () => {
                    setSlackPickerImporting(true);
                    setSlackPickerMsg('');
                    try {
                      const res = await fetch(
                        `${API_URL}/api/connectors/slack/connections/${slackPickerConn}/channels`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ channelIds: [...slackPickerSelected], audiences: audienceNames }),
                        },
                      );
                      const data = (await res.json()) as { imported?: number; skipped?: number; error?: string };
                      if (data.error) {
                        setSlackPickerMsg(data.error);
                      } else {
                        closeSlackPicker();
                      }
                    } catch (err) {
                      setSlackPickerMsg(err instanceof Error ? err.message : 'Import failed');
                    } finally {
                      setSlackPickerImporting(false);
                    }
                  }}
                  className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {slackPickerImporting
                    ? 'Importing…'
                    : `Import ${slackPickerSelected.size} channel${slackPickerSelected.size === 1 ? '' : 's'}`}
                </button>
              )}
              <button
                onClick={closeSlackPicker}
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: 13,
                  color: 'var(--color-text-secondary)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {slackPickerChannels.length === 0 && !slackPickerLoading ? 'Close' : 'Skip for now'}
              </button>
              {slackPickerChannels.some((c) => c.is_ext_shared && slackPickerSelected.has(c.id)) && (
                <span style={{ fontSize: 12, color: '#B45309', flexBasis: '100%' }}>
                  People from another company can read what you send to shared channels.
                </span>
              )}
              {slackPickerMsg && slackPickerChannels.length > 0 && (
                <span style={{ fontSize: 12, color: 'var(--color-error)', flexBasis: '100%' }}>{slackPickerMsg}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ConnectModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="rounded-2xl p-6 w-full max-w-lg"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--color-text)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-900 transition-colors text-xl leading-none"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ModalActions({
  onCancel,
  onConfirm,
  loading,
  disabled,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  loading: boolean;
  disabled: boolean;
}) {
  return (
    <div className="flex gap-3 pt-2">
      <button
        onClick={onCancel}
        className="flex-1 py-2 rounded-lg text-sm text-slate-600 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
      >
        Cancel
      </button>
      <button
        onClick={onConfirm}
        disabled={loading || disabled}
        className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
      >
        {loading ? 'Connecting…' : 'Connect'}
      </button>
    </div>
  );
}

type DisconnectFn = (id: string) => Promise<{ ok: boolean }>;

type WebhookPlatformCardProps = {
  id: string;
  name: string;
  desc: string;
  connections: Connection[];
  onConnect: () => void;
  onDisconnect: DisconnectFn;
  onNewSecret?: (id: string) => Promise<void>;
  notice?: string;
  onRefresh: () => void;
  oauthReconnectUrl?: string;
};

function WebhookPlatformCard({
  id,
  name,
  desc,
  connections,
  onConnect,
  onDisconnect,
  onNewSecret,
  notice,
  onRefresh,
  oauthReconnectUrl,
}: WebhookPlatformCardProps) {
  const [secretBusy, setSecretBusy] = React.useState<string | null>(null);
  const [secretError, setSecretError] = React.useState('');
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [disconnecting, setDisconnecting] = React.useState<string | null>(null);

  async function handleNewSecret(connId: string) {
    if (!onNewSecret) return;
    setSecretBusy(connId);
    setSecretError('');
    try {
      await onNewSecret(connId);
    } catch (err) {
      setSecretError(err instanceof Error ? err.message : 'We could not make a new secret. Try again.');
    } finally {
      setSecretBusy(null);
    }
  }

  async function handleDisconnect(connId: string) {
    setDisconnecting(connId);
    try {
      await onDisconnect(connId);
      onRefresh();
    } catch {
      // silently ignore; refresh will show current state
    } finally {
      setDisconnecting(null);
      setConfirmId(null);
    }
  }

  return (
    <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <PlatformDot id={id} />
          <div>
            <p className="font-semibold mb-0.5">{name}</p>
            <p className="text-slate-600 text-sm">{desc}</p>
          </div>
        </div>
        <button
          onClick={onConnect}
          className="shrink-0 primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
        >
          {connections.length > 0 ? 'Add another' : 'Connect'}
        </button>
      </div>
      {connections.length > 0 && (
        <div className="mt-4 space-y-2">
          {connections.map((conn) => (
            <div
              key={conn.id}
              className="flex items-center gap-3 text-sm"
              style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '0.75rem' }}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${conn.status === 'revoked' ? 'bg-red-400' : 'bg-green-400'}`}
              />
              <span className="text-slate-700 flex-1">{conn.displayName ?? conn.name}</span>
              {conn.status === 'revoked' && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full font-medium"
                  style={{ background: 'rgba(239,68,68,0.15)', color: 'var(--color-error)' }}
                >
                  Token revoked
                </span>
              )}
              {conn.status === 'revoked' && oauthReconnectUrl && (
                <a
                  href={oauthReconnectUrl}
                  className="text-xs font-medium hover:underline"
                  style={{ color: '#C84000' }}
                >
                  Reconnect →
                </a>
              )}
              {onNewSecret && (
                <NewSecretButton
                  revoked={conn.status === 'revoked'}
                  busy={secretBusy === conn.id}
                  onClick={() => handleNewSecret(conn.id)}
                />
              )}
              {confirmId === conn.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600">Disconnect?</span>
                  <button
                    onClick={() => handleDisconnect(conn.id)}
                    disabled={disconnecting === conn.id}
                    className="text-xs px-2 py-1 rounded text-red-600 border border-red-400/30 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                  >
                    {disconnecting === conn.id ? 'Removing…' : 'Yes'}
                  </button>
                  <button
                    onClick={() => setConfirmId(null)}
                    className="text-xs px-2 py-1 rounded text-slate-500 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmId(conn.id)}
                  className="text-xs px-2.5 py-1 rounded border border-red-300 text-red-700 hover:bg-red-50 transition-colors"
                >
                  Disconnect
                </button>
              )}
            </div>
          ))}
          {secretError && <p className="text-xs text-red-600">{secretError}</p>}
        </div>
      )}
      <p className="text-xs text-slate-600 mt-3" role="status">
        {notice}
      </p>
    </div>
  );
}

function PlatformDot({ id, size = 32 }: { id: string; size?: number }) {
  return (
    <div
      className="shrink-0 flex items-center justify-center rounded-lg text-white font-bold"
      style={{
        width: size,
        height: size,
        background: PLATFORM_COLOR[id] ?? '#6B7280',
        fontSize: size * 0.38,
      }}
    >
      {PLATFORM_ICON[id] ?? id[0]?.toUpperCase()}
    </div>
  );
}

type PlatformCardProps = {
  id: string;
  name: string;
  desc: string;
  connections: Connection[];
  connectHref: string;
  onSync: (id: string) => void;
  syncing: string | null;
  syncLabel?: string;
  removeChannel?: (connectionId: string, channelId: string) => Promise<string>;
  syncMsg: Record<string, string>;
  scopeChecks?: Record<string, { reauth: SlackReauth | null }>;
  onDisconnect?: (id: string) => Promise<unknown>;
};

function DisconnectControl({
  onDisconnect,
  connectionId,
}: {
  onDisconnect: (id: string) => Promise<unknown>;
  connectionId: string;
}) {
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onDisconnect(connectionId);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        className="text-xs px-2.5 py-1 rounded border border-red-300 text-red-700 hover:bg-red-50 transition-colors"
      >
        Disconnect
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className="text-xs text-slate-600">Disconnect?</span>
      <button
        onClick={confirm}
        disabled={busy}
        className="text-xs px-2 py-1 rounded text-red-600 border border-red-400/30 hover:bg-red-500/10 transition-colors disabled:opacity-40"
      >
        {busy ? 'Removing…' : 'Yes'}
      </button>
      <button
        onClick={() => setConfirming(false)}
        className="text-xs px-2 py-1 rounded text-slate-500 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors"
      >
        Cancel
      </button>
    </span>
  );
}

type SlackReauth = 'uploads' | 'monitoring' | 'uploads,monitoring';

const SLACK_REAUTH_TEXT: Record<SlackReauth, string> = {
  uploads: 'Attachments and joining public channels need extra permissions',
  monitoring: 'Monitoring needs extra permissions',
  'uploads,monitoring': 'Attachments, joining public channels and monitoring need extra permissions',
};

function slackReauthNeeded(d: { hasMonitoring: boolean; hasUploads: boolean }): SlackReauth | null {
  if (!d.hasUploads) return d.hasMonitoring ? 'uploads' : 'uploads,monitoring';
  return d.hasMonitoring ? null : 'monitoring';
}

function PlatformCard({
  id,
  name,
  desc,
  connections,
  connectHref,
  onSync,
  syncing,
  syncLabel,
  removeChannel,
  syncMsg,
  scopeChecks,
  onDisconnect,
}: PlatformCardProps) {
  return (
    <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <PlatformDot id={id} />
          <div>
            <p className="font-semibold mb-0.5">{name}</p>
            <p className="text-slate-600 text-sm">{desc}</p>
          </div>
        </div>
        <a href={connectHref} className="shrink-0 primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white">
          {connections.length > 0 ? 'Add another' : 'Connect'}
        </a>
      </div>
      {connections.length > 0 && (
        <div className="mt-4 space-y-2">
          {connections.map((conn) => {
            const reauth = scopeChecks?.[conn.id]?.reauth;
            return (
              <div key={conn.id} style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '0.75rem' }}>
                <div className="flex items-center gap-3 text-sm">
                  {conn.status === 'revoked' ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 shrink-0" />
                  )}
                  <span className="text-slate-700 flex-1">{conn.displayName ?? conn.name}</span>
                  {conn.status === 'revoked' && (
                    <span
                      className="text-xs text-red-600 font-medium px-1.5 py-0.5 rounded"
                      style={{ background: 'rgba(248,113,113,0.12)' }}
                    >
                      Token revoked
                    </span>
                  )}
                  {syncMsg[conn.id] && <span className="text-xs text-slate-500">{syncMsg[conn.id]}</span>}
                  {conn.status === 'revoked' ? (
                    <a
                      href={connectHref}
                      className="text-xs text-orange-700 hover:text-orange-900 transition-colors font-medium"
                    >
                      Reconnect →
                    </a>
                  ) : (
                    <button
                      onClick={() => onSync(conn.id)}
                      disabled={syncing === conn.id}
                      className="text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
                    >
                      {syncing === conn.id ? 'Syncing…' : (syncLabel ?? 'Sync channels')}
                    </button>
                  )}
                  {onDisconnect && <DisconnectControl onDisconnect={onDisconnect} connectionId={conn.id} />}
                </div>
                {reauth && conn.status !== 'revoked' && (
                  <div
                    style={{
                      fontSize: 12,
                      color: '#B45309',
                      marginTop: 6,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    ⚠ {SLACK_REAUTH_TEXT[reauth]}
                    <button
                      style={{
                        color: '#C84000',
                        fontWeight: 600,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        fontSize: 12,
                      }}
                      onClick={async () => {
                        const res = await fetch(
                          `${API_URL}/api/connectors/slack/connections/${conn.id}/reauth?feature=${reauth}`,
                          { credentials: 'include' },
                        );
                        const d = (await res.json()) as { url?: string };
                        if (d.url) window.location.href = d.url;
                      }}
                    >
                      Re-authorize →
                    </button>
                  </div>
                )}
                {conn.channels && (
                  <ConnectionChannels
                    channels={conn.channels}
                    emptyHint={`No channels yet. Use ${syncLabel ?? 'Sync channels'}.`}
                    {...(removeChannel && { onRemove: (channelId: string) => removeChannel(conn.id, channelId) })}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
