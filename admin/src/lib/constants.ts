export const FLAG_LABELS: Record<string, string> = {
  saml_sso: 'SAML SSO',
  scim_provisioning: 'SCIM Provisioning',
  white_label: 'White-label dashboard',
  byok_anthropic: 'Bring your own AI key',
  agent_auto_approve: 'Auto-pilot auto-approve',
  mcp_server: 'Developer API (MCP)',
  custom_email_domain: 'Custom email domain',
};

export function flagLabel(flag: string): string {
  return FLAG_LABELS[flag] ?? flag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
