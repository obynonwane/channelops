import { SlackInstallStatus } from '../../components/SlackInstallStatus';

type Search = { status?: string; workspace?: string };

export default async function SlackInstallDonePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { status, workspace: rawWorkspace } = await searchParams;
  const workspace = rawWorkspace?.replace(/[^\p{L}\p{N} ._&'-]/gu, '').slice(0, 60);
  if (status === 'done') {
    return (
      <SlackInstallStatus tone="done" title="Slack is connected">
        <p>ChannelOps is now connected to {workspace ? <strong>{workspace}</strong> : 'your Slack workspace'}.</p>
        <p>You can close this tab. The person who sent you the link can take it from here.</p>
      </SlackInstallStatus>
    );
  }
  if (status === 'expired') {
    return (
      <SlackInstallStatus tone="problem" title="This link no longer works">
        <p>It has already been used, was cancelled, or is older than 7 days.</p>
        <p>Ask the person who sent it to make a new one.</p>
      </SlackInstallStatus>
    );
  }
  return (
    <SlackInstallStatus tone="problem" title="We could not connect Slack">
      <p>Slack did not finish the install. You may have chosen not to allow it.</p>
      <p>Open the link again to try once more, or ask the person who sent it for a new one.</p>
    </SlackInstallStatus>
  );
}
