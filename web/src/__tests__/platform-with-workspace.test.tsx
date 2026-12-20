import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlatformWithWorkspace } from '../components/PlatformWithWorkspace';

describe('PlatformWithWorkspace', () => {
  it('shows the Slack workspace under the platform', () => {
    render(<PlatformWithWorkspace platform="slack" workspaceName="Acme Workspace" />);
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Acme Workspace')).toBeTruthy();
  });

  it('shows the Discord server and the Teams team too', () => {
    render(
      <>
        <PlatformWithWorkspace platform="discord" workspaceName="Builders" />
        <PlatformWithWorkspace platform="teams" workspaceName="Contoso" />
      </>,
    );
    expect(screen.getByText('Builders')).toBeTruthy();
    expect(screen.getByText('Contoso')).toBeTruthy();
  });

  it('shows only the platform when there is no name, or the platform has no workspaces', () => {
    render(
      <>
        <p>
          <PlatformWithWorkspace platform="slack" workspaceName={null} />
        </p>
        <p>
          <PlatformWithWorkspace platform="telegram" workspaceName="@my_bot" />
        </p>
      </>,
    );
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Telegram')).toBeTruthy();
    expect(screen.queryByText('@my_bot')).toBeNull();
  });
});
