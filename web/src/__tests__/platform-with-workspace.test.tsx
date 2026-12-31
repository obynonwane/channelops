import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlatformWithWorkspace } from '../components/PlatformWithWorkspace';

describe('PlatformWithWorkspace', () => {
  it('shows the Slack workspace under the platform', () => {
    render(<PlatformWithWorkspace platform="slack" workspaceName="Acme Workspace" />);
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Acme Workspace')).toBeTruthy();
  });

  it('shows the Discord server under the platform', () => {
    render(<PlatformWithWorkspace platform="discord" workspaceName="Test Server" />);
    expect(screen.getByText('Discord')).toBeTruthy();
    expect(screen.getByText('Test Server')).toBeTruthy();
  });

  it('shows only the platform when there is no name, or the connection name is not a workspace name', () => {
    render(
      <>
        <p>
          <PlatformWithWorkspace platform="slack" workspaceName={null} />
        </p>
        <p>
          <PlatformWithWorkspace platform="telegram" workspaceName="@my_bot" />
        </p>
        <p>
          <PlatformWithWorkspace platform="teams" workspaceName="General" />
        </p>
      </>,
    );
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Telegram')).toBeTruthy();
    expect(screen.queryByText('@my_bot')).toBeNull();
    expect(screen.queryByText('General')).toBeNull();
  });
});
