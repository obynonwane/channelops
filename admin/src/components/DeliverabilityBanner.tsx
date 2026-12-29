'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

/** A line across the top while any organisation has an open email alert. */
export function DeliverabilityBanner() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    adminFetch<{ openAlertCount: number }>('/admin/deliverability')
      .then((d) => setCount(d.openAlertCount))
      .catch(() => setCount(0));
  }, []);
  if (count === 0) return null;
  return (
    <a
      href="/deliverability"
      style={{
        display: 'block',
        padding: '8px 16px',
        background: '#FEF3C7',
        color: '#92400E',
        fontSize: 13,
        fontWeight: 600,
        textDecoration: 'none',
      }}
    >
      {count === 1 ? '1 email alert is open' : `${count} email alerts are open`}. Look at email deliverability.
    </a>
  );
}
