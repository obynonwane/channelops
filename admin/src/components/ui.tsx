'use client';

import { useEffect, useRef } from 'react';
import type {
  ButtonHTMLAttributes,
  ComponentPropsWithRef,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const CSS = `
.ui-page{max-width:1120px}
.ui-title{margin:0;font-size:24px;font-weight:700;letter-spacing:-.01em;color:#0F0E0C}
.ui-lead{margin:6px 0 24px;max-width:720px;font-size:14px;line-height:1.55;color:#5B5852}
.ui-card{margin-bottom:20px;overflow:hidden;background:#fff;border:1px solid #E7E4DF;border-radius:12px;box-shadow:0 1px 2px rgba(15,14,12,.04)}
.ui-card-head{padding:18px 24px;border-bottom:1px solid #EFECE7}
.ui-card-title{margin:0;font-size:15px;font-weight:650;color:#0F0E0C}
.ui-card-hint{margin:4px 0 0;font-size:13px;line-height:1.5;color:#6B6862}
.ui-card-body{padding:0 24px}
.ui-card-pad{padding:20px 24px}
.ui-foot{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:flex-end;gap:12px;padding:14px 24px;background:#FAF9F7;border-top:1px solid #EFECE7}
.ui-group{padding:20px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8A857D}
.ui-row{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:24px;align-items:center;padding:14px 0;border-top:1px solid #F1EEE9}
.ui-row-label{font-size:14px;font-weight:550;color:#1A1814}
.ui-row-hint{margin-top:2px;font-size:12.5px;line-height:1.45;color:#7A756D}
.ui-field{display:grid;align-content:start;gap:6px;font-size:12.5px;font-weight:600;color:#3B3832}
.ui-input,.ui-select{box-sizing:border-box;width:100%;height:36px;padding:0 10px;font-size:14px;color:#0F0E0C;background:#fff;border:1px solid #D8D4CC;border-radius:8px}
.ui-input:focus,.ui-select:focus{outline:none;border-color:#C84000;box-shadow:0 0 0 3px rgba(200,64,0,.14)}
.ui-input:disabled,.ui-select:disabled{background:#F7F6F3;color:#8A857D}
.ui-btn{height:36px;padding:0 16px;font-size:13.5px;font-weight:600;white-space:nowrap;cursor:pointer;border:1px solid transparent;border-radius:8px}
.ui-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(200,64,0,.25)}
.ui-btn:disabled{opacity:.45;cursor:not-allowed}
.ui-btn-sm{height:30px;padding:0 12px;font-size:12.5px}
.ui-btn-primary{color:#fff;background:#C84000}
.ui-btn-primary:hover:not(:disabled){background:#AD3700}
.ui-btn-secondary{color:#1A1814;background:#fff;border-color:#D8D4CC}
.ui-btn-secondary:hover:not(:disabled){background:#F7F6F3}
.ui-btn-danger{color:#B42318;background:#fff;border-color:#F1C5C0}
.ui-btn-danger:hover:not(:disabled){background:#FEF3F2}
.ui-btn-danger-solid{color:#fff;background:#B42318}
.ui-btn-danger-solid:hover:not(:disabled){background:#912018}
.ui-pill{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;font-size:12px;font-weight:600;white-space:nowrap;border-radius:999px}
.ui-pill::before{width:6px;height:6px;content:'';background:currentColor;border-radius:50%}
.ui-good{color:#067647;background:#ECFDF3}
.ui-warn{color:#B54708;background:#FFFAEB}
.ui-bad{color:#B42318;background:#FEF3F2}
.ui-idle{color:#5B5852;background:#F2F0EC}
.ui-chip{display:inline-flex;align-items:center;gap:8px;padding:3px 4px 3px 10px;font-size:12.5px;color:#3B3832;background:#F7F6F3;border:1px solid #E7E4DF;border-radius:999px}
.ui-chip button{padding:2px 8px;font-size:12px;color:#6B6862;cursor:pointer;background:none;border:0;border-radius:999px}
.ui-chip button:hover:not(:disabled){color:#B42318;background:#FEF3F2}
.ui-chip button:disabled{opacity:.45;cursor:not-allowed}
.ui-table{width:100%;border-collapse:collapse}
.ui-table th{position:sticky;top:0;z-index:1;padding:10px 16px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-align:left;text-transform:uppercase;color:#8A857D;background:#FAF9F7;border-bottom:1px solid #EFECE7}
.ui-table td{padding:14px 16px;font-size:14px;color:#1A1814;vertical-align:middle;border-bottom:1px solid #F1EEE9}
.ui-table tr.ui-tr:hover td{background:#FCFBF9}
.ui-table td.ui-panel{background:#FAF9F7}
.ui-sub{margin-top:2px;font-size:12.5px;color:#7A756D}
.ui-num{font-variant-numeric:tabular-nums}
.ui-blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:14px}
.ui-block{padding:14px 16px;background:#fff;border:1px solid #E7E4DF;border-radius:10px}
.ui-block-danger{border-color:#F1C5C0}
.ui-block-title{margin:0 0 2px;font-size:13px;font-weight:650;color:#0F0E0C}
.ui-block-hint{margin:0 0 10px;font-size:12.5px;line-height:1.45;color:#7A756D}
.ui-inline{display:flex;gap:8px}
.ui-row-wide{grid-template-columns:minmax(0,1fr) 320px;padding:12px 0}
.ui-row-wide:first-child{border-top:0}
.ui-empty{padding:44px 24px;font-size:14px;text-align:center;color:#7A756D}
.ui-note{margin:0;font-size:13px}
.ui-ok{color:#067647}
.ui-err{color:#B42318}
.ui-orgs{display:grid}
.ui-org{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 0;border-top:1px solid #F1EEE9}
.ui-org-name{min-width:240px;font-size:14px;font-weight:600;color:#1A1814}
.ui-org-id{font-size:12px;font-weight:400;color:#8A857D}
.ui-scroll{max-height:340px;overflow-y:auto}
.ui-split{display:grid;grid-template-columns:minmax(0,1fr) 480px;gap:20px;align-items:start}
.ui-split-one{grid-template-columns:minmax(0,1fr)}
.ui-tabs{display:flex;flex-wrap:wrap;gap:2px;padding:0 16px;border-bottom:1px solid #EFECE7}
.ui-tab{padding:12px 12px;font-size:13px;font-weight:550;color:#6B6862;cursor:pointer;background:none;border:0;border-bottom:2px solid transparent}
.ui-tab:hover{color:#1A1814}
.ui-tab-on{font-weight:650;color:#C84000;border-bottom-color:#C84000}
.ui-banner{margin:0 0 14px;padding:10px 14px;font-size:13px;line-height:1.5;border:1px solid;border-radius:10px}
.ui-banner-good{color:#067647;background:#ECFDF3;border-color:#ABEFC6}
.ui-banner-warn{color:#B54708;background:#FFFAEB;border-color:#FEDF89}
.ui-banner-bad{color:#B42318;background:#FEF3F2;border-color:#FECDCA}
.ui-banner-idle{color:#3B3832;background:#F7F6F3;border-color:#E7E4DF}
.ui-stack{display:grid;gap:12px}
.ui-danger{background:#FFFBFA;border:1px solid #FECDCA;border-radius:10px;padding:14px 16px}
.ui-clickrow{cursor:pointer}
.ui-selected td{background:#FFF8F4!important}
.ui-search{width:260px}
.ui-seg{display:inline-flex;padding:3px;gap:2px;background:#EFECE7;border-radius:10px}
.ui-seg button{height:30px;padding:0 14px;font-size:13px;font-weight:600;color:#5B5852;cursor:pointer;background:none;border:0;border-radius:8px}
.ui-seg button[aria-pressed=true]{color:#0F0E0C;background:#fff;box-shadow:0 1px 2px rgba(15,14,12,.12)}
.ui-toggle{position:relative;flex-shrink:0;width:38px;height:22px;padding:0;cursor:pointer;background:#D8D4CC;border:0;border-radius:11px;transition:background .15s}
.ui-toggle[aria-checked=true]{background:#12B76A}
.ui-toggle:disabled{cursor:default;opacity:.55}
.ui-toggle:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(200,64,0,.25)}
.ui-toggle::after{position:absolute;top:3px;left:3px;width:16px;height:16px;content:'';background:#fff;border-radius:50%;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:left .15s}
.ui-toggle[aria-checked=true]::after{left:19px}
.ui-overlay{position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;background:rgba(15,14,12,.5)}
.ui-modal{width:460px;max-width:92vw;padding:24px 28px;background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(15,14,12,.22)}
.ui-kv{display:grid;grid-template-columns:140px minmax(0,1fr);gap:8px 16px;font-size:13.5px}
.ui-kv dt{color:#7A756D}
.ui-kv dd{margin:0;color:#1A1814}
.ui-textarea{box-sizing:border-box;width:100%;min-height:72px;padding:8px 10px;font:inherit;font-size:14px;line-height:1.45;color:#0F0E0C;resize:vertical;background:#fff;border:1px solid #D8D4CC;border-radius:8px}
.ui-textarea:focus{outline:none;border-color:#C84000;box-shadow:0 0 0 3px rgba(200,64,0,.14)}
.ui-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px 20px}
.ui-span{grid-column:1/-1}
.ui-fieldhint{font-size:12px;font-weight:400;line-height:1.4;color:#7A756D}
.ui-empty-title{margin:0 0 4px;font-size:15px;font-weight:650;color:#1A1814}
.ui-empty-text{margin:0 auto;max-width:440px;font-size:13.5px;line-height:1.5}
.ui-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:20px}
.ui-stat{padding:16px 18px;background:#fff;border:1px solid #E7E4DF;border-radius:12px;box-shadow:0 1px 2px rgba(15,14,12,.04)}
.ui-stat-label{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#8A857D}
.ui-stat-value{margin-top:6px;font-size:28px;font-weight:700;letter-spacing:-.01em;color:#0F0E0C;font-variant-numeric:tabular-nums}
.ui-stat-alert{color:#B42318}
.ui-stat-sub{margin-top:2px;font-size:12.5px;color:#7A756D}
.ui-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px 24px}
.ui-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;color:#3B3832}
.ui-section{padding:18px 24px;border-top:1px solid #EFECE7}
.ui-section:first-child{border-top:0}
.ui-card-pad .ui-section{margin:20px -24px 0;padding:18px 24px 6px}
.ui-section-title{margin:0 0 2px;font-size:13.5px;font-weight:650;color:#0F0E0C}
.ui-section-hint{margin:0 0 12px;font-size:12.5px;line-height:1.45;color:#7A756D}
.ui-auth{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.ui-auth-card{width:100%;max-width:400px;background:#fff;border:1px solid #E5E3DF;border-radius:14px;padding:32px;box-shadow:0 2px 12px rgba(15,14,12,.06)}
.ui-auth-brand{font-weight:800;font-size:18px;color:#C84000;letter-spacing:-.02em;margin:0 0 4px}
.ui-auth-sub{margin:0 0 24px;font-size:13px;color:#667085}
.ui-auth-link{display:block;margin-top:12px;text-align:center;font-size:13px;color:#667085;text-decoration:none}
.ui-auth-stack{display:grid;gap:16px}
:root{--ui-side-w:240px}
.ui-side{position:fixed;top:0;left:0;bottom:0;width:var(--ui-side-w);z-index:50;display:flex;flex-direction:column;background:#111110}
.ui-side-brand{display:flex;align-items:center;gap:10px;padding:18px 18px 16px;border-bottom:1px solid rgba(255,255,255,.07);text-decoration:none;flex-shrink:0}
.ui-side-brand strong{display:block;font-size:14px;color:#F9FAFB;line-height:1.2}
.ui-side-brand small{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#6B7280}
.ui-side-logo{display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;background:#C84000;color:#fff;font-weight:800;font-size:15px}
.ui-side-nav{flex:1;overflow-y:auto;padding:14px 10px 8px;scrollbar-width:thin;scrollbar-color:#2A2927 transparent}
.ui-side-group{margin-bottom:18px}
.ui-side-title{padding:0 10px 6px;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6B7280}
.ui-side-link{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;margin-bottom:1px;border:0;border-radius:8px;background:none;font:inherit;font-size:13.5px;font-weight:500;color:#A8A29E;text-decoration:none;text-align:left;cursor:pointer;transition:background .15s,color .15s}
.ui-side-link:hover{background:rgba(255,255,255,.07);color:#F9FAFB}
.ui-side-link.active{background:rgba(200,64,0,.2);color:#FDBA74}
.ui-side-icon{width:17px;height:17px;flex-shrink:0}
.ui-side-foot{flex-shrink:0;padding:10px;border-top:1px solid rgba(255,255,255,.07)}
.ui-side-who{display:flex;align-items:center;gap:10px;padding:8px 10px;margin-bottom:4px}
.ui-side-who strong{display:block;font-size:12.5px;color:#F9FAFB;line-height:1.3}
.ui-side-who small{font-size:11px;color:#6B7280}
.ui-side-avatar{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#C84000;color:#fff;font-size:12px;font-weight:700}
.ui-btn-block{width:100%}
.ui-more{display:block;margin-top:12px;font-size:13px;color:#C84000;font-weight:600;text-decoration:none}
.ui-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px;margin-bottom:20px}
.ui-bar{height:8px;border-radius:4px;background:#F1EFEA;overflow:hidden}
.ui-bar>span{display:block;height:100%;border-radius:4px;background:#C84000}
.ui-bar-row{margin-bottom:14px}
.ui-bar-row>div:first-child{display:flex;justify-content:space-between;margin-bottom:5px;font-size:13px}
.ui-links{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.ui-link{display:block;padding:14px 16px;background:#fff;border:1px solid #E7E4DF;border-radius:12px;text-decoration:none;box-shadow:0 1px 2px rgba(15,14,12,.04)}
.ui-link:hover{border-color:#C84000}
.ui-link strong{display:block;font-size:13.5px;color:#0F0E0C}
.ui-link span{font-size:12.5px;color:#7A756D}
.ui-list-row{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid #F1EFEA}
.ui-list-row:first-child{border-top:0}
.ui-input.ui-code{font-size:24px;font-weight:700;letter-spacing:.3em;text-align:center}
.ui-auth-who{display:grid;gap:2px;padding:12px 14px;background:#F7F6F3;border-radius:10px;font-size:13px}
`;

export function AdminStyles() {
  return <style>{CSS}</style>;
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ui-head">
      <div>
        <h1 className="ui-title">{title}</h1>
        {children && <p className="ui-lead">{children}</p>}
      </div>
      {actions && <div>{actions}</div>}
    </div>
  );
}

export function Card(p: { title?: string; hint?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="ui-card">
      {p.title && (
        <header className="ui-card-head">
          <h2 className="ui-card-title">{p.title}</h2>
          {p.hint && <p className="ui-card-hint">{p.hint}</p>}
        </header>
      )}
      {p.children}
      {p.footer && <footer className="ui-foot">{p.footer}</footer>}
    </section>
  );
}

export const Group = ({ title }: { title: string }) => <div className="ui-group">{title}</div>;

export function SettingRow(p: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="ui-row">
      <span>
        <div className="ui-row-label">{p.label}</div>
        {p.hint && <div className="ui-row-hint">{p.hint}</div>}
      </span>
      {p.children}
    </label>
  );
}

export function LabelledField({ label, width, children }: { label: string; width?: number; children: ReactNode }) {
  return (
    <label className="ui-field" style={width ? { width } : undefined}>
      {label}
      {children}
    </label>
  );
}

export type Tone = 'good' | 'warn' | 'bad' | 'idle';
export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`ui-pill ui-${tone}`}>{children}</span>
);

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-solid';
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean };
export function Btn({ variant = 'primary', small, className, ...rest }: BtnProps) {
  const size = small ? ' ui-btn-sm' : '';
  return (
    <button type="button" className={`ui-btn ui-btn-${variant}${size}${className ? ` ${className}` : ''}`} {...rest} />
  );
}

export function Note({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return <p className={`ui-note ${message.ok ? 'ui-ok' : 'ui-err'}`}>{message.text}</p>;
}

export function Section(p: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="ui-section">
      <h3 className="ui-section-title">{p.title}</h3>
      {p.hint && <p className="ui-section-hint">{p.hint}</p>}
      {p.children}
    </div>
  );
}

export const FieldGrid = ({ children }: { children: ReactNode }) => <div className="ui-grid">{children}</div>;

type FieldProps = { label: string; hint?: string; wide?: boolean; width?: number | undefined; children: ReactNode };
export function FormField({ label, hint, wide, width, children }: FieldProps) {
  return (
    <label className={`ui-field${wide ? ' ui-span' : ''}`} style={width ? { width } : undefined}>
      {label}
      {children}
      {hint && <span className="ui-fieldhint">{hint}</span>}
    </label>
  );
}

export const TextBox = (p: ComponentPropsWithRef<'input'>) => (
  <input {...p} className={`ui-input${p.className ? ` ${p.className}` : ''}`} />
);

export const TextArea = ({ rows = 3, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea rows={rows} {...p} className={`ui-textarea${p.className ? ` ${p.className}` : ''}`} />
);

export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={`ui-select${p.className ? ` ${p.className}` : ''}`} />
);

export const ReasonField = (p: { value: string; onChange: (v: string) => void; width?: number; label?: string }) => (
  <FormField
    label={p.label ?? 'Reason (kept in the audit log)'}
    hint="Say why, so the next person can follow it."
    width={p.width}
  >
    <TextArea rows={2} value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  </FormField>
);

export function EmptyState(p: { title: string; children?: ReactNode }) {
  return (
    <div className="ui-empty">
      <h3 className="ui-empty-title">{p.title}</h3>
      {p.children && <p className="ui-empty-text">{p.children}</p>}
    </div>
  );
}

export function Table(p: { headers: string[]; children: ReactNode }) {
  return (
    <table className="ui-table">
      <thead>
        <tr>
          {p.headers.map((h, i) => (
            <th key={`${i}-${h}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{p.children}</tbody>
    </table>
  );
}

export function Stat(p: { label: string; value: ReactNode; sub?: ReactNode; alert?: boolean }) {
  return (
    <div className="ui-stat">
      <div className="ui-stat-label">{p.label}</div>
      <div className={`ui-stat-value${p.alert ? ' ui-stat-alert' : ''}`}>{p.value}</div>
      {p.sub && <div className="ui-stat-sub">{p.sub}</div>}
    </div>
  );
}

export function Tabs<T extends string>(p: { tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="ui-tabs" role="tablist">
      {p.tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === p.value}
          className={`ui-tab${tab.id === p.value ? ' ui-tab-on' : ''}`}
          onClick={() => p.onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Banner(p: { tone: Tone; children: ReactNode }) {
  return <div className={`ui-banner ui-banner-${p.tone}`}>{p.children}</div>;
}

export function AuthShell(p: { subtitle: string; children: ReactNode }) {
  return (
    <div className="ui-auth">
      <div className="ui-auth-card">
        <p className="ui-auth-brand">ChannelOps Admin</p>
        <p className="ui-auth-sub">{p.subtitle}</p>
        {p.children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>(p: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="ui-seg" role="group">
      {p.options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === p.value} onClick={() => p.onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle(p: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.checked}
      aria-label={p.label}
      disabled={p.disabled ?? false}
      className="ui-toggle"
      onClick={() => p.onChange(!p.checked)}
    />
  );
}

export function Modal(p: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(p.onClose);
  close.current = p.onClose;
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('textarea, input, select, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="ui-overlay">
      <div ref={box} className="ui-modal" role="dialog" aria-modal="true" aria-label={p.title}>
        <h2 className="ui-card-title" style={{ fontSize: 17 }}>
          {p.title}
        </h2>
        {p.subtitle && <p className="ui-card-hint">{p.subtitle}</p>}
        <div className="ui-stack" style={{ marginTop: 16 }}>
          {p.children}
        </div>
      </div>
    </div>
  );
}
