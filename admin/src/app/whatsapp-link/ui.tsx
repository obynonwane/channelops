import type { ButtonHTMLAttributes, ReactNode } from 'react';

const CSS = `
.wl-page{max-width:1080px}
.wl-title{margin:0;font-size:24px;font-weight:700;letter-spacing:-.01em;color:#0F0E0C}
.wl-lead{margin:6px 0 24px;max-width:720px;font-size:14px;line-height:1.55;color:#5B5852}
.wl-card{margin-bottom:20px;overflow:hidden;background:#fff;border:1px solid #E7E4DF;border-radius:12px;box-shadow:0 1px 2px rgba(15,14,12,.04)}
.wl-card-head{padding:18px 24px;border-bottom:1px solid #EFECE7}
.wl-card-title{margin:0;font-size:15px;font-weight:650;color:#0F0E0C}
.wl-card-hint{margin:4px 0 0;font-size:13px;line-height:1.5;color:#6B6862}
.wl-card-body{padding:0 24px}
.wl-card-pad{padding:20px 24px}
.wl-foot{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:flex-end;gap:12px;padding:14px 24px;background:#FAF9F7;border-top:1px solid #EFECE7}
.wl-group{padding:20px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8A857D}
.wl-row{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:24px;align-items:center;padding:14px 0;border-top:1px solid #F1EEE9}
.wl-row-label{font-size:14px;font-weight:550;color:#1A1814}
.wl-row-hint{margin-top:2px;font-size:12.5px;line-height:1.45;color:#7A756D}
.wl-field{display:grid;gap:6px;font-size:12.5px;font-weight:600;color:#3B3832}
.wl-input,.wl-select{box-sizing:border-box;width:100%;height:36px;padding:0 10px;font-size:14px;color:#0F0E0C;background:#fff;border:1px solid #D8D4CC;border-radius:8px}
.wl-input:focus,.wl-select:focus{outline:none;border-color:#C84000;box-shadow:0 0 0 3px rgba(200,64,0,.14)}
.wl-input:disabled,.wl-select:disabled{background:#F7F6F3;color:#8A857D}
.wl-btn{height:36px;padding:0 16px;font-size:13.5px;font-weight:600;white-space:nowrap;cursor:pointer;border:1px solid transparent;border-radius:8px}
.wl-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(200,64,0,.25)}
.wl-btn:disabled{opacity:.45;cursor:not-allowed}
.wl-btn-sm{height:30px;padding:0 12px;font-size:12.5px}
.wl-btn-primary{color:#fff;background:#C84000}
.wl-btn-primary:hover:not(:disabled){background:#AD3700}
.wl-btn-secondary{color:#1A1814;background:#fff;border-color:#D8D4CC}
.wl-btn-secondary:hover:not(:disabled){background:#F7F6F3}
.wl-btn-danger{color:#B42318;background:#fff;border-color:#F1C5C0}
.wl-btn-danger:hover:not(:disabled){background:#FEF3F2}
.wl-btn-danger-solid{color:#fff;background:#B42318}
.wl-btn-danger-solid:hover:not(:disabled){background:#912018}
.wl-pill{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;font-size:12px;font-weight:600;white-space:nowrap;border-radius:999px}
.wl-pill::before{width:6px;height:6px;content:'';background:currentColor;border-radius:50%}
.wl-good{color:#067647;background:#ECFDF3}
.wl-warn{color:#B54708;background:#FFFAEB}
.wl-bad{color:#B42318;background:#FEF3F2}
.wl-idle{color:#5B5852;background:#F2F0EC}
.wl-chip{display:inline-flex;align-items:center;gap:8px;padding:3px 4px 3px 10px;font-size:12.5px;color:#3B3832;background:#F7F6F3;border:1px solid #E7E4DF;border-radius:999px}
.wl-chip button{padding:2px 8px;font-size:12px;color:#6B6862;cursor:pointer;background:none;border:0;border-radius:999px}
.wl-chip button:hover:not(:disabled){color:#B42318;background:#FEF3F2}
.wl-chip button:disabled{opacity:.45;cursor:not-allowed}
.wl-table{width:100%;border-collapse:collapse}
.wl-table th{padding:10px 16px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-align:left;text-transform:uppercase;color:#8A857D;background:#FAF9F7;border-bottom:1px solid #EFECE7}
.wl-table td{padding:14px 16px;font-size:14px;color:#1A1814;vertical-align:middle;border-bottom:1px solid #F1EEE9}
.wl-table tr.wl-tr:hover td{background:#FCFBF9}
.wl-table td.wl-panel{background:#FAF9F7}
.wl-sub{margin-top:2px;font-size:12.5px;color:#7A756D}
.wl-num{font-variant-numeric:tabular-nums}
.wl-blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:14px}
.wl-block{padding:14px 16px;background:#fff;border:1px solid #E7E4DF;border-radius:10px}
.wl-block-danger{border-color:#F1C5C0}
.wl-block-title{margin:0 0 2px;font-size:13px;font-weight:650;color:#0F0E0C}
.wl-block-hint{margin:0 0 10px;font-size:12.5px;line-height:1.45;color:#7A756D}
.wl-inline{display:flex;gap:8px}
.wl-empty{padding:44px 24px;font-size:14px;text-align:center;color:#7A756D}
.wl-note{margin:0;font-size:13px}
.wl-ok{color:#067647}
.wl-err{color:#B42318}
.wl-orgs{display:grid}
.wl-org{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 0;border-top:1px solid #F1EEE9}
.wl-org-name{min-width:240px;font-size:14px;font-weight:600;color:#1A1814}
.wl-org-id{font-size:12px;font-weight:400;color:#8A857D}
.wl-scroll{max-height:340px;overflow-y:auto}
`;

export function WlStyles() {
  return <style>{CSS}</style>;
}

export function PageHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="wl-title">{title}</h1>
      <p className="wl-lead">{children}</p>
    </>
  );
}

export function Card(p: { title?: string; hint?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="wl-card">
      {p.title && (
        <header className="wl-card-head">
          <h2 className="wl-card-title">{p.title}</h2>
          {p.hint && <p className="wl-card-hint">{p.hint}</p>}
        </header>
      )}
      {p.children}
      {p.footer && <footer className="wl-foot">{p.footer}</footer>}
    </section>
  );
}

export const Group = ({ title }: { title: string }) => <div className="wl-group">{title}</div>;

export function SettingRow(p: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="wl-row">
      <span>
        <div className="wl-row-label">{p.label}</div>
        {p.hint && <div className="wl-row-hint">{p.hint}</div>}
      </span>
      {p.children}
    </label>
  );
}

export function LabelledField({ label, width, children }: { label: string; width?: number; children: ReactNode }) {
  return (
    <label className="wl-field" style={width ? { width } : undefined}>
      {label}
      {children}
    </label>
  );
}

export type Tone = 'good' | 'warn' | 'bad' | 'idle';
export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`wl-pill wl-${tone}`}>{children}</span>
);

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-solid';
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean };
export function Btn({ variant = 'primary', small, className, ...rest }: BtnProps) {
  const size = small ? ' wl-btn-sm' : '';
  return (
    <button type="button" className={`wl-btn wl-btn-${variant}${size}${className ? ` ${className}` : ''}`} {...rest} />
  );
}

export function Note({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return <p className={`wl-note ${message.ok ? 'wl-ok' : 'wl-err'}`}>{message.text}</p>;
}
