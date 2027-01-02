'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PublicFooter } from '../components/PublicLayout';
import { MegaNav } from '../components/MegaNav';

/* ─── Light brand tokens ────────────────────────────────────────────────── */
const BG = '#F7F6F3';
const SURFACE = '#FFFFFF';
const SURFACE_SUB = '#F0EEE9';
const BORDER = '#E0DDD7';
const BORDER_STR = '#C8C4BE';
const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const TEXT_SUB = '#6B6560';
const TEXT_DIS = '#A09A93';
const ACCENT = 'var(--color-brand)';
const ACCENT_L = 'var(--color-brand-light)';
const SUCCESS = '#15803D';
const SUCCESS_L = '#DCFCE7';
const WARNING = '#B45309';
const WARNING_L = '#FEF3C7';

/* ─── Dark showcase tokens ──────────────────────────────────────────────── */
const DK_BG = '#0D1126';
const DK_SURF = '#161C38';
const DK_SURF2 = '#1E2546';
const DK_BORD = 'rgba(255,255,255,0.09)';
const DK_BORD2 = 'rgba(255,255,255,0.14)';
const DK_TEXT = '#F5F1EB';
const DK_SUB = 'rgba(245,241,235,0.52)';
const DK_DIS = 'rgba(245,241,235,0.27)';
const COPPER = '#FF5A3C';

const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';
const INTER = "'Inter', system-ui, sans-serif";

/* ─── Global CSS ────────────────────────────────────────────────────────── */
const GS = `
@keyframes fadeUp { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
@keyframes ticker { 0%{transform:translateX(0)} 100%{transform:translateX(-50%)} }
@keyframes signal { 0%{transform:translateX(0);opacity:1} 45%{transform:translateX(88px);opacity:1} 55%{transform:translateX(88px);opacity:0.5} 100%{transform:translateX(0);opacity:1} }
@keyframes blink  { 0%,100%{opacity:1} 50%{opacity:0} }
@keyframes pulse  { 0%,100%{opacity:1} 50%{opacity:0.45} }

@media (prefers-reduced-motion:reduce){
  .hero-anim,.ticker-track,.hero-signal-dot { animation:none!important }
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
.nav-right { display:flex; gap:28px; align-items:center; }
.nav-link  { font-size:14px; font-weight:500; color:${INK_MED}; text-decoration:none; transition:color 100ms; }
.nav-link:hover { color:${INK}; }

/* ── Mega-nav ────────────────────────────────────────────────────────────── */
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
.mn-feat-head { font-family:${DISPLAY_FONT}; font-size:15px; font-weight:700; color:${INK}; line-height:1.25; margin:0; }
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

.hero-section { padding:64px 24px 0; text-align:center; max-width:620px; margin:0 auto; animation:fadeUp 0.6s ease both; }
.hero-h1      { font-family:${DISPLAY_FONT}; font-size:clamp(38px,5.5vw,58px); font-weight:700; line-height:1.1; letter-spacing:-0.028em; color:${INK}; margin:0 0 4px; }
.hero-h1-accent { font-family:${DISPLAY_FONT}; font-size:clamp(38px,5.5vw,58px); font-weight:700; line-height:1.1; letter-spacing:-0.028em; color:${ACCENT}; margin:0 0 20px; }
.hero-sub  { font-family:${INTER}; font-size:16px; color:${TEXT_SUB}; line-height:1.65; margin:0 0 28px; }
.hero-signal { position:relative; width:100px; height:10px; margin:0 auto 22px; }
.hero-signal::before { content:''; position:absolute; left:5px; right:5px; top:4px; height:2px; background:${BORDER}; }
.hero-signal-dot { position:absolute; left:0; top:0; width:10px; height:10px; border-radius:50%; background:var(--color-signal); animation:signal 3.6s ease-in-out infinite; }
.hero-ctas { display:flex; gap:12px; justify-content:center; flex-wrap:wrap; }

/* Dark network scene */
.dk-band { background:${DK_BG}; border-top:1px solid rgba(255,255,255,0.04); }
.dk-canvas-outer { overflow-x:auto; overflow-y:hidden; padding:0 0 48px;
  -webkit-mask-image:linear-gradient(to right,transparent 0%,black 4%,black 96%,transparent 100%);
  mask-image:linear-gradient(to right,transparent 0%,black 4%,black 96%,transparent 100%); }
.dk-canvas-wrap  { max-width:1060px; margin:0 auto; position:relative; padding:0 24px; }

/* Platform strip */
.strip-outer  { overflow:hidden; }
.ticker-track { display:flex; width:max-content; animation:ticker 30s linear infinite; }

/* Sections */
.section    { padding:80px 24px; max-width:1100px; margin:0 auto; }
.sec-label  { font-family:${INTER}; font-size:11px; font-weight:600; letter-spacing:0.1em; text-transform:uppercase; color:${ACCENT}; margin-bottom:10px; }
.sec-h2     { font-family:${DISPLAY_FONT}; font-size:clamp(26px,3.5vw,38px); font-weight:700; letter-spacing:-0.022em; color:${INK}; margin:0 0 14px; line-height:1.18; }
.sec-sub    { font-family:${INTER}; font-size:15px; color:${TEXT_SUB}; line-height:1.65; max-width:500px; margin:0; }
.dk-sec-h2  { font-family:${DISPLAY_FONT}; font-size:clamp(28px,4vw,44px); font-weight:700; letter-spacing:-0.022em; color:${DK_TEXT}; margin:0 0 14px; line-height:1.15; }
.dk-sec-sub { font-family:${INTER}; font-size:15px; color:${DK_SUB}; line-height:1.65; max-width:480px; margin:0 auto; }

/* Confirmation tracking */
.conf-row { display:flex; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid ${BORDER}; transition:background 0.5s; }
.conf-row:last-child { border-bottom:none; }
.conf-row.confirming { background:${SUCCESS_L}; }

/* Replies workspace */
.conv-row { padding:12px 16px; border-bottom:1px solid ${BORDER}; cursor:pointer; transition:background 100ms; display:flex; gap:10px; align-items:flex-start; }
.conv-row:hover { background:${SURFACE_SUB}; }
.conv-row.selected { background:${SURFACE_SUB}; border-left:3px solid ${ACCENT}; padding-left:13px; }

/* Platform ecosystem */
.plat-tile { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:20px 12px; border:1px solid ${BORDER}; border-radius:10px; background:${SURFACE}; cursor:pointer; transition:all 150ms; text-align:center; min-height:100px; }
.plat-tile:hover { border-color:${BORDER_STR}; transform:translateY(-2px); box-shadow:0 4px 14px rgba(15,14,12,0.08); }
.plat-tile.pt-active { border-color:${ACCENT}; background:${ACCENT_L}; }

/* Responsive */
@media(max-width:860px){
  .site-nav { padding:0 20px; }
  .mn-desktop { display:none!important; }
  .mn-ham     { display:flex!important; }
  .sc-desktop,.dk-desktop { display:none!important; }
  .sc-mobile,.dk-mobile   { display:block!important; }
  .demo-grid    { grid-template-columns:1fr!important; }
  .steps-grid   { grid-template-columns:1fr!important; }
  .two-col-grid { grid-template-columns:1fr!important; gap:32px!important; }
  .three-col    { grid-template-columns:1fr!important; }
  .four-col     { grid-template-columns:1fr 1fr!important; }
  .replies-grid { grid-template-columns:1fr!important; }
  .sec-h2       { font-size:24px!important; }
  .dk-sec-h2    { font-size:26px!important; }
}
@media(min-width:861px){ .sc-mobile,.dk-mobile { display:none!important; } .mn-ham { display:none!important; } .mn-desktop { display:flex!important; } }
`;

/* ─── Logo components ───────────────────────────────────────────────────── */
function ChorusMark({ s = 28, color = ACCENT }: { s?: number; color?: string }) {
  const onInk = color.includes('255,255,255') || color === '#fff' || color === 'white';
  return (
    <img
      src="/brand/sako-icon.svg"
      alt=""
      aria-hidden
      style={{
        height: s,
        width: 'auto',
        display: 'inline-block',
        verticalAlign: 'middle',
        filter: onInk ? 'brightness(0) invert(1)' : undefined,
      }}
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
  const ms = size === 'sm' ? 24 : size === 'lg' ? 34 : 30;
  const onInk = markColor.includes('255,255,255') || markColor === '#fff' || markColor === 'white';
  return (
    <img
      src={onInk ? '/brand/sako-logo-white.svg' : '/brand/sako-logo.svg'}
      alt="Sako"
      style={{ height: ms, width: 'auto', display: 'block' }}
    />
  );
}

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
function EmailIcon({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden>
      <rect x="2" y="4" width="20" height="16" rx="2" fill="#94A3B8" />
      <path d="M2 7l10 7 10-7" stroke="#fff" strokeWidth="1.5" fill="none" />
    </svg>
  );
}
function SMSIcon({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden>
      <rect x="2" y="3" width="20" height="16" rx="3" fill="#64748B" />
      <path
        d="M8 14l3 3 5-5"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
function PlatformIcon({ name, s = 20 }: { name: string; s?: number }) {
  if (name === 'Slack') return <SlackLogo s={s} />;
  if (name === 'Telegram') return <TelegramLogo s={s} />;
  if (name === 'WhatsApp') return <WhatsAppLogo s={s} />;
  if (name === 'Discord') return <DiscordLogo s={s} />;
  if (name === 'Teams') return <TeamsLogo s={s} />;
  if (name === 'Email') return <EmailIcon s={s} />;
  if (name === 'SMS') return <SMSIcon s={s} />;
  return null;
}

/* ─── Panel components ──────────────────────────────────────────────────── */
function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: SURFACE,
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        boxShadow: '0 2px 6px rgba(15,14,12,0.06), 0 8px 20px rgba(15,14,12,0.04)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
function DkPanel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: DK_SURF,
        border: `1px solid ${DK_BORD2}`,
        borderRadius: 10,
        boxShadow: '0 4px 20px rgba(0,0,0,0.55), 0 1px 4px rgba(0,0,0,0.4)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/* ─── Outline icons (mega-nav) ──────────────────────────────────────────── */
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

// MegaNav and helpers are now in components/MegaNav.tsx

/* ─── Hero text ─────────────────────────────────────────────────────────── */
function HeroText() {
  return (
    <div className="hero-section">
      <div
        style={{
          display: 'inline-block',
          background: ACCENT_L,
          color: ACCENT,
          padding: '4px 12px',
          borderRadius: 99,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          marginBottom: 18,
          fontFamily: INTER,
        }}
      >
        Announcement platform for partner networks
      </div>
      <h1 className="hero-h1">One message out.</h1>
      <p className="hero-h1-accent">Every response back.</p>
      <p className="hero-sub">
        Your partners are spread across Slack, WhatsApp, Telegram, Teams, and more. Write once — Sako delivers it
        natively to every platform and brings every reply back to one inbox.
      </p>
      <div className="hero-signal" aria-hidden="true">
        <span className="hero-signal-dot" />
      </div>
      <div className="hero-ctas">
        <Link
          href="/sign-up"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--color-signal)',
            color: 'var(--color-on-brand)',
            borderRadius: 4,
            padding: '11px 22px',
            fontSize: 14,
            fontWeight: 600,
            textDecoration: 'none',
            fontFamily: INTER,
          }}
        >
          Get started →
        </Link>
        <a
          href="#demo"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: SURFACE,
            color: INK_MED,
            border: `1px solid ${BORDER_STR}`,
            borderRadius: 4,
            padding: '11px 22px',
            fontSize: 14,
            fontWeight: 500,
            textDecoration: 'none',
            fontFamily: INTER,
          }}
        >
          Try the demo
        </a>
      </div>
      {/* Trust strip */}
      <div
        style={{
          display: 'flex',
          gap: 0,
          justifyContent: 'center',
          flexWrap: 'wrap',
          marginTop: 28,
          borderTop: `1px solid ${BORDER}`,
          paddingTop: 20,
        }}
      >
        {[
          { n: '12', label: 'platforms supported' },
          { n: '3 min', label: 'to first send' },
          { n: '14 days', label: 'free trial, no card' },
        ].map((s, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
            <div style={{ textAlign: 'center', padding: '0 24px' }}>
              <div style={{ fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: 700, color: ACCENT, lineHeight: 1 }}>
                {s.n}
              </div>
              <div style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, marginTop: 3 }}>{s.label}</div>
            </div>
            {i < 2 && <div style={{ width: 1, height: 32, background: BORDER }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SCENE 1 — Partner network in motion (dark showcase)
   Canvas 980 × 580 (absolute layout)
   Compose:   left=0,   top=10,  w=260, h=420
   Slack:     left=284, top=10,  w=216, h=138
   Telegram:  left=512, top=10,  w=216, h=138
   WhatsApp:  left=740, top=10,  w=240, h=138
   Teams:     left=284, top=160, w=100, h=64
   Email:     left=396, top=160, w=100, h=64
   Responses: left=284, top=236, w=696, h=316
   ═══════════════════════════════════════════════════════════════════════════ */
const NET_MSG = {
  title: 'Infrastructure upgrade to v3.2',
  body: 'Upgrade required by 30 Nov. Migration guide: docs.example.com/v3. No downtime expected.',
  cta: "Reply CONFIRM when you're done.",
};
const NET_DUR = 2600;

/* ─── Canvas dimensions (absolute layout within 980 × 580) ──
   Compose:   left=0,   top=10,  w=260, h=410
   Slack:     left=284, top=10,  w=216, h=138
   Telegram:  left=512, top=10,  w=216, h=138
   WhatsApp:  left=740, top=10,  w=240, h=138
   Teams:     left=284, top=160, w=100, h=64
   Email:     left=396, top=160, w=100, h=64
   Responses: left=284, top=236, w=696, h=310
   ─────────────────────────────────────────────────────────── */
function DarkNetworkScene() {
  const [step, setStep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const MAX = 6;

  useEffect(() => {
    timer.current = setInterval(() => setStep((s) => (s + 1) % (MAX + 1)), NET_DUR);
    return () => clearInterval(timer.current);
  }, []);

  const o = (n: number): React.CSSProperties => ({ opacity: step >= n ? 1 : 0, transition: 'opacity 0.6s ease' });
  const og = (n: number, lo = 0.07): React.CSSProperties => ({
    opacity: step >= n ? 1 : lo,
    transition: 'opacity 0.65s ease',
  });
  const oh = (n: number, h = '100px'): React.CSSProperties => ({
    opacity: step >= n ? 1 : 0,
    maxHeight: step >= n ? h : '0',
    overflow: 'hidden',
    transition: 'opacity 0.6s ease, max-height 0.65s ease',
  });
  const sent = step >= 2;

  return (
    <div style={{ background: BG, borderTop: `1px solid ${BORDER}` }}>
      {/* Section header */}
      <div style={{ textAlign: 'center', padding: '64px 24px 44px' }}>
        <p
          style={{
            fontFamily: INTER,
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: ACCENT,
            marginBottom: 10,
          }}
        >
          Partner network in motion
        </p>
        <h2 className="sec-h2" style={{ margin: '0 auto 14px' }}>
          Your partners are on 12 platforms.
          <br />
          <span style={{ color: ACCENT }}>Reach all of them at once.</span>
        </h2>
        <p className="sec-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
          One send reaches every connected channel. Every reply and confirmation flows back to you — wherever your
          partners are.
        </p>
      </div>

      {/* ── Desktop canvas ── */}
      <div className="dk-canvas-outer">
        <div className="dk-canvas-wrap dk-desktop">
          <div style={{ position: 'relative', width: 980, height: 580 }}>
            {/* SVG: paths + animated dots */}
            <svg
              aria-hidden
              style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 2 }}
              width={980}
              height={580}
              viewBox="0 0 980 580"
            >
              <defs>
                {/* Outgoing paths (compose exit x=260, y=195) */}
                <path id="n-slack" d="M 260 195 C 270 195 275 79 284 79" />
                <path id="n-telegram" d="M 260 195 C 308 195 418 79 512 79" />
                <path id="n-whatsapp" d="M 260 195 C 365 195 578 79 740 79" />
                <path id="n-teams" d="M 260 195 C 270 195 273 192 284 192" />
                <path id="n-email" d="M 260 195 C 282 195 316 192 396 192" />
                {/* Return path: Telegram bottom-center → response panel */}
                <path id="n-ret" d="M 620 138 C 620 192 560 236 560 236" />
              </defs>

              {/* Outgoing dashed paths (visible at step 1) */}
              {['n-slack', 'n-telegram', 'n-whatsapp', 'n-teams', 'n-email'].map((id) => (
                <use
                  key={id}
                  href={`#${id}`}
                  fill="none"
                  stroke={COPPER}
                  strokeWidth={1.5}
                  strokeDasharray="4 8"
                  opacity={step >= 1 ? 0.22 : 0}
                  style={{ transition: 'opacity 0.5s' }}
                />
              ))}
              {/* Return dashed path (visible at step 4) */}
              <use
                href="#n-ret"
                fill="none"
                stroke={ACCENT}
                strokeWidth={1.5}
                strokeDasharray="4 8"
                opacity={step >= 4 ? 0.32 : 0}
                style={{ transition: 'opacity 0.5s' }}
              />

              {/* Outgoing copper dots */}
              <g className="hero-anim" style={{ ...o(2) }}>
                {(
                  [
                    { id: 'n-slack', dur: '1.2s', begin: '0s' },
                    { id: 'n-telegram', dur: '1.7s', begin: '0.2s' },
                    { id: 'n-whatsapp', dur: '2.1s', begin: '0.4s' },
                    { id: 'n-teams', dur: '0.9s', begin: '0.1s' },
                    { id: 'n-email', dur: '1.0s', begin: '0.15s' },
                  ] as { id: string; dur: string; begin: string }[]
                ).map(({ id, dur, begin }) => (
                  <circle key={id} r={4.5} fill={COPPER} opacity={0.9}>
                    <animateMotion
                      dur={dur}
                      repeatCount="indefinite"
                      begin={begin}
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.6 1"
                    >
                      <mpath href={`#${id}`} />
                    </animateMotion>
                  </circle>
                ))}
              </g>

              {/* Return vermilion dot */}
              <g className="hero-anim" style={{ ...o(4) }}>
                <circle r={4.5} fill={ACCENT} opacity={0.92}>
                  <animateMotion
                    dur="1.4s"
                    repeatCount="indefinite"
                    begin="0s"
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines="0.4 0 0.6 1"
                  >
                    <mpath href="#n-ret" />
                  </animateMotion>
                </circle>
              </g>
            </svg>

            {/* ── Compose panel ── */}
            <Panel
              style={{ position: 'absolute', left: 0, top: 10, width: 260, height: 420, overflow: 'hidden', zIndex: 3 }}
            >
              <div
                style={{
                  padding: '10px 14px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <ChorusMark s={16} color={COPPER} />
                <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Sako</span>
                <span
                  style={{
                    marginLeft: 'auto',
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '2px 7px',
                    borderRadius: 3,
                    letterSpacing: '0.06em',
                    background: sent ? SUCCESS_L : ACCENT_L,
                    color: sent ? SUCCESS : COPPER,
                    transition: 'all 0.4s',
                  }}
                >
                  {sent ? 'SENT' : 'DRAFT'}
                </span>
              </div>
              <div style={{ padding: '12px 14px' }}>
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 10,
                    fontWeight: 600,
                    color: TEXT_DIS,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    marginBottom: 8,
                  }}
                >
                  Announcement
                </p>
                <p style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK, marginBottom: 4 }}>
                  {NET_MSG.title}
                  {step < 1 && (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 1,
                        height: 12,
                        background: INK,
                        marginLeft: 1,
                        animation: 'blink 1s step-end infinite',
                        verticalAlign: 'middle',
                      }}
                    />
                  )}
                </p>
                <div style={{ ...o(1) }}>
                  <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, lineHeight: 1.5, marginBottom: 6 }}>
                    {NET_MSG.body}
                  </p>
                  <p
                    style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS, fontStyle: 'italic', marginBottom: 12 }}
                  >
                    {NET_MSG.cta}
                  </p>
                </div>
                <div style={{ ...o(1), display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
                  {['Slack', 'Telegram', 'WhatsApp', 'Teams', 'Email'].map((p) => (
                    <div
                      key={p}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 3,
                        background: SURFACE_SUB,
                        border: `1px solid ${BORDER}`,
                        borderRadius: 3,
                        padding: '2px 6px',
                      }}
                    >
                      <PlatformIcon name={p} s={9} />
                      <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS }}>{p}</span>
                    </div>
                  ))}
                </div>
                <div style={{ ...o(1) }}>
                  <button
                    style={{
                      width: '100%',
                      border: 'none',
                      borderRadius: 4,
                      padding: '8px 0',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily: INTER,
                      background: sent ? SUCCESS : COPPER,
                      color: '#fff',
                      transition: 'all 0.5s',
                    }}
                  >
                    {sent ? '✓ Sent to all channels' : 'Format & Send →'}
                  </button>
                </div>
                <div style={{ ...o(2), marginTop: 10 }}>
                  <div style={{ background: SURFACE_SUB, borderRadius: 4, padding: '6px 8px' }}>
                    <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS }}>
                      Confirmation tracking on · Reminder every 24 h
                    </span>
                  </div>
                </div>
              </div>
            </Panel>

            {/* ── Slack card ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 284,
                top: 10,
                width: 216,
                height: 138,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3),
              }}
            >
              <div
                style={{
                  padding: '7px 10px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <SlackLogo s={12} />
                <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: INK }}>#api-updates</span>
                <span style={{ marginLeft: 'auto', fontFamily: INTER, fontSize: 8, color: TEXT_DIS }}>Slack</span>
              </div>
              <div style={{ padding: '8px 10px', background: '#111' }}>
                <div style={{ display: 'flex', gap: 5 }}>
                  <div style={{ width: 2, background: '#4A154B', borderRadius: 1, flexShrink: 0 }} />
                  <div>
                    <p
                      style={{ fontFamily: INTER, fontSize: 10.5, fontWeight: 700, color: '#E8E8E8', marginBottom: 2 }}
                    >
                      {NET_MSG.title}
                    </p>
                    <p style={{ fontFamily: INTER, fontSize: 9.5, color: '#999', lineHeight: 1.4 }}>
                      Upgrade by 30 Nov.
                    </p>
                    <div style={{ ...o(4), marginTop: 5 }}>
                      <span
                        style={{
                          fontFamily: INTER,
                          fontSize: 9,
                          background: SUCCESS_L,
                          border: `1px solid ${BORDER}`,
                          borderRadius: 3,
                          padding: '2px 7px',
                          color: SUCCESS,
                        }}
                      >
                        ✓ Done
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Panel>

            {/* ── Telegram card ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 512,
                top: 10,
                width: 216,
                height: 138,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3),
              }}
            >
              <div
                style={{
                  padding: '7px 10px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <TelegramLogo s={12} />
                <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: INK }}>API Updates</span>
                <span style={{ marginLeft: 'auto', fontFamily: INTER, fontSize: 8, color: TEXT_DIS }}>Telegram</span>
              </div>
              <div
                style={{ padding: '7px 9px', background: '#131E2E', display: 'flex', flexDirection: 'column', gap: 5 }}
              >
                <div style={{ background: '#2AABEE', borderRadius: '8px 8px 2px 8px', padding: '6px 8px' }}>
                  <p style={{ fontFamily: INTER, fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 2 }}>
                    {NET_MSG.title}
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 9, color: 'rgba(255,255,255,0.85)' }}>Upgrade by 30 Nov.</p>
                </div>
                <div
                  style={{
                    ...oh(4, '34px'),
                    background: '#232323',
                    borderRadius: '8px 8px 8px 2px',
                    padding: '5px 8px',
                    alignSelf: 'flex-end',
                  }}
                >
                  <p style={{ fontFamily: INTER, fontSize: 9, color: '#E8E8E8' }}>Does this include our EU team?</p>
                </div>
              </div>
            </Panel>

            {/* ── WhatsApp card ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 740,
                top: 10,
                width: 240,
                height: 138,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3),
              }}
            >
              <div
                style={{
                  padding: '6px 10px',
                  background: '#122112',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  borderRadius: '9px 9px 0 0',
                }}
              >
                <WhatsAppLogo s={12} />
                <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: '#A3E6A9' }}>API Updates</span>
              </div>
              <div style={{ padding: '7px 9px', background: '#141A14' }}>
                <div
                  style={{
                    background: '#1B3A1B',
                    border: '1px solid #2A562A',
                    borderRadius: '8px 8px 2px 8px',
                    padding: '6px 8px',
                  }}
                >
                  <p style={{ fontFamily: INTER, fontSize: 10, fontWeight: 700, color: '#D9FDD3', marginBottom: 2 }}>
                    {NET_MSG.title}
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 9, color: 'rgba(217,253,211,0.75)', marginBottom: 4 }}>
                    Reply CONFIRM when done.
                  </p>
                  <div style={{ ...o(4) }}>
                    <p style={{ fontFamily: INTER, fontSize: 9, color: '#4ADE80' }}>✓ Sarah K. confirmed</p>
                  </div>
                </div>
              </div>
            </Panel>

            {/* ── Teams tile (small) ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 284,
                top: 160,
                width: 100,
                height: 64,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3, 0.06),
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  height: '100%',
                  padding: '8px',
                }}
              >
                <TeamsLogo s={18} />
                <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS }}>Teams</span>
                <div style={{ ...o(3), fontFamily: INTER, fontSize: 8, color: '#4ADE80' }}>✓ Delivered</div>
              </div>
            </Panel>

            {/* ── Email tile (small) ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 396,
                top: 160,
                width: 100,
                height: 64,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3, 0.06),
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  height: '100%',
                  padding: '8px',
                }}
              >
                <EmailIcon s={18} />
                <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS }}>Email</span>
                <div style={{ ...o(3), fontFamily: INTER, fontSize: 8, color: '#4ADE80' }}>✓ Delivered</div>
              </div>
            </Panel>

            {/* ── Responses panel (wide, below platforms) ── */}
            <Panel
              style={{
                position: 'absolute',
                left: 284,
                top: 236,
                width: 696,
                height: 316,
                overflow: 'hidden',
                zIndex: 3,
                ...og(3, 0.06),
              }}
            >
              <div
                style={{
                  padding: '10px 16px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Responses</span>
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 10,
                    color: ACCENT,
                    fontWeight: 500,
                    background: 'rgba(var(--color-brand-rgb), 0.15)',
                    padding: '2px 7px',
                    borderRadius: 3,
                  }}
                >
                  Live
                </span>
                <span style={{ marginLeft: 'auto', fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>
                  Infrastructure upgrade to v3.2
                </span>
              </div>
              <div style={{ padding: '12px 16px' }}>
                {/* Marco's question */}
                <div style={{ ...oh(5, '110px') }}>
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'flex-start',
                      paddingBottom: 10,
                      borderBottom: `1px solid ${BORDER}`,
                      marginBottom: 10,
                    }}
                  >
                    <TelegramLogo s={13} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Marco B.</span>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>10:18</span>
                          <span
                            style={{
                              fontFamily: INTER,
                              fontSize: 9,
                              color: WARNING,
                              fontWeight: 600,
                              background: 'rgba(180,83,9,0.16)',
                              padding: '1px 6px',
                              borderRadius: 3,
                            }}
                          >
                            Question
                          </span>
                        </div>
                      </div>
                      <p style={{ fontFamily: INTER, fontSize: 12, color: TEXT_SUB, lineHeight: 1.4 }}>
                        Does this launch include our EU team?
                      </p>
                    </div>
                  </div>
                </div>

                {/* Team reply */}
                <div style={{ ...oh(6, '100px') }}>
                  <div
                    style={{
                      background: SURFACE_SUB,
                      border: `1px solid ${BORDER}`,
                      borderRadius: 6,
                      padding: '10px 12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: '50%',
                          background: ACCENT,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 8,
                          color: '#fff',
                          fontWeight: 700,
                          fontFamily: INTER,
                        }}
                      >
                        Y
                      </span>
                      <span style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>
                        Replying to Marco via Telegram
                      </span>
                      <span
                        style={{
                          marginLeft: 'auto',
                          fontFamily: INTER,
                          fontSize: 9,
                          color: SUCCESS,
                          background: SUCCESS_L,
                          padding: '1px 6px',
                          borderRadius: 3,
                        }}
                      >
                        Resolved
                      </span>
                    </div>
                    <p style={{ fontFamily: INTER, fontSize: 12, color: INK, lineHeight: 1.5 }}>
                      Yes. Your EU team is included. Here&apos;s the checklist.
                    </p>
                  </div>
                </div>

                {/* Empty-state hint */}
                {step < 5 && (
                  <p style={{ fontFamily: INTER, fontSize: 12, color: TEXT_DIS, textAlign: 'center', marginTop: 20 }}>
                    Partner replies appear here as they arrive
                  </p>
                )}

                {/* Confirmation progress */}
                <div
                  style={{
                    ...og(3, 0.1),
                    marginTop: 12,
                    paddingTop: step >= 5 ? 12 : 0,
                    borderTop: step >= 5 ? `1px solid ${BORDER}` : 'none',
                    transition: 'all 0.5s',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>Confirmations</span>
                    <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: INK }}>
                      {step >= 6 ? '2' : step >= 5 ? '1' : '0'} of 12
                    </span>
                  </div>
                  <div style={{ background: SURFACE_SUB, borderRadius: 99, height: 4, overflow: 'hidden' }}>
                    <div
                      style={{
                        background: SUCCESS,
                        height: '100%',
                        borderRadius: 99,
                        width: step >= 6 ? '17%' : step >= 5 ? '8%' : '0%',
                        transition: 'width 1.5s ease',
                      }}
                    />
                  </div>
                </div>
              </div>
            </Panel>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 6, alignItems: 'center', marginTop: 20 }}>
            {Array.from({ length: MAX + 1 }, (_, i) => (
              <button
                key={i}
                onClick={() => setStep(i)}
                aria-label={`Step ${i + 1}`}
                style={{
                  width: step === i ? 20 : 6,
                  height: 6,
                  borderRadius: 99,
                  background: step === i ? COPPER : BORDER,
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'all 0.25s',
                }}
              />
            ))}
          </div>
          <p
            style={{
              textAlign: 'center',
              fontFamily: INTER,
              fontSize: 9,
              color: TEXT_DIS,
              letterSpacing: '0.04em',
              marginTop: 12,
              paddingBottom: 8,
            }}
          >
            Simulated demonstration — fictional scenario
          </p>
        </div>

        {/* ── Mobile simplified ── */}
        <div
          className="dk-mobile"
          style={{ maxWidth: 420, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Panel style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '10px 14px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <ChorusMark s={16} color={COPPER} />
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Sako</span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: 3,
                  background: ACCENT_L,
                  color: COPPER,
                }}
              >
                DRAFT
              </span>
            </div>
            <div style={{ padding: '12px 14px' }}>
              <p style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK, marginBottom: 4 }}>
                {NET_MSG.title}
              </p>
              <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, lineHeight: 1.5, marginBottom: 10 }}>
                {NET_MSG.body.slice(0, 60)}…
              </p>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
                {['Slack', 'Telegram', 'WhatsApp'].map((p) => (
                  <div
                    key={p}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 3,
                      background: SURFACE_SUB,
                      border: `1px solid ${BORDER}`,
                      borderRadius: 3,
                      padding: '2px 6px',
                    }}
                  >
                    <PlatformIcon name={p} s={9} />
                    <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS }}>{p}</span>
                  </div>
                ))}
              </div>
              <div
                style={{
                  background: COPPER,
                  color: '#fff',
                  borderRadius: 4,
                  padding: '8px',
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 600,
                  fontFamily: INTER,
                }}
              >
                Format & Send →
              </div>
            </div>
          </Panel>
          <Panel style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '7px 10px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <SlackLogo s={12} />
              <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: INK }}>#api-updates</span>
            </div>
            <div style={{ padding: '8px 10px', background: '#111' }}>
              <p style={{ fontFamily: INTER, fontSize: 10.5, fontWeight: 700, color: '#E8E8E8', marginBottom: 2 }}>
                {NET_MSG.title}
              </p>
              <p style={{ fontFamily: INTER, fontSize: 9.5, color: '#999' }}>
                Upgrade by 30 Nov. Reply CONFIRM when done.
              </p>
            </div>
          </Panel>
          <Panel style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '10px 14px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Responses</span>
              <span
                style={{
                  fontFamily: INTER,
                  fontSize: 10,
                  color: ACCENT,
                  fontWeight: 500,
                  background: 'rgba(var(--color-brand-rgb), 0.15)',
                  padding: '2px 7px',
                  borderRadius: 3,
                }}
              >
                Live
              </span>
            </div>
            <div style={{ padding: '10px 14px', display: 'flex', gap: 8 }}>
              <TelegramLogo s={12} />
              <div>
                <p style={{ fontFamily: INTER, fontSize: 11, fontWeight: 600, color: INK }}>Marco B.</p>
                <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB }}>Does this include our EU team?</p>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ─── Platform strip ────────────────────────────────────────────────────── */
const STRIP_ITEMS = [
  { name: 'Slack', desc: 'Workspace channels' },
  { name: 'Telegram', desc: 'Groups & channels' },
  { name: 'WhatsApp', desc: 'Business API' },
  { name: 'Discord', desc: 'Server channels' },
  { name: 'Teams', desc: 'Team channels' },
  { name: 'Email', desc: 'Formatted delivery' },
  { name: 'SMS', desc: 'Two-way messaging' },
];
function PlatformStrip() {
  const items = [...STRIP_ITEMS, ...STRIP_ITEMS];
  return (
    <div
      style={{
        background: SURFACE,
        borderTop: `1px solid ${BORDER}`,
        borderBottom: `1px solid ${BORDER}`,
        padding: '26px 0',
        overflow: 'hidden',
      }}
    >
      <div className="strip-outer">
        <div className="ticker-track" style={{ gap: 0 }}>
          {items.map((item, i) => (
            <div
              key={i}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '0 40px',
                borderRight: `1px solid ${BORDER}`,
                flexShrink: 0,
              }}
            >
              <PlatformIcon name={item.name} s={18} />
              <div>
                <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 600, color: INK, margin: 0 }}>{item.name}</p>
                <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, margin: 0 }}>{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Public demo ───────────────────────────────────────────────────────── */
const DEMO_DEFAULT = `We're upgrading our infrastructure to v3.2 on December 1st.

Please review the migration guide before then. No action needed if you're already on v3.x.

Reply CONFIRM when you're done.`;
const DEMO_PLATFORMS = ['Slack', 'Telegram', 'WhatsApp', 'Email'] as const;
type DemoPlatform = (typeof DEMO_PLATFORMS)[number];

function DemoPreview({ text, platform }: { text: string; platform: DemoPlatform }) {
  const lines = text.split('\n').filter((l) => l.trim());
  const title = lines[0] ?? '';
  const body = lines.slice(1).join('\n').trim();
  if (platform === 'Slack')
    return (
      <div style={{ background: '#F8F8F8', borderRadius: 8, padding: '12px 14px', border: '1px solid #E4E4E4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
          <SlackLogo s={16} />
          <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: '#1D1C1D' }}>#announcements</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ width: 3, background: '#4A154B', borderRadius: 2, flexShrink: 0 }} />
          <div>
            <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: '#1D1C1D', marginBottom: 4 }}>
              {title}
            </p>
            {body && (
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 12.5,
                  color: '#1D1C1D',
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {body}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  if (platform === 'Telegram')
    return (
      <div style={{ background: '#E8F4FD', borderRadius: 8, padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
          <TelegramLogo s={16} />
          <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: '#0088CC' }}>
            Announcement channel
          </span>
        </div>
        <div
          style={{
            background: '#2AABEE',
            borderRadius: '12px 12px 4px 12px',
            padding: '10px 12px',
            display: 'inline-block',
            maxWidth: '100%',
          }}
        >
          <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{title}</p>
          {body && (
            <p
              style={{
                fontFamily: INTER,
                fontSize: 12,
                color: 'rgba(255,255,255,0.92)',
                lineHeight: 1.55,
                whiteSpace: 'pre-wrap',
              }}
            >
              {body}
            </p>
          )}
        </div>
      </div>
    );
  if (platform === 'WhatsApp')
    return (
      <div style={{ background: '#ECE5DD', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ background: '#075E54', padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 7 }}>
          <WhatsAppLogo s={16} />
          <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: '#fff' }}>Updates</span>
        </div>
        <div style={{ padding: '8px 12px' }}>
          <div style={{ background: '#D9FDD3', borderRadius: '12px 12px 4px 12px', padding: '10px 12px' }}>
            <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: '#111B21', marginBottom: 4 }}>
              {title}
            </p>
            {body && (
              <p
                style={{ fontFamily: INTER, fontSize: 12, color: '#111B21', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}
              >
                {body}
              </p>
            )}
            <p style={{ fontFamily: INTER, fontSize: 10, color: '#667781', textAlign: 'right', marginTop: 4 }}>✓✓</p>
          </div>
        </div>
      </div>
    );
  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 8, overflow: 'hidden', fontFamily: INTER }}>
      <div style={{ background: SURFACE_SUB, padding: '8px 14px', borderBottom: `1px solid ${BORDER}` }}>
        <p style={{ fontSize: 11, color: TEXT_SUB, margin: 0 }}>
          <strong style={{ color: INK }}>Subject:</strong> {title}
        </p>
      </div>
      <div style={{ padding: '14px 16px' }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: INK, marginBottom: 8 }}>{title}</p>
        {body && <p style={{ fontSize: 13, color: INK_MED, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{body}</p>}
      </div>
    </div>
  );
}
function PublicDemo() {
  const [text, setText] = useState(DEMO_DEFAULT);
  const [tab, setTab] = useState<DemoPlatform>('Slack');
  const [sent, setSent] = useState(false);
  return (
    <div
      id="demo"
      style={{
        background: BG,
        borderTop: `1px solid ${BORDER}`,
        borderBottom: `1px solid ${BORDER}`,
        padding: '80px 24px',
      }}
    >
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        <div style={{ marginBottom: 36, textAlign: 'center' }}>
          <p className="sec-label">Try it yourself</p>
          <h2 className="sec-h2" style={{ margin: '0 auto 12px' }}>
            No account needed
          </h2>
          <p className="sec-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
            Type your announcement and see how it formats natively for each platform.
          </p>
        </div>
        <div className="demo-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <label
              style={{
                fontFamily: INTER,
                fontSize: 11,
                fontWeight: 600,
                color: TEXT_SUB,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                display: 'block',
                marginBottom: 8,
              }}
            >
              Your announcement
            </label>
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSent(false);
              }}
              rows={9}
              style={{
                width: '100%',
                padding: '12px 14px',
                border: `1px solid ${BORDER_STR}`,
                borderRadius: 6,
                fontSize: 13,
                fontFamily: INTER,
                color: INK,
                background: SURFACE,
                resize: 'none',
                outline: 'none',
                lineHeight: 1.6,
                boxSizing: 'border-box',
                transition: 'border-color 150ms',
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = ACCENT)}
              onBlur={(e) => (e.currentTarget.style.borderColor = BORDER_STR)}
            />
            {sent && (
              <div
                style={{
                  background: SUCCESS_L,
                  border: '1px solid #A7F3D0',
                  borderRadius: 6,
                  padding: '10px 14px',
                  marginTop: 12,
                  fontFamily: INTER,
                  fontSize: 13,
                  color: SUCCESS,
                }}
              >
                ✓ Preview send simulated — this is a demonstration only.
              </div>
            )}
            <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
              <button
                onClick={() => setSent(true)}
                style={{
                  background: INK,
                  color: '#fff',
                  border: 'none',
                  borderRadius: 4,
                  padding: '10px 20px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: INTER,
                }}
              >
                Preview send
              </button>
              <button
                onClick={() => {
                  setText(DEMO_DEFAULT);
                  setSent(false);
                }}
                style={{
                  background: 'none',
                  color: TEXT_SUB,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 4,
                  padding: '10px 14px',
                  fontSize: 13,
                  cursor: 'pointer',
                  fontFamily: INTER,
                }}
              >
                Reset
              </button>
            </div>
          </div>
          <div>
            <label
              style={{
                fontFamily: INTER,
                fontSize: 11,
                fontWeight: 600,
                color: TEXT_SUB,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                display: 'block',
                marginBottom: 8,
              }}
            >
              Native preview
            </label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
              {DEMO_PLATFORMS.map((p) => (
                <button
                  key={p}
                  onClick={() => setTab(p)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    fontFamily: INTER,
                    border: `1px solid ${tab === p ? BORDER_STR : BORDER}`,
                    background: tab === p ? SURFACE_SUB : SURFACE,
                    color: tab === p ? INK : TEXT_SUB,
                    transition: 'all 100ms',
                  }}
                >
                  <PlatformIcon name={p} s={12} />
                  {p}
                </button>
              ))}
            </div>
            <DemoPreview text={text} platform={tab} />
            <p style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS, marginTop: 10 }}>
              Formatting is applied automatically. No markup needed in your source message.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SCENE 3 — Partner replies workspace
   "The question comes back. Your answer reaches them."
   ═══════════════════════════════════════════════════════════════════════════ */
const CONV_LIST = [
  {
    platform: 'WhatsApp',
    who: 'Sarah K.',
    preview: 'CONFIRM',
    time: '10:22',
    tag: 'Confirmed',
    tc: SUCCESS,
    tb: SUCCESS_L,
  },
  {
    platform: 'Telegram',
    who: 'Marco B.',
    preview: 'Does this include our EU team?',
    time: '10:18',
    tag: 'Question',
    tc: WARNING,
    tb: WARNING_L,
  },
  {
    platform: 'Slack',
    who: 'Dev Team',
    preview: 'Migration script throws 403 on /auth.',
    time: '10:35',
    tag: 'Technical',
    tc: '#B91C1C',
    tb: '#FEE2E2',
  },
  {
    platform: 'Telegram',
    who: 'Alex R.',
    preview: 'Will v2 get security patches post-30 Nov?',
    time: '10:41',
    tag: 'Question',
    tc: WARNING,
    tb: WARNING_L,
  },
  {
    platform: 'WhatsApp',
    who: 'Priya M.',
    preview: 'CONFIRM',
    time: '10:44',
    tag: 'Confirmed',
    tc: SUCCESS,
    tb: SUCCESS_L,
  },
];
const REP_DUR = 2600;

function PartnerRepliesScene() {
  const [step, setStep] = useState(0);
  const [selIdx, setSelIdx] = useState(1); // Marco selected
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const MAX = 4;

  useEffect(() => {
    timer.current = setInterval(() => setStep((s) => (s + 1) % (MAX + 1)), REP_DUR);
    return () => clearInterval(timer.current);
  }, []);

  const o = (n: number): React.CSSProperties => ({ opacity: step >= n ? 1 : 0, transition: 'opacity 0.55s ease' });
  const oh = (n: number, h = '120px'): React.CSSProperties => ({
    opacity: step >= n ? 1 : 0,
    maxHeight: step >= n ? h : '0',
    overflow: 'hidden',
    transition: 'opacity 0.55s ease, max-height 0.6s ease',
  });

  return (
    <div style={{ padding: '80px 24px', background: SURFACE_SUB, borderTop: `1px solid ${BORDER}` }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 44 }}>
          <p className="sec-label">Partner replies</p>
          <h2 className="sec-h2">
            The question comes back.
            <br />
            <span style={{ color: ACCENT }}>Your answer reaches them.</span>
          </h2>
          <p className="sec-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
            Replies from all platforms appear in one view. Reply from here and, where the platform supports it, your
            response threads back into the original conversation.
          </p>
        </div>

        {/* Desktop 3-panel */}
        <div
          className="sc-desktop"
          style={{
            background: SURFACE,
            border: `1px solid ${BORDER}`,
            borderRadius: 10,
            boxShadow: '0 2px 6px rgba(15,14,12,0.06), 0 8px 20px rgba(15,14,12,0.04)',
            overflow: 'hidden',
            display: 'grid',
            gridTemplateColumns: '220px 1fr 240px',
          }}
        >
          {/* Column 1: Conversation list */}
          <div style={{ borderRight: `1px solid ${BORDER}` }}>
            <div
              style={{
                padding: '10px 14px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>All responses</span>
              <span style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>Live</span>
            </div>
            {CONV_LIST.map((c, i) => (
              <div
                key={i}
                className={`conv-row${selIdx === i ? ' selected' : ''}`}
                onClick={() => setSelIdx(i)}
                style={{
                  borderBottom: i < CONV_LIST.length - 1 ? `1px solid ${BORDER}` : 'none',
                  borderLeft: selIdx === i ? `3px solid ${ACCENT}` : '3px solid transparent',
                }}
              >
                <PlatformIcon name={c.platform} s={14} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                    <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>{c.who}</span>
                    <span style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS, flexShrink: 0 }}>{c.time}</span>
                  </div>
                  <p
                    style={{
                      fontFamily: INTER,
                      fontSize: 11,
                      color: TEXT_SUB,
                      lineHeight: 1.3,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.preview}
                  </p>
                </div>
                {/* Resolved badge at step 4 if Marco */}
                {i === 1 && step >= 4 ? (
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 9,
                      fontWeight: 600,
                      background: SUCCESS_L,
                      color: SUCCESS,
                      padding: '1px 5px',
                      borderRadius: 3,
                      flexShrink: 0,
                    }}
                  >
                    Resolved
                  </span>
                ) : (
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 9,
                      fontWeight: 600,
                      flexShrink: 0,
                      background: c.tb,
                      color: c.tc,
                      padding: '1px 5px',
                      borderRadius: 3,
                    }}
                  >
                    {c.tag}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Column 2: Thread */}
          <div style={{ borderRight: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                padding: '10px 16px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <TelegramLogo s={14} />
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Marco B. — Telegram</span>
              <span style={{ marginLeft: 'auto', fontFamily: INTER, fontSize: 10, color: TEXT_DIS }}>
                API Updates channel
              </span>
            </div>
            <div style={{ flex: 1, padding: '16px 16px 8px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Incoming question */}
              <div style={{ display: 'flex', gap: 8 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: '#2AABEE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#fff',
                    flexShrink: 0,
                    fontFamily: INTER,
                  }}
                >
                  M
                </div>
                <div>
                  <div
                    style={{
                      background: '#E8F4FD',
                      borderRadius: '10px 10px 10px 2px',
                      padding: '8px 12px',
                      maxWidth: 320,
                    }}
                  >
                    <p style={{ fontFamily: INTER, fontSize: 12, color: INK, lineHeight: 1.5 }}>
                      Does this launch include our EU team?
                    </p>
                  </div>
                  <p style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS, marginTop: 3 }}>10:18 · via Telegram</p>
                </div>
              </div>

              {/* Typing indicator (step 2) */}
              <div style={{ ...o(2), display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <div>
                  {step < 3 ? (
                    <div
                      style={{
                        background: SURFACE_SUB,
                        border: `1px solid ${BORDER}`,
                        borderRadius: '10px 10px 2px 10px',
                        padding: '8px 12px',
                        display: 'flex',
                        gap: 4,
                        alignItems: 'center',
                      }}
                    >
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: '50%',
                            background: TEXT_DIS,
                            display: 'inline-block',
                            animation: `pulse 1.2s ease ${i * 0.2}s infinite`,
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        background: INK,
                        borderRadius: '10px 10px 2px 10px',
                        padding: '8px 12px',
                        maxWidth: 300,
                      }}
                    >
                      <p style={{ fontFamily: INTER, fontSize: 12, color: '#fff', lineHeight: 1.5 }}>
                        Yes. Your EU team is included. Here&apos;s the checklist.
                      </p>
                    </div>
                  )}
                  <p style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS, marginTop: 3, textAlign: 'right' }}>
                    {step >= 3 ? 'Sent · via Telegram thread' : 'Typing…'}
                  </p>
                </div>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: ACCENT,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#fff',
                    flexShrink: 0,
                    fontFamily: INTER,
                  }}
                >
                  Y
                </div>
              </div>

              {/* Resolution row */}
              <div style={{ ...oh(4, '40px') }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    background: SUCCESS_L,
                    border: `1px solid #A7F3D0`,
                    borderRadius: 6,
                  }}
                >
                  <span style={{ fontFamily: INTER, fontSize: 11, color: SUCCESS }}>
                    ✓ Resolved — reply sent to Marco on Telegram
                  </span>
                </div>
              </div>
            </div>

            {/* Reply composer */}
            <div style={{ padding: '12px 16px', borderTop: `1px solid ${BORDER}` }}>
              <div
                style={{
                  border: `1px solid ${BORDER_STR}`,
                  borderRadius: 6,
                  padding: '8px 12px',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  background: step >= 3 ? SUCCESS_L : SURFACE,
                }}
              >
                <p style={{ fontFamily: INTER, fontSize: 12, color: step >= 3 ? SUCCESS : TEXT_DIS, flex: 1 }}>
                  {step >= 3 ? '✓ Reply sent to Telegram' : 'Type your reply…'}
                </p>
                <button
                  style={{
                    background: step >= 3 ? SUCCESS : INK,
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    padding: '5px 12px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: INTER,
                    transition: 'all 0.4s',
                  }}
                >
                  {step >= 3 ? 'Sent' : 'Send →'}
                </button>
              </div>
              <p style={{ fontFamily: INTER, fontSize: 9, color: TEXT_DIS, marginTop: 6 }}>
                Telegram supports threaded replies where the platform allows it.
              </p>
            </div>
          </div>

          {/* Column 3: Native platform preview */}
          <div style={{ padding: '12px' }}>
            <p
              style={{
                fontFamily: INTER,
                fontSize: 10,
                fontWeight: 600,
                color: TEXT_DIS,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: 10,
              }}
            >
              On Telegram
            </p>
            <div style={{ background: '#E8F4FD', borderRadius: 8, overflow: 'hidden' }}>
              <div
                style={{ background: '#1E88C8', padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <TelegramLogo s={12} />
                <span style={{ fontFamily: INTER, fontSize: 10, fontWeight: 600, color: '#fff' }}>API Updates</span>
              </div>
              <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ background: '#2AABEE', borderRadius: '8px 8px 2px 8px', padding: '6px 8px' }}>
                  <p style={{ fontFamily: INTER, fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 1 }}>
                    Infrastructure upgrade to v3.2
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 9, color: 'rgba(255,255,255,0.85)' }}>Upgrade by 30 Nov.</p>
                </div>
                <div
                  style={{
                    background: '#F0F0F0',
                    borderRadius: '8px 8px 8px 2px',
                    padding: '6px 8px',
                    alignSelf: 'flex-end',
                  }}
                >
                  <p style={{ fontFamily: INTER, fontSize: 9, color: '#333' }}>Does this include our EU team?</p>
                </div>
                <div
                  style={{
                    ...oh(3, '50px'),
                    background: '#2AABEE',
                    borderRadius: '8px 8px 2px 8px',
                    padding: '6px 8px',
                  }}
                >
                  <p style={{ fontFamily: INTER, fontSize: 9, fontWeight: 600, color: '#fff', marginBottom: 1 }}>
                    Sako
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 9, color: 'rgba(255,255,255,0.9)' }}>
                    Yes. Your EU team is included.
                  </p>
                </div>
              </div>
            </div>
            <div style={{ ...oh(3, '50px'), marginTop: 10 }}>
              <div style={{ background: SUCCESS_L, border: `1px solid #A7F3D0`, borderRadius: 6, padding: '8px 10px' }}>
                <p style={{ fontFamily: INTER, fontSize: 10, color: SUCCESS, fontWeight: 600 }}>
                  ✓ Delivered to Telegram thread
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile: stacked panels */}
        <div className="sc-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Panel style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '10px 14px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <TelegramLogo s={14} />
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>Marco B. — Telegram</span>
            </div>
            <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ background: '#E8F4FD', borderRadius: '10px 10px 10px 2px', padding: '8px 12px' }}>
                <p style={{ fontFamily: INTER, fontSize: 12, color: INK }}>Does this include our EU team?</p>
              </div>
              <div
                style={{
                  background: INK,
                  borderRadius: '10px 10px 2px 10px',
                  padding: '8px 12px',
                  alignSelf: 'flex-end',
                }}
              >
                <p style={{ fontFamily: INTER, fontSize: 12, color: '#fff' }}>Yes. Your EU team is included.</p>
              </div>
              <div style={{ background: SUCCESS_L, border: `1px solid #A7F3D0`, borderRadius: 6, padding: '6px 10px' }}>
                <p style={{ fontFamily: INTER, fontSize: 11, color: SUCCESS }}>✓ Reply sent to Telegram</p>
              </div>
            </div>
          </Panel>
        </div>

        {/* Step controls */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, alignItems: 'center', marginTop: 24 }}>
          {Array.from({ length: MAX + 1 }, (_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              aria-label={`Step ${i + 1}`}
              style={{
                width: step === i ? 18 : 6,
                height: 6,
                borderRadius: 99,
                background: step === i ? ACCENT : BORDER_STR,
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                transition: 'all 0.25s',
              }}
            />
          ))}
        </div>
        <p style={{ textAlign: 'center', fontFamily: INTER, fontSize: 9, color: TEXT_DIS, marginTop: 8 }}>
          Simulated demonstration — fictional scenario
        </p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SCENE 2 — Confirmation tracking
   "Know who's ready. Follow up with who isn't."
   Partners: 12 total. Initially 9 confirmed, 3 pending.
   Animation: Jasper Tech confirms → 10/12. Reminder targets Knox + Luma (2).
   ═══════════════════════════════════════════════════════════════════════════ */
type PartnerStatus = 'confirmed' | 'pending' | 'confirming';
interface Partner {
  name: string;
  platform: string;
  status: PartnerStatus;
  time: string;
}

const PARTNERS_BASE: Partner[] = [
  { name: 'Acme Corp', platform: 'Slack', status: 'confirmed', time: '10:22' },
  { name: 'Bright Labs', platform: 'Telegram', status: 'confirmed', time: '10:31' },
  { name: 'Castelo Systems', platform: 'WhatsApp', status: 'confirmed', time: '11:04' },
  { name: 'Dune Partners', platform: 'Teams', status: 'confirmed', time: '10:58' },
  { name: 'Ember Co', platform: 'Slack', status: 'confirmed', time: '11:12' },
  { name: 'Jasper Tech', platform: 'Telegram', status: 'pending', time: '' },
  { name: 'Knox Partners', platform: 'WhatsApp', status: 'pending', time: '' },
  { name: 'Luma Digital', platform: 'Teams', status: 'pending', time: '' },
];
// 5 more confirmed above (Fern, Grid, Hartwood, Idris, Falk) = 9 total
const CONF_DUR = 2800;

function ConfirmationTrackingScene() {
  const [step, setStep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const MAX = 4;

  useEffect(() => {
    timer.current = setInterval(() => setStep((s) => (s + 1) % (MAX + 1)), CONF_DUR);
    return () => clearInterval(timer.current);
  }, []);

  const oh = (n: number, h = '100px'): React.CSSProperties => ({
    opacity: step >= n ? 1 : 0,
    maxHeight: step >= n ? h : '0',
    overflow: 'hidden',
    transition: 'opacity 0.55s ease, max-height 0.6s ease',
  });

  // Jasper Tech confirms at step 2
  const jasperConfirmed = step >= 2;
  const confirmedCount: number = jasperConfirmed ? 10 : 9;
  const pct = Math.round((confirmedCount / 12) * 100);

  const partnerList: Partner[] = PARTNERS_BASE.map((p) =>
    p.name === 'Jasper Tech' && jasperConfirmed ? { ...p, status: 'confirmed', time: '11:52' } : p,
  );

  return (
    <div style={{ padding: '80px 24px', background: BG }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div
          className="two-col-grid"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 56, alignItems: 'start' }}
        >
          {/* Copy */}
          <div style={{ paddingTop: 8 }}>
            <p className="sec-label">Confirmation tracking</p>
            <h2 className="sec-h2">
              Know who&apos;s ready.
              <br />
              <span style={{ color: ACCENT }}>Follow up with who isn&apos;t.</span>
            </h2>
            <p className="sec-sub">
              Track confirmations per partner, per announcement. Set a deadline and a reminder interval — Sako re-sends
              automatically until everyone has confirmed or the deadline passes.
            </p>
            <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {[
                [
                  "Targets only who hasn't confirmed",
                  "Follow-up reminders go only to partners who haven't responded. Partners who have confirmed are excluded automatically.",
                ],
                [
                  'No spreadsheet needed',
                  'Confirmation progress is tracked in real time per partner, per announcement. Export a full audit trail at any time.',
                ],
                [
                  'Configurable interval and deadline',
                  'Set reminders every hour, 24 hours, or any interval you choose. The cycle stops when your deadline arrives.',
                ],
              ].map(([h, d]) => (
                <div key={h}>
                  <p style={{ fontFamily: INTER, fontSize: 14, fontWeight: 600, color: INK, marginBottom: 4 }}>{h}</p>
                  <p style={{ fontFamily: INTER, fontSize: 14, color: TEXT_SUB, lineHeight: 1.6 }}>{d}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Interface card */}
          <div style={{ position: 'relative' }}>
            <Panel style={{ overflow: 'hidden' }}>
              {/* Announcement header */}
              <div style={{ padding: '14px 18px', borderBottom: `1px solid ${BORDER}` }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: 10,
                  }}
                >
                  <div>
                    <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: INK, marginBottom: 2 }}>
                      Infrastructure upgrade to v3.2
                    </p>
                    <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS }}>
                      Deadline: 30 Nov, 17:00 UTC · Reminder every 24 h
                    </p>
                  </div>
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: 4,
                      background: confirmedCount === 12 ? SUCCESS_L : ACCENT_L,
                      color: confirmedCount === 12 ? SUCCESS : ACCENT,
                    }}
                  >
                    {confirmedCount === 12 ? 'Complete' : 'In progress'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <div style={{ flex: 1, background: SURFACE_SUB, borderRadius: 99, height: 7, overflow: 'hidden' }}>
                    <div
                      style={{
                        background: SUCCESS,
                        height: '100%',
                        borderRadius: 99,
                        width: `${pct}%`,
                        transition: 'width 1.2s ease',
                      }}
                    />
                  </div>
                  <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 700, color: INK, flexShrink: 0 }}>
                    {confirmedCount}/12 confirmed
                  </span>
                </div>
              </div>

              {/* Partner rows */}
              {partnerList.map((p, i) => (
                <div
                  key={i}
                  className="conf-row"
                  style={{
                    background:
                      p.name === 'Jasper Tech' && step === 1
                        ? '#FFFBEB'
                        : p.name === 'Jasper Tech' && jasperConfirmed
                          ? SUCCESS_L
                          : undefined,
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      flexShrink: 0,
                      background: p.status === 'confirmed' ? SUCCESS_L : SURFACE_SUB,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'background 0.5s',
                    }}
                  >
                    {p.status === 'confirmed' ? (
                      <span style={{ fontSize: 13, color: SUCCESS }}>✓</span>
                    ) : (
                      <span style={{ fontFamily: INTER, fontSize: 8, color: TEXT_DIS }}>···</span>
                    )}
                  </div>
                  <PlatformIcon name={p.platform} s={14} />
                  <span style={{ fontFamily: INTER, fontSize: 13, color: INK, flex: 1 }}>{p.name}</span>
                  {p.status === 'confirmed' ? (
                    <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS }}>{p.time}</span>
                  ) : p.name === 'Jasper Tech' && step === 1 ? (
                    <span
                      style={{
                        fontFamily: INTER,
                        fontSize: 11,
                        color: WARNING,
                        fontWeight: 500,
                        animation: 'pulse 1s ease-in-out infinite',
                      }}
                    >
                      Confirming…
                    </span>
                  ) : (
                    <span
                      style={{
                        fontFamily: INTER,
                        fontSize: 11,
                        fontWeight: 500,
                        color: step >= 3 && p.name !== 'Jasper Tech' ? ACCENT : WARNING,
                        background: step >= 3 && p.name !== 'Jasper Tech' ? ACCENT_L : WARNING_L,
                        padding: '2px 8px',
                        borderRadius: 3,
                      }}
                    >
                      {step >= 3 && p.name !== 'Jasper Tech' ? 'Reminder queued' : 'Not confirmed yet'}
                    </span>
                  )}
                </div>
              ))}

              {/* Next reminder strip */}
              <div style={{ ...oh(3, '56px'), borderTop: `1px solid ${BORDER}` }}>
                <div
                  style={{ padding: '10px 18px', display: 'flex', alignItems: 'center', gap: 10, background: ACCENT_L }}
                >
                  <span style={{ fontFamily: INTER, fontSize: 18 }}>⏰</span>
                  <div>
                    <p style={{ fontFamily: INTER, fontSize: 11, fontWeight: 600, color: ACCENT, marginBottom: 1 }}>
                      Next reminder in 3 h 41 min
                    </p>
                    <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB }}>
                      Targeting Knox Partners &amp; Luma Digital — 2 partners remaining
                    </p>
                  </div>
                </div>
              </div>
            </Panel>

            {/* Floating detail panel — "Reminder being queued" (step 4) */}
            <div
              style={{
                position: 'absolute',
                bottom: -16,
                right: -16,
                opacity: step >= 4 ? 1 : 0,
                transform: step >= 4 ? 'translateY(0)' : 'translateY(8px)',
                transition: 'opacity 0.5s ease, transform 0.5s ease',
                pointerEvents: 'none',
              }}
            >
              <Panel
                style={{
                  width: 220,
                  padding: '10px 14px',
                  boxShadow: '0 8px 24px rgba(15,14,12,0.12), 0 2px 6px rgba(15,14,12,0.08)',
                }}
              >
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 10,
                    fontWeight: 600,
                    color: TEXT_DIS,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    marginBottom: 6,
                  }}
                >
                  Reminder queued
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <WhatsAppLogo s={12} />
                  <span style={{ fontFamily: INTER, fontSize: 12, color: INK }}>Knox Partners</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <TeamsLogo s={12} />
                  <span style={{ fontFamily: INTER, fontSize: 12, color: INK }}>Luma Digital</span>
                </div>
                <p style={{ fontFamily: INTER, fontSize: 10, color: SUCCESS, fontWeight: 500, marginTop: 6 }}>
                  ✓ Confirmed partners excluded
                </p>
              </Panel>
            </div>
          </div>
        </div>

        {/* Step controls */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, alignItems: 'center', marginTop: 36 }}>
          {Array.from({ length: MAX + 1 }, (_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              aria-label={`Step ${i + 1}`}
              style={{
                width: step === i ? 18 : 6,
                height: 6,
                borderRadius: 99,
                background: step === i ? ACCENT : BORDER_STR,
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                transition: 'all 0.25s',
              }}
            />
          ))}
        </div>
        <p style={{ textAlign: 'center', fontFamily: INTER, fontSize: 9, color: TEXT_DIS, marginTop: 8 }}>
          Simulated demonstration — fictional scenario
        </p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SCENE 4 — API health checks (planned feature)
   ═══════════════════════════════════════════════════════════════════════════ */
const HEALTH_DUR = 2200;
const HEALTH_MAX = 4;

function ApiHealthScene() {
  const [step, setStep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    timer.current = setInterval(() => setStep((s) => (s + 1) % (HEALTH_MAX + 1)), HEALTH_DUR);
    return () => clearInterval(timer.current);
  }, []);

  const checkFailed = step >= 1 && step <= 2;
  const alertFired = step >= 2;
  const recovered = step >= 3;
  const resolved = step >= 4;

  const checkLabel = step === 1 ? 'Checking…' : checkFailed && !recovered ? 'FAILED' : 'OK';
  const checkColor = step === 1 ? WARNING : checkFailed && !recovered ? ACCENT : SUCCESS;
  const checkBg = step === 1 ? WARNING_L : checkFailed && !recovered ? ACCENT_L : SUCCESS_L;

  return (
    <div style={{ padding: '80px 24px', background: BG, borderTop: `1px solid ${BORDER}` }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <p className="sec-label">API health checks</p>
          <h2 className="sec-h2">
            Catch the failure.
            <br />
            <span style={{ color: ACCENT }}>Reach the right team.</span>
          </h2>
          <p className="sec-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
            Monitor partner API endpoints on a schedule. When a response condition fails, Sako routes an alert directly
            to the configured team channel.
          </p>
        </div>

        {/* 3-panel demo — desktop */}
        <div
          className="sc-desktop"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr 1fr', gap: 16, marginBottom: 28 }}
        >
          {/* Panel 1: Monitor config */}
          <Panel>
            <div style={{ padding: '12px 16px', borderBottom: `1px solid ${BORDER}` }}>
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: TEXT_DIS,
                  margin: '0 0 2px',
                }}
              >
                Monitor
              </p>
              <p style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 700, color: INK, margin: 0 }}>
                api.example.com/health
              </p>
            </div>
            <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 9 }}>
              {(
                [
                  ['Method', 'GET'],
                  ['Interval', 'Every 60 s'],
                  ['Condition', 'status == "ok"'],
                  ['Alert to', '#ops-alerts'],
                  ['Partner', 'Acme Corp'],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS }}>{k}</span>
                  <span style={{ fontFamily: INTER, fontSize: 11, fontWeight: 600, color: INK }}>{v}</span>
                </div>
              ))}
              <div
                style={{
                  borderTop: `1px solid ${BORDER}`,
                  paddingTop: 9,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS }}>Status</span>
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 3,
                    color: step === 1 ? WARNING : checkFailed && !recovered ? ACCENT : resolved ? SUCCESS : SUCCESS,
                    background: step === 1 ? WARNING_L : checkFailed && !recovered ? ACCENT_L : SUCCESS_L,
                    transition: 'all 0.4s ease',
                  }}
                >
                  {step === 1
                    ? 'Checking…'
                    : checkFailed && !recovered
                      ? 'Alert active'
                      : resolved
                        ? 'Resolved'
                        : 'Active'}
                </span>
              </div>
            </div>
          </Panel>

          {/* Panel 2: Check result */}
          <Panel>
            <div
              style={{
                padding: '12px 16px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: TEXT_DIS,
                  margin: 0,
                }}
              >
                Last check result
              </p>
              <span
                style={{
                  fontFamily: INTER,
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: 3,
                  background: checkBg,
                  color: checkColor,
                  transition: 'all 0.4s ease',
                }}
              >
                {checkLabel}
              </span>
            </div>
            <div style={{ padding: '14px 16px' }}>
              {/* HTTP metadata */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                {(['GET', 'HTTP 200', '243 ms'] as string[]).map((t) => (
                  <span
                    key={t}
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 11,
                      background: SURFACE_SUB,
                      padding: '2px 7px',
                      borderRadius: 3,
                      color: INK,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
              {/* Response body */}
              <div
                style={{
                  background: '#1A1A1A',
                  borderRadius: 6,
                  padding: '12px 14px',
                  fontFamily: 'monospace',
                  fontSize: 12,
                  lineHeight: 1.8,
                  marginBottom: 10,
                }}
              >
                <span style={{ color: 'rgba(255,255,255,0.35)' }}>{'{'}</span>
                <br />
                <span style={{ paddingLeft: 14, color: 'rgba(255,255,255,0.5)' }}>"status": </span>
                <span
                  style={{
                    color: checkFailed && !recovered ? '#F87171' : '#4ADE80',
                    fontWeight: 600,
                    transition: 'color 0.4s ease',
                  }}
                >
                  &quot;{checkFailed && !recovered ? 'error' : 'ok'}&quot;
                </span>
                {checkFailed && !recovered && (
                  <>
                    <span style={{ color: 'rgba(255,255,255,0.35)' }}>,</span>
                    <br />
                    <span style={{ paddingLeft: 14, color: 'rgba(255,255,255,0.5)' }}>"message": </span>
                    <span style={{ color: '#FCD34D' }}>&quot;Database connection timeout&quot;</span>
                  </>
                )}
                <br />
                <span style={{ color: 'rgba(255,255,255,0.35)' }}>{'}'}</span>
              </div>
              {/* Condition result */}
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  background: checkFailed && !recovered ? ACCENT_L : step === 1 ? WARNING_L : SUCCESS_L,
                  border: `1px solid ${checkFailed && !recovered ? 'rgba(var(--color-brand-rgb), 0.2)' : step === 1 ? 'rgba(180,83,9,0.2)' : 'rgba(21,128,61,0.2)'}`,
                  transition: 'all 0.4s ease',
                }}
              >
                <span style={{ fontSize: 12 }}>{checkFailed && !recovered ? '✗' : step === 1 ? '…' : '✓'}</span>
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 11,
                    fontWeight: 600,
                    color: checkFailed && !recovered ? ACCENT : step === 1 ? WARNING : SUCCESS,
                  }}
                >
                  Condition: status == &quot;ok&quot;
                </span>
                <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, marginLeft: 'auto' }}>
                  {checkFailed && !recovered ? 'FAILED' : step === 1 ? 'Evaluating…' : 'PASSED'}
                </span>
              </div>
            </div>
          </Panel>

          {/* Panel 3: Slack alert */}
          <Panel>
            <div
              style={{
                padding: '12px 16px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <SlackLogo s={14} />
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: TEXT_DIS,
                  margin: 0,
                }}
              >
                #ops-alerts
              </p>
            </div>
            <div style={{ padding: '14px 16px', minHeight: 180 }}>
              {!alertFired ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: 140,
                    gap: 6,
                    opacity: 0.35,
                  }}
                >
                  <SlackLogo s={24} />
                  <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_DIS }}>No recent alerts</span>
                </div>
              ) : (
                <div style={{ opacity: 1, transition: 'opacity 0.5s ease' }}>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 5,
                        flexShrink: 0,
                        background: resolved ? SUCCESS_L : ACCENT_L,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'background 0.4s ease',
                      }}
                    >
                      <span style={{ fontSize: 14 }}>{resolved ? '✅' : '🚨'}</span>
                    </div>
                    <div>
                      <p style={{ fontFamily: INTER, fontSize: 12, fontWeight: 700, color: INK, margin: '0 0 1px' }}>
                        Sako
                      </p>
                      <p style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS, margin: 0 }}>Today at 14:22</p>
                    </div>
                  </div>
                  <div
                    style={{
                      borderLeft: `3px solid ${resolved ? SUCCESS : ACCENT}`,
                      paddingLeft: 10,
                      transition: 'border-color 0.4s ease',
                    }}
                  >
                    <p
                      style={{
                        fontFamily: INTER,
                        fontSize: 12,
                        fontWeight: 700,
                        margin: '0 0 4px',
                        color: resolved ? SUCCESS : ACCENT,
                        transition: 'color 0.4s ease',
                      }}
                    >
                      {resolved ? '✓ Monitor recovered' : '⚠ Monitor check failed'}
                    </p>
                    <p style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, lineHeight: 1.55, margin: 0 }}>
                      <strong style={{ color: INK }}>Endpoint:</strong> api.example.com/health
                      <br />
                      <strong style={{ color: INK }}>Partner:</strong> Acme Corp
                      <br />
                      <strong style={{ color: INK }}>Condition:</strong> status == &quot;ok&quot;
                      <br />
                      <strong style={{ color: INK }}>Result:</strong>{' '}
                      <span style={{ color: resolved ? SUCCESS : ACCENT }}>
                        {resolved ? 'status: "ok" — resolved' : 'status: "error" — failed'}
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>

        {/* Mobile simplified view */}
        <div className="sc-mobile" style={{ display: 'none', marginBottom: 24 }}>
          <Panel style={{ padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: 11,
                  background: SURFACE_SUB,
                  padding: '3px 8px',
                  borderRadius: 3,
                  color: INK,
                }}
              >
                GET
              </span>
              <span style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: INK }}>
                api.example.com/health
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <span
                style={{
                  fontFamily: INTER,
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: 4,
                  background: checkFailed && !recovered ? ACCENT_L : SUCCESS_L,
                  color: checkFailed && !recovered ? ACCENT : SUCCESS,
                }}
              >
                {checkFailed && !recovered ? '✗ FAILED' : '✓ OK'}
              </span>
              <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB, alignSelf: 'center' }}>
                status == &quot;ok&quot; condition
              </span>
            </div>
            {alertFired && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: resolved ? SUCCESS_L : ACCENT_L,
                  borderLeft: `3px solid ${resolved ? SUCCESS : ACCENT}`,
                }}
              >
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 12,
                    fontWeight: 600,
                    margin: 0,
                    color: resolved ? SUCCESS : ACCENT,
                  }}
                >
                  {resolved ? '✓ Alert resolved — #ops-alerts' : '⚠ Alert sent to #ops-alerts'}
                </p>
              </div>
            )}
          </Panel>
        </div>

        {/* Step dots */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
          {Array.from({ length: HEALTH_MAX + 1 }, (_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              aria-label={`Step ${i + 1}`}
              style={{
                width: step === i ? 18 : 6,
                height: 6,
                borderRadius: 99,
                background: step === i ? ACCENT : BORDER_STR,
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                transition: 'all 0.25s',
              }}
            />
          ))}
        </div>
        <p style={{ textAlign: 'center', fontFamily: INTER, fontSize: 9, color: TEXT_DIS, marginBottom: 52 }}>
          Simulated demonstration — fictional scenario
        </p>

        {/* Supporting detail cards */}
        <div className="three-col" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 20 }}>
          {(
            [
              [
                'Configurable intervals',
                'Check every 30 seconds, 5 minutes, or any interval your use case needs. Polling frequency is set per monitor.',
              ],
              [
                'Flexible conditions',
                'Match on HTTP status, response body fields, latency thresholds, or any combination. Multiple conditions per monitor.',
              ],
              [
                'Routed to the right team',
                'Each monitor routes alerts to a specific channel — configured alongside the monitor, not globally hardcoded.',
              ],
            ] as [string, string][]
          ).map(([head, body]) => (
            <div
              key={head}
              style={{ padding: '20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10 }}
            >
              <p style={{ fontFamily: INTER, fontSize: 14, fontWeight: 600, color: INK, marginBottom: 8 }}>{head}</p>
              <p style={{ fontFamily: INTER, fontSize: 14, color: TEXT_SUB, lineHeight: 1.65 }}>{body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SCENE 5 — Platform ecosystem
   ═══════════════════════════════════════════════════════════════════════════ */
const ECO_PLATFORMS = [
  { name: 'Slack', desc: 'Workspace channels', available: true },
  { name: 'Telegram', desc: 'Groups & channels', available: true },
  { name: 'WhatsApp', desc: 'Business API', available: true },
  { name: 'Teams', desc: 'Team channels', available: true },
  { name: 'Discord', desc: 'Server channels', available: true },
  { name: 'Email', desc: 'Formatted delivery', available: true },
  { name: 'SMS', desc: 'Two-way messaging', available: true },
  { name: 'Line', desc: 'Coming soon', available: false },
];

function PlatformEcosystem() {
  const [active, setActive] = useState('Slack');

  return (
    <div style={{ padding: '80px 24px', background: SURFACE_SUB, borderTop: `1px solid ${BORDER}` }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 44 }}>
          <p className="sec-label">Platform support</p>
          <h2 className="sec-h2">Meet your partners where they already are</h2>
          <p className="sec-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
            Connect the platforms your partners use. Sako formats your message natively for each one — no copy-pasting,
            no reformatting.
          </p>
        </div>

        {/* Tile grid */}
        <div
          className="four-col"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 36 }}
        >
          {ECO_PLATFORMS.map((p) => (
            <button
              key={p.name}
              className={`plat-tile${active === p.name ? ' pt-active' : ''}`}
              onClick={() => p.available && setActive(p.name)}
              style={{ opacity: p.available ? 1 : 0.5, cursor: p.available ? 'pointer' : 'default' }}
            >
              <PlatformIcon name={p.name} s={28} />
              <span style={{ fontFamily: INTER, fontSize: 13, fontWeight: 600, color: INK }}>{p.name}</span>
              <span style={{ fontFamily: INTER, fontSize: 11, color: TEXT_SUB }}>{p.desc}</span>
              {!p.available && (
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 9,
                    fontWeight: 600,
                    background: SURFACE_SUB,
                    color: TEXT_DIS,
                    padding: '1px 6px',
                    borderRadius: 3,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  Soon
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Native message preview (updates with selected platform) */}
        <div style={{ maxWidth: 560, margin: '0 auto' }}>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 11,
              fontWeight: 600,
              color: TEXT_DIS,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              marginBottom: 12,
              textAlign: 'center',
            }}
          >
            How your message looks on {active}
          </p>
          <DemoPreview
            text={`Infrastructure upgrade to v3.2\n\nUpgrade required by 30 Nov. Migration guide at docs.example.com/v3.\n\nReply CONFIRM when you're done.`}
            platform={
              active === 'Email'
                ? 'Email'
                : active === 'Telegram'
                  ? 'Telegram'
                  : active === 'WhatsApp'
                    ? 'WhatsApp'
                    : 'Slack'
            }
          />
          <p style={{ fontFamily: INTER, fontSize: 10, color: TEXT_DIS, textAlign: 'center', marginTop: 8 }}>
            Formatted automatically — no markup needed in your source message.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Getting started ───────────────────────────────────────────────────── */
const STEPS = [
  {
    n: '1',
    h: 'Connect your channels',
    body: 'Connect Slack, Telegram, WhatsApp, and more. Sako walks you through each integration.',
  },
  {
    n: '2',
    h: 'Write your message',
    body: 'Use plain language. Sako formats it natively for each platform — no templates required.',
  },
  {
    n: '3',
    h: 'Review and send',
    body: 'See native previews before you send. Deliver to every channel at once and track every confirmation from one place.',
  },
];
function GettingStarted() {
  return (
    <div style={{ padding: '80px 24px' }}>
      <div className="section" style={{ padding: 0 }}>
        <div style={{ textAlign: 'center', marginBottom: 44 }}>
          <p className="sec-label">Get started</p>
          <h2 className="sec-h2">Up and running in 3 steps</h2>
        </div>
        <div
          className="steps-grid"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 24, maxWidth: 860, margin: '0 auto' }}
        >
          {STEPS.map((s) => (
            <div key={s.n} style={{ textAlign: 'center' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  background: SURFACE,
                  border: `2px solid ${ACCENT}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: DISPLAY_FONT,
                  fontSize: 17,
                  fontWeight: 700,
                  color: ACCENT,
                  marginBottom: 14,
                }}
              >
                {s.n}
              </div>
              <h3
                style={{
                  fontFamily: INTER,
                  fontSize: 15,
                  fontWeight: 600,
                  color: INK,
                  marginBottom: 8,
                  letterSpacing: '-0.01em',
                }}
              >
                {s.h}
              </h3>
              <p style={{ fontFamily: INTER, fontSize: 14, color: TEXT_SUB, lineHeight: 1.65 }}>{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── FAQ ───────────────────────────────────────────────────────────────── */
const FAQS = [
  {
    q: 'Do my partners need to install anything?',
    a: "No. Partners receive messages in the platforms they already use — Slack, WhatsApp, Telegram, email, and so on. They don't sign up for Sako or install any app.",
  },
  {
    q: 'Which platforms are supported?',
    a: "Slack, Telegram, WhatsApp Business API, Discord, Microsoft Teams, Google Chat, Line, Viber, Mattermost, email, and SMS — 11 platforms in total. Your partners receive messages in whatever platform they're already on.",
  },
  {
    q: 'How does the native formatting work?',
    a: 'You write once in plain language. Sako converts your message into the correct format for each platform automatically. You see a native preview before sending.',
  },
  {
    q: 'Can recipients reply, and will I see those replies?',
    a: 'Yes. Replies from all platforms appear in a single view inside Sako. Where the platform supports it, your response threads back into the original conversation.',
  },
  {
    q: 'How are confirmations tracked?',
    a: "For announcements that require confirmation, Sako tracks who has responded and who has not. You set a deadline; automated follow-ups re-send to whoever hasn't confirmed until everyone is done or the deadline passes.",
  },
  {
    q: 'Is there a free trial?',
    a: 'Yes — every plan comes with a 14-day free trial. No payment details required to start.',
  },
];
function FAQ() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div style={{ background: SURFACE_SUB, padding: '80px 24px', borderTop: `1px solid ${BORDER}` }}>
      <div className="section" style={{ padding: 0, maxWidth: 680, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <p className="sec-label">Questions</p>
          <h2 className="sec-h2">Common questions</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {FAQS.map((f, i) => (
            <div
              key={i}
              style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 8, overflow: 'hidden' }}
            >
              <button
                onClick={() => setOpen(open === i ? null : i)}
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '15px 20px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontFamily: INTER,
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 600, color: INK }}>{f.q}</span>
                <span
                  style={{
                    fontSize: 18,
                    color: TEXT_DIS,
                    flexShrink: 0,
                    marginLeft: 16,
                    transform: open === i ? 'rotate(45deg)' : 'none',
                    transition: 'transform 200ms',
                    display: 'inline-block',
                  }}
                >
                  +
                </span>
              </button>
              {open === i && (
                <div
                  style={{ padding: '0 20px 16px', fontFamily: INTER, fontSize: 14, color: TEXT_SUB, lineHeight: 1.65 }}
                >
                  {f.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── CTA + Footer ──────────────────────────────────────────────────────── */
function CTABanner() {
  return (
    <div style={{ background: DK_BG, padding: '96px 24px', textAlign: 'center' }}>
      <p
        style={{
          fontFamily: INTER,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: COPPER,
          marginBottom: 16,
        }}
      >
        Get started free
      </p>
      <h2
        style={{
          fontFamily: DISPLAY_FONT,
          fontSize: 'clamp(28px,4.5vw,48px)',
          fontWeight: 700,
          letterSpacing: '-0.028em',
          color: '#F5F1EB',
          margin: '0 0 16px',
          lineHeight: 1.12,
        }}
      >
        Stop copy-pasting into
        <br />8 different apps.
      </h2>
      <p
        style={{ fontFamily: INTER, fontSize: 16, color: 'rgba(245,241,235,0.58)', marginBottom: 36, lineHeight: 1.6 }}
      >
        Connect your channels in 3 minutes. First 14 days are free — no card required.
      </p>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link
          href="/sign-up"
          style={{
            background: 'var(--color-signal)',
            color: 'var(--color-on-brand)',
            borderRadius: 4,
            padding: '13px 30px',
            fontSize: 14,
            fontWeight: 700,
            textDecoration: 'none',
            fontFamily: INTER,
            letterSpacing: '-0.01em',
          }}
        >
          Get started free →
        </Link>
        <a
          href="#demo"
          style={{
            background: 'transparent',
            color: 'rgba(245,241,235,0.75)',
            border: '1px solid rgba(245,241,235,0.22)',
            borderRadius: 4,
            padding: '13px 30px',
            fontSize: 14,
            fontWeight: 500,
            textDecoration: 'none',
            fontFamily: INTER,
          }}
        >
          Try the demo
        </a>
      </div>
    </div>
  );
}

/* ─── Page ──────────────────────────────────────────────────────────────── */
export default function Home() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: GS }} />
      <div style={{ background: BG, minHeight: '100vh' }}>
        <MegaNav />
        <main style={{ paddingTop: 60 }}>
          <HeroText />
          <DarkNetworkScene />
          <PlatformStrip />
          <div id="demo">
            <PublicDemo />
          </div>
          <div id="replies">
            <PartnerRepliesScene />
          </div>
          <div id="confirmations">
            <ConfirmationTrackingScene />
          </div>
          <div id="api-health">
            <ApiHealthScene />
          </div>
          <div id="platforms">
            <PlatformEcosystem />
          </div>
          <div id="pricing">
            <GettingStarted />
          </div>
          <FAQ />
        </main>
        <CTABanner />
        <PublicFooter />
      </div>
    </>
  );
}
