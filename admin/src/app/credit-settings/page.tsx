'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Note, PageHead } from '@/components/ui';
import { BillingSection } from './billing-section';
import { CreditTypesSection } from './credit-types-section';
import { OrgSection } from './org-section';
import { PacksSection } from './packs-section';
import { RatesSection } from './rates-section';
import { errorText, type Settings } from './shared';

export default function CreditSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSettings(await adminFetch<Settings>('/admin/credit-settings'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    void load();
  }, [load]);

  return (
    <div className="ui-page">
      <PageHead title="Price and credits">
        The seat price, the free credits each seat gets, what a message costs and the packs on sale. Changes take effect
        on the next use, with no restart. Every change is recorded in the audit log.
        {!superAdmin && ' Only a super admin can change these.'}
      </PageHead>
      {error && <Note message={{ ok: false, text: error }} />}
      {settings && (
        <fieldset disabled={!superAdmin} style={{ border: 'none', padding: 0, margin: 0 }}>
          <BillingSection key={JSON.stringify(settings.billing)} billing={settings.billing} onDone={load} />
          <CreditTypesSection types={settings.creditTypes} onDone={load} />
          <RatesSection rates={settings.rates} onDone={load} />
          <PacksSection packs={settings.packs} onDone={load} />
          <OrgSection onDone={load} />
        </fieldset>
      )}
    </div>
  );
}
