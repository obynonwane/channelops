'use client';

import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { SidebarNav } from './SidebarNav';
import { Toaster } from './Toaster';
import { TrialBanner } from './TrialBanner';
import { WelcomeTour } from './WelcomeTour';

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Close sidebar on resize to desktop
  useEffect(() => {
    function onResize() {
      if (window.innerWidth >= 768) setSidebarOpen(false);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const close = useCallback(() => setSidebarOpen(false), []);
  const openOnPhone = useCallback(() => {
    if (window.innerWidth < 768) setSidebarOpen(true);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: 'var(--color-bg)' }}>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          onClick={close}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 30,
            background: 'rgba(0,0,0,0.45)',
          }}
        />
      )}

      {/* Sidebar — desktop: static in flow */}
      <div className="hidden md:flex h-full shrink-0">
        <SidebarNav />
      </div>

      {/* Mobile sidebar */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          zIndex: 40,
          transform: sidebarOpen ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 220ms ease',
          willChange: 'transform',
        }}
        className="block md:hidden"
      >
        <SidebarNav onClose={close} />
      </div>

      <WelcomeTour onOpenSidebar={openOnPhone} onCloseSidebar={close} />

      {/* Main content */}
      <main className="flex-1 overflow-y-auto min-w-0">
        <TrialBanner />
        {/* Mobile top bar */}
        <div
          className="flex md:hidden items-center gap-3 px-4 h-12 shrink-0 border-b sticky top-0 z-20"
          style={{
            background: '#0C0D10',
            borderColor: 'rgba(255,255,255,0.07)',
          }}
        >
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 34,
              height: 34,
              borderRadius: 6,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.7)',
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            >
              <path d="M2 4.5h14M2 9h14M2 13.5h14" />
            </svg>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 20,
                height: 20,
                borderRadius: 4,
                background: 'var(--color-brand)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 12 12"
                fill="none"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M1 3h10M1 6h7M1 9h4" />
              </svg>
            </div>
            <span style={{ fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>Sako</span>
          </div>
        </div>

        <div className="md:py-0">{children}</div>
      </main>

      <Toaster />
    </div>
  );
}
