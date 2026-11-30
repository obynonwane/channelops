'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

/* ─── Brand tokens ──────────────────────────────────────────────────────── */
const BG = '#F7F6F3';
const SURFACE = '#FFFFFF';
const SURFACE_SUB = '#F0EEE9';
const BORDER = '#E0DDD7';
const BORDER_STR = '#C8C4BE';
const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const TEXT_SUB = '#6B6560';
const TEXT_DIS = '#A09A93';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';
const SUCCESS = '#15803D';
const SUCCESS_L = '#DCFCE7';
const WARNING = '#B45309';
const WARNING_L = '#FEF3C7';
const COPPER = '#D4700A';

const FRAUNCES = "'Fraunces', Georgia, serif";
const INTER = "'Inter', system-ui, sans-serif";

/* ─── Nav CSS ───────────────────────────────────────────────────────────── */
const NAV_CSS = `
@media (prefers-reduced-motion:reduce){
  * { transition-duration:0.01ms!important; animation-duration:0.01ms!important }
}

:focus-visible { outline:2px solid ${ACCENT}; outline-offset:2px; }
:focus:not(:focus-visible) { outline:none; }

.site-nav {
  position:fixed; top:0; left:0; right:0; z-index:100;
  height:60px; background:rgba(247,246,243,0.95); backdrop-filter:blur(10px);
  border-bottom:1px solid ${BORDER};
  display:flex; align-items:center; justify-content:space-between;
  padding:0 40px; font-family:${INTER};
}

.mn-trigger { display:inline-flex; align-items:center; gap:4px; font-family:${INTER}; font-size:14px; font-weight:500; color:${INK_MED}; background:none; border:none; cursor:pointer; padding:6px 10px; border-radius:5px; transition:background 120ms,color 120ms; white-space:nowrap; }
.mn-trigger:hover,.mn-trigger[aria-expanded=true] { background:${SURFACE_SUB}; color:${INK}; }
.mn-panel { position:fixed; top:61px; left:50%; transform:translateX(-50%) translateY(-6px); width:min(1080px,calc(100vw - 48px)); background:rgba(247,246,243,0.98); backdrop-filter:blur(14px); border:1px solid ${BORDER}; border-radius:12px; box-shadow:0 8px 40px rgba(15,14,12,0.10),0 2px 6px rgba(15,14,12,0.06); opacity:0; pointer-events:none; z-index:98; transition:opacity 180ms ease,transform 180ms ease; }
.mn-panel.mn-open { opacity:1; transform:translateX(-50%) translateY(0); pointer-events:auto; }
.mn-col-head { font-family:${INTER}; font-size:10px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase; color:${TEXT_DIS}; margin:0 0 10px 4px; }
.mn-row { display:flex; align-items:flex-start; gap:10px; padding:8px 10px; border-radius:8px; text-decoration:none; transition:background 100ms; width:100%; box-sizing:border-box; }
.mn-row:hover { background:${SURFACE_SUB}; }
.mn-row:focus-visible { outline:2px solid ${ACCENT}; outline-offset:0; border-radius:8px; }
.mn-icon { flex-shrink:0; width:34px; height:34px; border-radius:8px; border:1px solid ${BORDER}; background:${SURFACE}; display:flex; align-items:center; justify-content:center; color:${ACCENT}; }
.mn-label { font-family:${INTER}; font-size:13.5px; font-weight:600; color:${INK}; line-height:1.2; display:block; }
.mn-desc  { font-family:${INTER}; font-size:12px; color:${TEXT_SUB}; line-height:1.4; margin-top:2px; display:block; }
.mn-feat { background:${SURFACE}; border:1px solid ${BORDER}; border-radius:10px; padding:18px; display:flex; flex-direction:column; gap:10px; }
.mn-feat-head { font-family:${FRAUNCES}; font-size:15px; font-weight:700; color:${INK}; line-height:1.25; margin:0; }
.mn-feat-sub  { font-family:${INTER}; font-size:12px; color:${TEXT_SUB}; line-height:1.5; margin:0; }
.mn-feat-cta  { display:inline-flex; align-items:center; gap:4px; font-family:${INTER}; font-size:12.5px; font-weight:600; color:${ACCENT}; text-decoration:none; background:none; border:none; cursor:pointer; padding:0; transition:opacity 100ms; }
.mn-feat-cta:hover { opacity:0.72; }
.mn-plat-row  { display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:7px; text-decoration:none; transition:background 100ms; }
.mn-plat-row:hover { background:${SURFACE_SUB}; }
.mn-plat-row:focus-visible { outline:2px solid ${ACCENT}; outline-offset:0; border-radius:7px; }
.mn-plat-label { font-family:${INTER}; font-size:13px; font-weight:500; color:${INK}; flex:1; }
.mn-badge      { font-family:${INTER}; font-size:9.5px; font-weight:600; letter-spacing:0.05em; padding:1px 6px; border-radius:99px; }
.mn-badge-avail { background:${SUCCESS_L}; color:${SUCCESS}; }
.mn-badge-early { background:${WARNING_L}; color:${WARNING}; }
.mn-badge-plan  { background:${SURFACE_SUB}; color:${TEXT_DIS}; border:1px solid ${BORDER}; }
.mn-divider { height:1px; background:${BORDER}; margin:4px 10px; }
.nav-link { font-family:${INTER}; font-size:14px; font-weight:500; color:${INK_MED}; text-decoration:none; padding:6px 10px; border-radius:5px; transition:color 120ms; }
.nav-link:hover { color:${INK}; }
.mn-ham { background:none; border:1px solid ${BORDER}; border-radius:6px; padding:7px 10px; cursor:pointer; color:${INK_MED}; align-items:center; justify-content:center; }
.mn-overlay { position:fixed; inset:0; background:rgba(15,14,12,0.25); z-index:200; opacity:0; pointer-events:none; transition:opacity 200ms; }
.mn-overlay.mn-open { opacity:1; pointer-events:auto; }
.mn-drawer { position:fixed; top:0; right:0; bottom:0; width:min(340px,100vw); background:${BG}; z-index:201; overflow-y:auto; transform:translateX(100%); transition:transform 220ms ease; display:flex; flex-direction:column; box-shadow:-12px 0 40px rgba(15,14,12,0.12); }
.mn-drawer.mn-open { transform:translateX(0); }
.mn-acc-btn { display:flex; align-items:center; justify-content:space-between; width:100%; background:none; border:none; border-bottom:1px solid ${BORDER}; padding:14px 20px; font-family:${INTER}; font-size:15px; font-weight:600; color:${INK}; cursor:pointer; text-align:left; }
.mn-acc-body { border-bottom:1px solid ${BORDER}; background:${SURFACE}; }
.mn-mob-link { display:flex; align-items:center; gap:9px; padding:11px 24px; font-family:${INTER}; font-size:13.5px; font-weight:500; color:${INK_MED}; text-decoration:none; transition:background 80ms; }
.mn-mob-link:hover,.mn-mob-link:focus-visible { background:${SURFACE_SUB}; color:${INK}; }
@media(prefers-reduced-motion:reduce){ .mn-panel,.mn-drawer,.mn-overlay { transition:opacity 0.01ms!important; } }
@media(max-width:860px){
  .site-nav { padding:0 20px; }
  .mn-desktop { display:none!important; }
  .mn-ham     { display:flex!important; }
}
@media(min-width:861px){
  .mn-ham { display:none!important; }
  .mn-desktop { display:flex!important; }
}
`;

/* ─── Logo components ───────────────────────────────────────────────────── */
function ChorusMark({ s = 28, color = ACCENT }: { s?: number; color?: string }) {
  const isLight = color && (color.includes('255,255,255') || color === '#fff' || color === 'white');
  const src = isLight ? '/logo_white.png' : '/logo_orange.png';
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      style={{ height: s, width: 'auto', display: 'inline-block', verticalAlign: 'middle' }}
    />
  );
}

function Wordmark({
  size = 'md',
  color = INK,
  markColor = ACCENT,
}: {
  size?: 'sm' | 'md' | 'lg';
  color?: string;
  markColor?: string;
}) {
  const fs = size === 'sm' ? 14 : size === 'lg' ? 19 : 16;
  const ms = size === 'sm' ? 22 : size === 'lg' ? 30 : 26;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <ChorusMark s={ms} color={markColor} />
      <span style={{ fontFamily: INTER, fontSize: fs, fontWeight: 700, letterSpacing: '-0.015em', color }}>
        {' '}
        ChannelOps
      </span>
    </div>
  );
}

/* ─── Platform logos ────────────────────────────────────────────────────── */
function SlackLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden>
      <path
        d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z"
        fill="#E01E5A"
      />
      <path
        d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.527 2.527 0 0 1 2.521 2.521 2.527 2.527 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z"
        fill="#36C5F0"
      />
      <path
        d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.527 2.527 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312z"
        fill="#2EB67D"
      />
      <path
        d="M15.165 18.956a2.527 2.527 0 0 1 2.523 2.522A2.527 2.527 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.313A2.528 2.528 0 0 1 24 15.165a2.527 2.527 0 0 1-2.522 2.523h-6.313z"
        fill="#ECB22E"
      />
    </svg>
  );
}
function TelegramLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="#29B6F6" aria-hidden>
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}
function WhatsAppLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="#25D366" aria-hidden>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z" />
    </svg>
  );
}
function DiscordLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="#5865F2" aria-hidden>
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057.1 18.11.127 18.16.17 18.19a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}
function GoogleChatLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden>
      <path d="M20 2H4C2.9 2 2 2.9 2 4v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" fill="#00AC47" />
      <rect x="6" y="8" width="12" height="1.8" rx=".9" fill="white" />
      <rect x="6" y="11.6" width="8" height="1.8" rx=".9" fill="white" />
    </svg>
  );
}
function TeamsLogo({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 2228.833 2073.333" width={s} height={s} aria-hidden>
      <path
        d="M1554.637 777.5h575.713c54.391 0 98.483 44.092 98.483 98.483v524.398c0 199.901-162.051 361.952-361.952 361.952h-1.711c-199.901.028-361.975-162.009-361.975-361.884V828.971a51.468 51.468 0 0 1 51.442-51.471z"
        fill="#5059C9"
      />
      <circle cx="1943.75" cy="440.583" r="233.25" fill="#5059C9" />
      <circle cx="1218.75" cy="336.917" r="336.917" fill="#7B83EB" />
      <path
        d="M1667.323 777.5H717.01a51.991 51.991 0 0 0-51.744 51.744v598.636c0 329.878 267.488 597.394 597.394 597.394s597.394-267.516 597.394-597.394V829.244a51.991 51.991 0 0 0-51.731-51.744z"
        fill="#7B83EB"
      />
      <path
        d="M1218.75 777.5v967.745c-.328 233.278-136.659 445.353-350.378 545.914A596.55 596.55 0 0 0 1262.66 2025.25c329.878 0 597.394-267.516 597.394-597.394V829.244a51.991 51.991 0 0 0-51.731-51.744z"
        opacity=".1"
        fill="#000"
      />
      <path
        d="M1151.917 777.5v1001.079a51.536 51.536 0 0 1-51.472 51.472H697.028a604.879 604.879 0 0 1-31.762-194.636V829.244a51.991 51.991 0 0 1 51.744-51.744z"
        opacity=".1"
        fill="#000"
      />
      <path
        d="M1085.083 777.5v1001.079a51.536 51.536 0 0 1-51.472 51.472H733.488A601.958 601.958 0 0 1 665.266 1627.415V829.244a51.991 51.991 0 0 1 51.744-51.744z"
        opacity=".1"
        fill="#000"
      />
      <path
        d="M1085.083 777.5v867.745a51.536 51.536 0 0 1-51.472 51.472H665.266V829.244a51.991 51.991 0 0 1 51.744-51.744z"
        opacity=".1"
        fill="#000"
      />
      <rect x=".083" y="443.25" width="1133.833" height="1133.833" rx="84.083" fill="#4B53BC" />
      <path d="M717.917 882.429h-122.82v609.512H487.525V882.429H363.25V780.088h354.667z" fill="#fff" />
    </svg>
  );
}

/* ─── Outline icons ─────────────────────────────────────────────────────── */
const ico = (d: string | React.ReactNode, extra?: React.SVGProps<SVGSVGElement>) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    {...extra}
  >
    {typeof d === 'string' ? <path d={d} /> : d}
  </svg>
);
const IcoMegaphone = () =>
  ico(
    <>
      <path d="M3 11l18-5v12L3 13" />
      <path d="M3 11v2M3 13v6" />
    </>,
  );
const IcoChat = () => ico('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z');
const IcoCheck = () =>
  ico(
    <>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </>,
  );
const IcoActivity = () => ico(<polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />);
const IcoClock = () =>
  ico(
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </>,
  );
const IcoChart = () =>
  ico(
    <>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </>,
  );
const IcoRocket = () =>
  ico(
    <>
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </>,
  );
const IcoBell = () =>
  ico(
    <>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </>,
  );
const IcoTarget = () =>
  ico(
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </>,
  );
const IcoHelp = () =>
  ico(
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </>,
  );
const IcoPlay = () => ico(<polygon points="5 3 19 12 5 21 5 3" />);
const IcoBook = () =>
  ico(
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>,
  );
const IcoShield = () => ico('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
const IcoMail = () =>
  ico(
    <>
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </>,
  );
const IcoMessage = () =>
  ico(
    'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
  );
const IcoSignal = () =>
  ico(
    <>
      <path d="M5 12.55a11 11 0 0 1 14.08 0" />
      <path d="M1.42 9a16 16 0 0 1 21.16 0" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <line x1="12" y1="20" x2="12.01" y2="20" />
    </>,
  );
const IcoLayers = () =>
  ico(
    <>
      <polygon points="12 2 2 7 12 12 22 7" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </>,
  );
const IcoBarChart = () =>
  ico(
    <>
      <rect x="18" y="3" width="4" height="18" />
      <rect x="10" y="8" width="4" height="13" />
      <rect x="2" y="13" width="4" height="8" />
    </>,
  );
const IcoCpu = () =>
  ico(
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <rect x="9" y="9" width="6" height="6" />
      <line x1="9" y1="1" x2="9" y2="4" />
      <line x1="15" y1="1" x2="15" y2="4" />
      <line x1="9" y1="20" x2="9" y2="23" />
      <line x1="15" y1="20" x2="15" y2="23" />
      <line x1="20" y1="9" x2="23" y2="9" />
      <line x1="20" y1="14" x2="23" y2="14" />
      <line x1="1" y1="9" x2="4" y2="9" />
      <line x1="1" y1="14" x2="4" y2="14" />
    </>,
  );
const IcoRefresh = () =>
  ico(
    <>
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </>,
  );
const IcoChevron = ({ open }: { open: boolean }) => (
  <svg
    width={14}
    height={14}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 180ms ease', flexShrink: 0 }}
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

/* ─── Helper components ─────────────────────────────────────────────────── */
function MnItem({
  href,
  icon,
  label,
  desc,
  onClick,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  desc: string;
  onClick: () => void;
}) {
  const isExternal = href.startsWith('mailto:') || href.startsWith('http');
  if (isExternal) {
    return (
      <a href={href} className="mn-row" onClick={onClick}>
        <span className="mn-icon">{icon}</span>
        <span>
          <span className="mn-label">{label}</span>
          <span className="mn-desc">{desc}</span>
        </span>
      </a>
    );
  }
  return (
    <Link href={href} className="mn-row" onClick={onClick}>
      <span className="mn-icon">{icon}</span>
      <span>
        <span className="mn-label">{label}</span>
        <span className="mn-desc">{desc}</span>
      </span>
    </Link>
  );
}

function MnPlatRow({
  href,
  logo,
  name,
  badge,
  onClick,
}: {
  href: string;
  logo: React.ReactNode;
  name: string;
  badge?: 'avail' | 'early' | 'plan';
  onClick: () => void;
}) {
  const labels = { avail: 'Available', early: 'Early access', plan: 'Planned' };
  const cls = { avail: 'mn-badge-avail', early: 'mn-badge-early', plan: 'mn-badge-plan' };
  return (
    <Link href={href} className="mn-plat-row" onClick={onClick}>
      {logo}
      <span className="mn-plat-label">{name}</span>
      {badge && <span className={`mn-badge ${cls[badge]}`}>{labels[badge]}</span>}
    </Link>
  );
}

function MnProductIllo() {
  return (
    <div
      style={{
        background: `linear-gradient(135deg,${SURFACE_SUB},${SURFACE})`,
        borderRadius: 8,
        padding: '12px 10px',
        border: `1px solid ${BORDER}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 8 }}>
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 5,
            background: SURFACE,
            border: `1px solid ${BORDER}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ChorusMark s={13} color={ACCENT} />
        </div>
        <div style={{ flex: 1, height: 4, borderRadius: 99, background: BORDER }} />
        <div style={{ height: 4, width: 4, borderRadius: '50%', background: COPPER }} />
        <div style={{ height: 4, width: 4, borderRadius: '50%', background: '#29B6F6' }} />
        <div style={{ height: 4, width: 4, borderRadius: '50%', background: '#25D366' }} />
      </div>
      <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
        {[
          ['S', '#E01E5A'],
          ['T', '#29B6F6'],
          ['W', '#25D366'],
          ['✓ 9/12', SUCCESS],
        ].map(([l, c], i) =>
          i < 3 ? (
            <div
              key={l}
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: c,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontFamily: INTER, fontSize: 8, fontWeight: 700, color: '#fff' }}>{l}</span>
            </div>
          ) : (
            <div
              key={l}
              style={{
                flex: 1,
                height: 22,
                background: SUCCESS_L,
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontFamily: INTER, fontSize: 9, fontWeight: 700, color: SUCCESS }}>{l}</span>
            </div>
          ),
        )}
      </div>
      <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: '#29B6F6',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ fontFamily: INTER, fontSize: 8, fontWeight: 700, color: '#fff' }}>T</span>
        </div>
        <div style={{ height: 4, flex: 1, borderRadius: 99, background: BORDER }} />
        <div style={{ height: 4, width: 4, borderRadius: '50%', background: ACCENT }} />
        <div
          style={{
            width: 26,
            height: 22,
            background: ACCENT_L,
            borderRadius: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ fontFamily: INTER, fontSize: 8, fontWeight: 700, color: ACCENT }}>←</span>
        </div>
      </div>
    </div>
  );
}

type MenuKey = 'Product' | 'Solutions' | 'Platforms' | 'Resources';

/* ─── MegaNav ───────────────────────────────────────────────────────────── */
export function MegaNav() {
  const [open, setOpen] = useState<MenuKey | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileAcc, setMobileAcc] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (open) {
        triggerRefs.current[open]?.focus();
        setOpen(null);
      } else if (mobileOpen) {
        hamburgerRef.current?.focus();
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, mobileOpen]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const toggle = (k: MenuKey) => setOpen((prev) => (prev === k ? null : k));
  const closeAll = () => {
    setOpen(null);
    setMobileOpen(false);
  };

  const menuKeys: MenuKey[] = ['Product', 'Solutions', 'Platforms', 'Resources'];

  const mobileMenus: Record<string, [string, string][]> = {
    Product: [
      ['Send announcements', '/features/announcements'],
      ['Campaigns', '/features/campaigns'],
      ['Partner conversations', '/features/conversations'],
      ['Confirmations & reminders', '/features/reminders'],
      ['API health checks', '/features/api'],
      ['Approvals & scheduling', '/features/approvals'],
      ['Analytics & delivery', '/features/analytics'],
      ['AI autopilot', '/features/ai'],
      ['CRM sync', '/features/crm'],
      ['Segments', '/features/segments'],
      ['Partner network', '/features/partners'],
    ],
    Solutions: [
      ['Coordinate a partner launch', '/solutions/partner-launch'],
      ['Communicate a service change', '/solutions/service-change'],
      ['Manage an upgrade deadline', '/solutions/upgrade-deadline'],
      ['Answer partner questions', '/solutions/partner-questions'],
      ['SaaS & developer platforms', '/solutions/saas'],
      ['Open-source ecosystems', '/solutions/open-source'],
      ['Fintech partner networks', '/solutions/fintech'],
      ['Community & event teams', '/solutions/community'],
      ['Real-estate partner networks', '/solutions/real-estate'],
    ],
    Platforms: [
      ['Slack', '/docs#slack'],
      ['Microsoft Teams', '/docs#teams'],
      ['Google Chat', '/docs#google-chat'],
      ['Telegram', '/docs#telegram'],
      ['WhatsApp', '/docs#whatsapp'],
      ['Discord', '/docs#discord'],
      ['Line', '/docs#line'],
      ['Viber', '/docs#viber'],
      ['Mattermost', '/docs#mattermost'],
      ['Rocket.Chat', '/docs#rocketchat'],
      ['Email', '/docs#email'],
      ['SMS', '/docs#sms'],
    ],
    Resources: [
      ['Interactive demo', '/#demo'],
      ['Get started', '/sign-up'],
      ['Documentation', '/docs'],
      ['REST API & MCP', '/docs'],
      ['Enterprise', '/features/enterprise'],
      ['Branded Reach', '/features/branded-reach'],
      ['API Health Checks', '/features/api'],
      ['Contact us', 'mailto:hello@channelops.io'],
    ],
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: NAV_CSS }} />
      <nav ref={navRef} className="site-nav" aria-label="Main navigation">
        <Link href="/" onClick={closeAll} style={{ textDecoration: 'none', flexShrink: 0 }}>
          <Wordmark size="md" />
        </Link>

        {/* Desktop trigger group */}
        <div className="mn-desktop" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {menuKeys.map((key) => (
            <button
              key={key}
              ref={(el) => {
                triggerRefs.current[key] = el;
              }}
              className="mn-trigger"
              aria-expanded={open === key}
              aria-haspopup="true"
              onClick={() => toggle(key)}
            >
              {key}
              <IcoChevron open={open === key} />
            </button>
          ))}
          <Link href="/pricing" className="mn-trigger" style={{ textDecoration: 'none' }} onClick={closeAll}>
            Pricing
          </Link>
          <Link
            href="/features/enterprise"
            className="mn-trigger"
            style={{ textDecoration: 'none' }}
            onClick={closeAll}
          >
            Enterprise
          </Link>
        </div>

        {/* Desktop right actions */}
        <div className="mn-desktop" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link href="/sign-in" className="nav-link" onClick={closeAll}>
            Log in
          </Link>
          <Link
            href="/sign-up"
            onClick={closeAll}
            style={{
              background: INK,
              color: '#fff',
              borderRadius: 5,
              padding: '8px 18px',
              fontSize: 13,
              fontWeight: 600,
              textDecoration: 'none',
              fontFamily: INTER,
            }}
          >
            Get started
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          ref={hamburgerRef}
          className="mn-ham"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          style={{ marginLeft: 'auto' }}
        >
          {mobileOpen ? (
            <svg
              width={18}
              height={18}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              aria-hidden
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg
              width={18}
              height={18}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              aria-hidden
            >
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          )}
        </button>

        {/* ── Product panel ──────────────────────────────────────────────── */}
        <div
          className={`mn-panel${open === 'Product' ? ' mn-open' : ''}`}
          role="region"
          aria-label="Product navigation"
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 220px', gap: 20, padding: '24px 28px' }}>
            <div>
              <p className="mn-col-head">Communicate</p>
              <MnItem
                href="/features/announcements"
                icon={<IcoMegaphone />}
                label="Announcements"
                desc="Write once and reach partners across all connected platforms."
                onClick={closeAll}
              />
              <MnItem
                href="/features/conversations"
                icon={<IcoChat />}
                label="Partner conversations"
                desc="Bring important questions and team replies together in one inbox."
                onClick={closeAll}
              />
              <MnItem
                href="/features/reminders"
                icon={<IcoCheck />}
                label="Confirmations & reminders"
                desc="Automated follow-ups until every partner confirms."
                onClick={closeAll}
              />
              <MnItem
                href="/features/campaigns"
                icon={<IcoBell />}
                label="Campaigns"
                desc="Sequence related announcements and track the full arc."
                onClick={closeAll}
              />
            </div>
            <div>
              <p className="mn-col-head">Stay in control</p>
              <MnItem
                href="/features/approvals"
                icon={<IcoClock />}
                label="Approvals & scheduling"
                desc="Multi-approver quorum, escalation, and OOO routing."
                onClick={closeAll}
              />
              <MnItem
                href="/features/analytics"
                icon={<IcoChart />}
                label="Analytics"
                desc="Delivery rates, confirmations, link clicks, platform performance."
                onClick={closeAll}
              />
              <MnItem
                href="/features/ai"
                icon={<IcoSignal />}
                label="AI & Autopilot"
                desc="Draft from triggers, ask questions, classify inbound messages."
                onClick={closeAll}
              />
              <MnItem
                href="/features/crm"
                icon={<IcoActivity />}
                label="CRM sync"
                desc="HubSpot, Salesforce, Pipedrive, Attio, Notion, Airtable."
                onClick={closeAll}
              />
              <MnItem
                href="/features/segments"
                icon={<IcoTarget />}
                label="Segments"
                desc="Filter partners by tier, region, or custom field. Reach exactly the right group."
                onClick={closeAll}
              />
              <MnItem
                href="/features/partners"
                icon={<IcoLayers />}
                label="Partner network"
                desc="CRM-synced partner records with custom fields, preferred language, and full history."
                onClick={closeAll}
              />
            </div>
            <div className="mn-feat">
              <MnProductIllo />
              <p className="mn-feat-head">See the full communication loop</p>
              <p className="mn-feat-sub">
                One announcement out. Every response and confirmation back — across all connected platforms.
              </p>
              <Link href="/features/announcements" className="mn-feat-cta" onClick={closeAll}>
                See all features →
              </Link>
            </div>
          </div>
        </div>

        {/* ── Solutions panel ────────────────────────────────────────────── */}
        <div
          className={`mn-panel${open === 'Solutions' ? ' mn-open' : ''}`}
          role="region"
          aria-label="Solutions navigation"
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 220px', gap: 20, padding: '24px 28px' }}>
            <div>
              <p className="mn-col-head">What you need to do</p>
              <MnItem
                href="/solutions/partner-launch"
                icon={<IcoRocket />}
                label="Coordinate a partner launch"
                desc="Share a checklist and track confirmations across every channel."
                onClick={closeAll}
              />
              <MnItem
                href="/solutions/service-change"
                icon={<IcoBell />}
                label="Communicate a service change"
                desc="Keep partners informed across their existing platforms."
                onClick={closeAll}
              />
              <MnItem
                href="/solutions/upgrade-deadline"
                icon={<IcoTarget />}
                label="Manage an upgrade deadline"
                desc="Follow up with partners who still need to act."
                onClick={closeAll}
              />
              <MnItem
                href="/solutions/partner-questions"
                icon={<IcoHelp />}
                label="Answer partner questions"
                desc="Route important questions and send answers back in-channel."
                onClick={closeAll}
              />
            </div>
            <div>
              <p className="mn-col-head">Who you work with</p>
              {(
                [
                  ['SaaS & developer platforms', '/solutions/saas'],
                  ['Open-source ecosystems', '/solutions/open-source'],
                  ['Fintech partner networks', '/solutions/fintech'],
                  ['Community & event teams', '/solutions/community'],
                  ['Real-estate partner networks', '/solutions/real-estate'],
                ] as const
              ).map(([label, href]) => (
                <Link key={label} href={href} className="mn-row" style={{ padding: '9px 10px' }} onClick={closeAll}>
                  <span className="mn-label" style={{ fontWeight: 500 }}>
                    {label}
                  </span>
                </Link>
              ))}
            </div>
            <div className="mn-feat">
              <div
                style={{
                  background: `linear-gradient(135deg,${SURFACE_SUB},${SURFACE})`,
                  borderRadius: 8,
                  padding: '14px',
                  border: `1px solid ${BORDER}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {[
                  { color: COPPER, label: 'Announcement sent to 12 partners' },
                  { color: '#29B6F6', label: 'Question returned from Telegram' },
                  { color: SUCCESS, label: '9 of 12 confirmed', bar: true },
                ].map(({ color, label, bar }) => (
                  <div key={label} style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
                    {bar ? (
                      <div style={{ flex: 1, height: 5, background: BORDER, borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ width: '75%', height: '100%', background: color, borderRadius: 99 }} />
                      </div>
                    ) : (
                      <div style={{ flex: 1, height: 4, background: BORDER, borderRadius: 99 }} />
                    )}
                    <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS, whiteSpace: 'nowrap' }}>
                      {bar ? '9/12' : ''}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mn-feat-head">From announcement to action</p>
              <p className="mn-feat-sub">
                A fictional example: partner update, returned question, and confirmation progress — in one place.
              </p>
              <Link href="/#demo" className="mn-feat-cta" onClick={closeAll}>
                See the demo →
              </Link>
            </div>
          </div>
        </div>

        {/* ── Platforms panel ────────────────────────────────────────────── */}
        <div
          className={`mn-panel${open === 'Platforms' ? ' mn-open' : ''}`}
          role="region"
          aria-label="Platforms navigation"
        >
          <div style={{ padding: '24px 28px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 20 }}>
              <div>
                <p className="mn-col-head">Workspaces</p>
                <MnPlatRow
                  href="/docs#slack"
                  logo={<SlackLogo s={22} />}
                  name="Slack"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#teams"
                  logo={<TeamsLogo s={22} />}
                  name="Microsoft Teams"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#google-chat"
                  logo={<GoogleChatLogo s={22} />}
                  name="Google Chat"
                  badge="avail"
                  onClick={closeAll}
                />
              </div>
              <div>
                <p className="mn-col-head">Messaging</p>
                <MnPlatRow
                  href="/docs#telegram"
                  logo={<TelegramLogo s={22} />}
                  name="Telegram"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#whatsapp"
                  logo={<WhatsAppLogo s={22} />}
                  name="WhatsApp"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#discord"
                  logo={<DiscordLogo s={22} />}
                  name="Discord"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#line"
                  logo={
                    <span
                      className="mn-icon"
                      style={{
                        width: 22,
                        height: 22,
                        background: '#00B900',
                        borderRadius: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontFamily: INTER, fontSize: 9, fontWeight: 900, color: '#fff' }}>LINE</span>
                    </span>
                  }
                  name="Line"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#viber"
                  logo={
                    <span
                      className="mn-icon"
                      style={{
                        width: 22,
                        height: 22,
                        background: '#7360F2',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontFamily: INTER, fontSize: 9, fontWeight: 900, color: '#fff' }}>V</span>
                    </span>
                  }
                  name="Viber"
                  badge="avail"
                  onClick={closeAll}
                />
              </div>
              <div>
                <p className="mn-col-head">Team chat</p>
                <MnPlatRow
                  href="/docs#mattermost"
                  logo={
                    <span
                      className="mn-icon"
                      style={{
                        width: 22,
                        height: 22,
                        background: '#0058CC',
                        borderRadius: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontFamily: INTER, fontSize: 8, fontWeight: 900, color: '#fff' }}>M</span>
                    </span>
                  }
                  name="Mattermost"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#rocketchat"
                  logo={
                    <span
                      className="mn-icon"
                      style={{
                        width: 22,
                        height: 22,
                        background: '#F5455C',
                        borderRadius: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontFamily: INTER, fontSize: 8, fontWeight: 900, color: '#fff' }}>R</span>
                    </span>
                  }
                  name="Rocket.Chat"
                  badge="avail"
                  onClick={closeAll}
                />
              </div>
              <div>
                <p className="mn-col-head">Email & SMS</p>
                <MnPlatRow
                  href="/docs#email"
                  logo={
                    <span className="mn-icon" style={{ width: 22, height: 22, color: TEXT_SUB }}>
                      <IcoMail />
                    </span>
                  }
                  name="Email"
                  badge="avail"
                  onClick={closeAll}
                />
                <MnPlatRow
                  href="/docs#sms"
                  logo={
                    <span className="mn-icon" style={{ width: 22, height: 22, color: TEXT_SUB }}>
                      <IcoMessage />
                    </span>
                  }
                  name="SMS"
                  badge="avail"
                  onClick={closeAll}
                />
              </div>
            </div>
            <div className="mn-divider" style={{ marginTop: 16, marginBottom: 12 }} />
            <p style={{ fontFamily: INTER, fontSize: 11.5, color: TEXT_DIS, paddingLeft: 10 }}>
              12 platforms supported. Setup and available features vary by platform.
            </p>
          </div>
        </div>

        {/* ── Resources panel ────────────────────────────────────────────── */}
        <div
          className={`mn-panel${open === 'Resources' ? ' mn-open' : ''}`}
          role="region"
          aria-label="Resources navigation"
        >
          <div
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, padding: '24px 28px', maxWidth: 560 }}
          >
            <div>
              <p className="mn-col-head">Learn</p>
              <MnItem
                href="/#demo"
                icon={<IcoPlay />}
                label="Interactive demo"
                desc="Try the announcement and confirmation flow."
                onClick={closeAll}
              />
              <MnItem
                href="/sign-up"
                icon={<IcoRocket />}
                label="Get started"
                desc="Connect your first channel in under 3 minutes."
                onClick={closeAll}
              />
            </div>
            <div>
              <p className="mn-col-head">Help & trust</p>
              <MnItem
                href="mailto:hello@channelops.io"
                icon={<IcoShield />}
                label="Contact us"
                desc="Reach the team with questions or feedback."
                onClick={closeAll}
              />
              <MnItem
                href="/docs"
                icon={<IcoBook />}
                label="Documentation"
                desc="Guides for setup, platforms, and security."
                onClick={closeAll}
              />
              <MnItem
                href="/docs"
                icon={<IcoSignal />}
                label="REST API & MCP"
                desc="Integrate ChannelOps with your tools. Full REST API, webhooks, and MCP server."
                onClick={closeAll}
              />
            </div>
          </div>
        </div>

        {/* ── Mobile overlay ─────────────────────────────────────────────── */}
        <div className={`mn-overlay${mobileOpen ? ' mn-open' : ''}`} onClick={() => setMobileOpen(false)} aria-hidden />

        {/* ── Mobile drawer ──────────────────────────────────────────────── */}
        <div className={`mn-drawer${mobileOpen ? ' mn-open' : ''}`} aria-label="Mobile navigation">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 20px',
              height: 60,
              borderBottom: `1px solid ${BORDER}`,
              flexShrink: 0,
            }}
          >
            <Link href="/" onClick={closeAll} style={{ textDecoration: 'none' }}>
              <Wordmark size="sm" />
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, color: INK_MED }}
            >
              <svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                aria-hidden
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {menuKeys.map((key) => (
            <div key={key}>
              <button
                className="mn-acc-btn"
                onClick={() => setMobileAcc((prev) => (prev === key ? null : key))}
                aria-expanded={mobileAcc === key}
              >
                {key}
                <IcoChevron open={mobileAcc === key} />
              </button>
              {mobileAcc === key && (
                <div className="mn-acc-body">
                  {(mobileMenus[key] ?? []).map(([label, href]) => (
                    <Link key={label} href={href} className="mn-mob-link" onClick={closeAll}>
                      {label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}

          <Link
            href="/pricing"
            className="mn-acc-btn"
            style={{ textDecoration: 'none', justifyContent: 'flex-start', color: INK }}
            onClick={closeAll}
          >
            Pricing
          </Link>

          <div
            style={{
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              marginTop: 'auto',
              borderTop: `1px solid ${BORDER}`,
            }}
          >
            <Link
              href="/sign-in"
              onClick={closeAll}
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '11px',
                border: `1px solid ${BORDER_STR}`,
                borderRadius: 5,
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 500,
                color: INK_MED,
                textDecoration: 'none',
              }}
            >
              Log in
            </Link>
            <Link
              href="/sign-up"
              onClick={closeAll}
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '11px',
                background: INK,
                borderRadius: 5,
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 600,
                color: '#fff',
                textDecoration: 'none',
              }}
            >
              Get started →
            </Link>
          </div>
        </div>
      </nav>
    </>
  );
}
