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
.ui-page{width:100%}
.ui-title{margin:0;font-size:24px;font-weight:600;letter-spacing:-.01em;line-height:1.25;color:var(--ui-ink)}
.ui-lead{margin:8px 0 28px;max-width:720px;font-size:14px;line-height:1.6;color:var(--ui-body)}
.ui-card{margin-bottom:20px;overflow:hidden;background:#fff;border:1px solid var(--ui-line);border-radius:8px;box-shadow:0 1px 1px rgba(18,42,66,.03),0 3px 6px rgba(18,42,66,.04)}
.ui-card-head{padding:18px 24px;border-bottom:1px solid var(--ui-line)}
.ui-card-title{margin:0;font-size:16px;font-weight:600;color:var(--ui-ink)}
.ui-card-hint{margin:4px 0 0;font-size:14px;line-height:1.5;color:var(--ui-muted)}
.ui-card-body{padding:0 24px}
.ui-card-pad{padding:20px 24px}
.ui-foot{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:flex-end;gap:12px 16px;padding:16px 24px;background:var(--ui-bg);border-top:1px solid var(--ui-line)}
.ui-group{padding:20px 0 6px;font-size:12px;font-weight:600;color:var(--ui-muted)}
.ui-row{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:24px;align-items:center;padding:14px 0;border-top:1px solid #EBEEF1}
.ui-row-label{font-size:14px;font-weight:500;color:var(--ui-ink)}
.ui-row-hint{margin-top:2px;font-size:13px;line-height:1.45;color:var(--ui-muted)}
.ui-field{display:grid;align-content:start;gap:6px;min-width:0;font-size:14px;font-weight:500;color:var(--ui-body)}
.ui-input,.ui-select{box-sizing:border-box;width:100%;height:36px;padding:0 12px;font-size:14px;color:var(--ui-ink);background:#fff;border:1px solid #D5DBE1;border-radius:6px;box-shadow:0 1px 1px rgba(18,42,66,.04)}
.ui-input:focus,.ui-select:focus{outline:none;border-color:var(--ui-accent);box-shadow:0 0 0 3px rgba(196,46,20,.14)}
.ui-input:disabled,.ui-select:disabled{background:var(--ui-bg);color:var(--ui-muted)}
.ui-btn{height:32px;padding:0 14px;font-size:14px;font-weight:500;white-space:nowrap;cursor:pointer;border:1px solid transparent;border-radius:6px}
.ui-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(196,46,20,.25)}
.ui-btn:disabled{opacity:.45;cursor:not-allowed}
.ui-btn-sm{height:28px;padding:0 10px;font-size:13px}
.ui-btn-primary{color:#fff;background:var(--ui-accent)}
.ui-btn-primary:hover:not(:disabled){background:#AD3700}
.ui-btn-secondary{color:var(--ui-ink);background:#fff;border-color:#D5DBE1}
.ui-btn-secondary:hover:not(:disabled){background:var(--ui-bg)}
.ui-btn-danger{color:#B42318;background:#fff;border-color:#F1C5C0}
.ui-btn-danger:hover:not(:disabled){background:#FEF3F2}
.ui-btn-danger-solid{color:#fff;background:#B42318}
.ui-btn-danger-solid:hover:not(:disabled){background:#912018}
.ui-pill{display:inline-flex;align-items:center;padding:1px 8px;font-size:12px;font-weight:500;line-height:20px;white-space:nowrap;border-radius:6px}
.ui-good{color:#067647;background:#ECFDF3}
.ui-warn{color:#B54708;background:#FFFAEB}
.ui-bad{color:#B42318;background:#FEF3F2}
.ui-idle{color:var(--ui-body);background:#EBEEF1}
.ui-chip{display:inline-flex;align-items:center;gap:8px;padding:3px 4px 3px 10px;font-size:12.5px;color:var(--ui-body);background:var(--ui-bg);border:1px solid var(--ui-line);border-radius:999px}
.ui-chip button{padding:2px 8px;font-size:12px;color:var(--ui-muted);cursor:pointer;background:none;border:0;border-radius:999px}
.ui-chip button:hover:not(:disabled){color:#B42318;background:#FEF3F2}
.ui-chip button:disabled{opacity:.45;cursor:not-allowed}
.ui-table{width:100%;border-collapse:collapse}
.ui-table th{position:sticky;top:0;z-index:1;padding:10px 16px;font-size:12px;font-weight:500;text-align:left;color:var(--ui-muted);background:var(--ui-bg);border-bottom:1px solid var(--ui-line)}
.ui-table td{padding:12px 16px;font-size:14px;color:var(--ui-ink);vertical-align:middle;border-bottom:1px solid #EBEEF1}
.ui-table tr.ui-tr:hover td{background:var(--ui-bg)}
.ui-table td.ui-panel{background:var(--ui-bg)}
.ui-sub{margin-top:2px;font-size:13px;color:var(--ui-muted)}
.ui-num{font-variant-numeric:tabular-nums}
.ui-blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:14px}
.ui-block{padding:14px 16px;background:#fff;border:1px solid var(--ui-line);border-radius:10px}
.ui-block-danger{border-color:#F1C5C0}
.ui-block-title{margin:0 0 2px;font-size:13px;font-weight:650;color:var(--ui-ink)}
.ui-block-hint{margin:0 0 10px;font-size:12.5px;line-height:1.45;color:var(--ui-muted)}
.ui-inline{display:flex;gap:8px}
.ui-row-wide{grid-template-columns:minmax(0,1fr) 320px;padding:12px 0}
.ui-row-wide:first-child{border-top:0}
.ui-empty{padding:44px 24px;font-size:14px;text-align:center;color:var(--ui-muted)}
.ui-note{margin:0;font-size:13px}
.ui-ok{color:#067647}
.ui-err{color:#B42318}
.ui-orgs{display:grid}
.ui-org{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 0;border-top:1px solid #EBEEF1}
.ui-org-name{min-width:240px;font-size:14px;font-weight:600;color:var(--ui-ink)}
.ui-org-id{font-size:12px;font-weight:400;color:var(--ui-muted)}
.ui-scroll{max-height:340px;overflow-y:auto}
.ui-split{display:grid;grid-template-columns:minmax(0,1fr) 480px;gap:20px;align-items:start}
.ui-split-one{grid-template-columns:minmax(0,1fr)}
.ui-tabs{display:flex;gap:0;padding:0 8px;overflow-x:auto;scrollbar-width:thin;border-bottom:1px solid var(--ui-line)}
.ui-tab{flex:none;padding:12px 8px;white-space:nowrap;font-size:13px;font-weight:550;color:var(--ui-muted);cursor:pointer;background:none;border:0;border-bottom:2px solid transparent}
.ui-tab:hover{color:var(--ui-ink)}
.ui-tab-on{font-weight:650;color:var(--ui-accent);border-bottom-color:var(--ui-accent)}
.ui-banner{margin:0 0 14px;padding:10px 14px;font-size:13px;line-height:1.5;border:1px solid;border-radius:10px}
.ui-banner-good{color:#067647;background:#ECFDF3;border-color:#ABEFC6}
.ui-banner-warn{color:#B54708;background:#FFFAEB;border-color:#FEDF89}
.ui-banner-bad{color:#B42318;background:#FEF3F2;border-color:#FECDCA}
.ui-banner-idle{color:var(--ui-body);background:var(--ui-bg);border-color:var(--ui-line)}
.ui-stack{display:grid;gap:12px}
.ui-danger{background:#FFFBFA;border:1px solid #FECDCA;border-radius:10px;padding:14px 16px}
.ui-clickrow{cursor:pointer}
.ui-selected td{background:#FFF8F4!important}
.ui-search{width:260px}
.ui-seg{display:inline-flex;padding:3px;gap:2px;background:var(--ui-line);border-radius:10px}
.ui-seg button{height:30px;padding:0 14px;font-size:13px;font-weight:600;color:var(--ui-body);cursor:pointer;background:none;border:0;border-radius:8px}
.ui-seg button[aria-pressed=true]{color:var(--ui-ink);background:#fff;box-shadow:0 1px 2px rgba(15,14,12,.12)}
.ui-toggle{position:relative;flex-shrink:0;width:38px;height:22px;padding:0;cursor:pointer;background:#D5DBE1;border:0;border-radius:11px;transition:background .15s}
.ui-toggle[aria-checked=true]{background:#12B76A}
.ui-toggle:disabled{cursor:default;opacity:.55}
.ui-toggle:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(196,46,20,.25)}
.ui-toggle::after{position:absolute;top:3px;left:3px;width:16px;height:16px;content:'';background:#fff;border-radius:50%;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:left .15s}
.ui-toggle[aria-checked=true]::after{left:19px}
.ui-overlay{position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;background:rgba(15,14,12,.5)}
.ui-modal{width:460px;max-width:92vw;padding:24px 28px;background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(15,14,12,.22)}
.ui-kv{display:grid;grid-template-columns:140px minmax(0,1fr);gap:8px 16px;font-size:13.5px}
.ui-kv dt{color:var(--ui-muted)}
.ui-kv dd{margin:0;color:var(--ui-ink)}
.ui-textarea{box-sizing:border-box;width:100%;min-height:72px;padding:8px 12px;font:inherit;font-size:14px;line-height:1.45;color:var(--ui-ink);resize:vertical;background:#fff;border:1px solid #D5DBE1;border-radius:6px;box-shadow:0 1px 1px rgba(18,42,66,.04)}
.ui-textarea:focus{outline:none;border-color:var(--ui-accent);box-shadow:0 0 0 3px rgba(196,46,20,.14)}
.ui-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));align-items:start;gap:20px 24px}
.ui-span{grid-column:1/-1}
.ui-fieldhint{font-size:13px;font-weight:400;line-height:1.45;color:var(--ui-muted)}
.ui-empty-title{margin:0 0 4px;font-size:15px;font-weight:650;color:var(--ui-ink)}
.ui-empty-text{margin:0 auto;max-width:440px;font-size:13.5px;line-height:1.5}
.ui-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:20px}
.ui-stat{padding:16px 18px;background:#fff;border:1px solid var(--ui-line);border-radius:8px;box-shadow:0 1px 1px rgba(18,42,66,.03),0 3px 6px rgba(18,42,66,.04)}
.ui-stat-label{font-size:13px;font-weight:500;color:var(--ui-muted)}
.ui-stat-value{margin-top:6px;font-size:28px;font-weight:600;letter-spacing:-.01em;color:var(--ui-ink);font-variant-numeric:tabular-nums}
.ui-stat-alert{color:#B42318}
.ui-stat-sub{margin-top:2px;font-size:12.5px;color:var(--ui-muted)}
.ui-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px 24px}
.ui-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;color:var(--ui-body)}
.ui-section{padding:18px 24px;border-top:1px solid var(--ui-line)}
.ui-section:first-child{border-top:0}
.ui-card-pad .ui-section{margin:20px -24px 0;padding:18px 24px 6px}
.ui-section-title{margin:0 0 2px;font-size:14px;font-weight:600;color:var(--ui-ink)}
.ui-section-hint{margin:0 0 12px;font-size:13px;line-height:1.45;color:var(--ui-muted)}
.ui-auth{min-height:100vh;background:var(--ui-bg);display:flex;align-items:center;justify-content:center;padding:24px}
.ui-auth-card{width:100%;max-width:400px;background:#fff;border:1px solid var(--ui-line);border-radius:14px;padding:32px;box-shadow:0 2px 12px rgba(15,14,12,.06)}
.ui-auth-brand{font-weight:800;font-size:18px;color:var(--ui-accent);letter-spacing:-.02em;margin:0 0 4px}
.ui-auth-sub{margin:0 0 24px;font-size:13px;color:#667085}
.ui-auth-link{display:block;margin-top:12px;text-align:center;font-size:13px;color:#667085;text-decoration:none}
.ui-auth-stack{display:grid;gap:16px}
:root{--ui-side-w:240px;--ui-bg:#F7F6F3;--ui-line:#E3E8EE;--ui-ink:#141A33;--ui-body:#3C4257;--ui-muted:#697386;--ui-accent:#C42E14;--ui-accent-light:#FDECE8}
.ui-side{position:fixed;top:0;left:0;bottom:0;width:var(--ui-side-w);z-index:50;display:flex;flex-direction:column;background:#fff;border-right:1px solid var(--ui-line)}
.ui-side-brand{display:flex;align-items:center;gap:10px;padding:18px 18px 14px;text-decoration:none;flex-shrink:0}
.ui-side-brand strong{display:block;font-size:14px;font-weight:600;color:var(--ui-ink);line-height:1.2}
.ui-side-brand small{font-size:12px;color:var(--ui-muted)}
.ui-side-logo{display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;background:var(--ui-ink)}
.ui-side-nav{flex:1;overflow-y:auto;padding:8px 12px;scrollbar-width:thin;scrollbar-color:#D5DBE1 transparent}
.ui-side-group{margin-bottom:16px}
.ui-side-title{padding:0 10px 4px;font-size:12px;font-weight:500;color:var(--ui-muted)}
.ui-side-link{display:flex;align-items:center;gap:10px;width:100%;padding:6px 10px;margin-bottom:1px;border:0;border-radius:6px;background:none;font:inherit;font-size:14px;font-weight:500;color:var(--ui-body);text-decoration:none;text-align:left;cursor:pointer;transition:background .12s,color .12s}
.ui-side-link:hover{background:var(--ui-bg);color:var(--ui-ink)}
.ui-side-link.active{background:var(--ui-accent-light);color:var(--ui-accent)}
.ui-side-icon{width:16px;height:16px;flex-shrink:0;color:var(--ui-muted)}
.ui-side-link.active .ui-side-icon{color:var(--ui-accent)}
.ui-side-foot{flex-shrink:0;padding:10px 12px;border-top:1px solid var(--ui-line)}
.ui-side-who{display:flex;align-items:center;gap:10px;padding:6px 10px;margin-bottom:2px}
.ui-side-who strong{display:block;font-size:13px;font-weight:600;color:var(--ui-ink);line-height:1.3}
.ui-side-who small{font-size:12px;color:var(--ui-muted)}
.ui-side-avatar{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:var(--ui-accent-light);color:var(--ui-accent);font-size:12px;font-weight:600}
.ui-btn-block{width:100%}
.ui-more{display:block;margin-top:12px;font-size:13px;color:var(--ui-accent);font-weight:600;text-decoration:none}
.ui-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px;align-items:start;margin-bottom:20px}
.ui-bar{height:8px;border-radius:4px;background:#EBEEF1;overflow:hidden}
.ui-bar>span{display:block;height:100%;border-radius:4px;background:var(--ui-accent)}
.ui-bar-row{margin-bottom:14px}
.ui-bar-row>div:first-child{display:flex;justify-content:space-between;margin-bottom:5px;font-size:13px}
.ui-links{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.ui-link{display:block;padding:14px 16px;background:#fff;border:1px solid var(--ui-line);border-radius:12px;text-decoration:none;box-shadow:0 1px 2px rgba(18,42,66,.04)}
.ui-link:hover{border-color:var(--ui-accent)}
.ui-link strong{display:block;font-size:13.5px;color:var(--ui-ink)}
.ui-link span{font-size:12.5px;color:var(--ui-muted)}
.ui-list-row{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid #EBEEF1}
.ui-list-row:first-child{border-top:0}
.ui-input.ui-code{font-size:24px;font-weight:700;letter-spacing:.3em;text-align:center}
.ui-auth-who{display:grid;gap:2px;padding:12px 14px;background:var(--ui-bg);border-radius:10px;font-size:13px}
.ui-ss{display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px 40px;padding:32px 0}
.ui-ss+.ui-ss{border-top:1px solid var(--ui-line)}
.ui-head+.ui-ss{padding-top:8px}
.ui-ss-title{margin:0;font-size:16px;font-weight:600;color:var(--ui-ink)}
.ui-ss-text{margin:6px 0 0;font-size:14px;line-height:1.55;color:var(--ui-muted)}
.ui-ss-body>.ui-card:last-child{margin-bottom:0}
.ui-foot>.ui-rf,.ui-foot>.ui-field{flex:1}
.ui-rf{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 16px;align-items:end}
.ui-rf>.ui-fieldhint{grid-column:1/-1}
.ui-table-wrap{overflow-x:auto}
.ui-table-c th:nth-child(n+2),.ui-table-c td:nth-child(n+2){text-align:center}
@media(max-width:900px){.ui-ss{grid-template-columns:minmax(0,1fr)}}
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

export function SettingsSection(p: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="ui-ss">
      <div>
        <h2 className="ui-ss-title">{p.title}</h2>
        {p.description && <p className="ui-ss-text">{p.description}</p>}
      </div>
      <div className="ui-ss-body">{p.children}</div>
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

export const ReasonField = (p: { value: string; onChange: (v: string) => void; label?: string }) => (
  <FormField
    label={p.label ?? 'Why are you making this change?'}
    hint="Kept in the audit log, so the next person can follow it."
  >
    <TextBox value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  </FormField>
);

/** The footer of a form card: the reason takes the width, the save button sits beside it. */
export function ReasonFooter(p: { value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="ui-rf">
      <label className="ui-field">
        Why are you making this change?
        <TextBox value={p.value} onChange={(e) => p.onChange(e.target.value)} />
      </label>
      <div>{p.children}</div>
      <span className="ui-fieldhint">Kept in the audit log, so the next person can follow it.</span>
    </div>
  );
}

export function EmptyState(p: { title: string; children?: ReactNode }) {
  return (
    <div className="ui-empty">
      <h3 className="ui-empty-title">{p.title}</h3>
      {p.children && <p className="ui-empty-text">{p.children}</p>}
    </div>
  );
}

export function Table(p: { headers: string[]; children: ReactNode; centerColumns?: boolean }) {
  return (
    <div className="ui-table-wrap">
      <table className={`ui-table${p.centerColumns ? ' ui-table-c' : ''}`}>
        <thead>
          <tr>
            {p.headers.map((h, i) => (
              <th key={`${i}-${h}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{p.children}</tbody>
      </table>
    </div>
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
        <p className="ui-auth-brand">Sako Admin</p>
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
