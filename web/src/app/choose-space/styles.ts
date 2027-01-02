export const CHOOSE_SPACE_CSS = `
.cs-page{min-height:100vh;background:var(--color-bg);color:var(--color-text);display:flex;justify-content:center;padding:56px 24px 80px}
.cs-wrap{width:100%;max-width:880px;animation:cs-rise .2s ease-out both}
.cs-top{display:flex;justify-content:space-between;align-items:center;margin:0 0 48px}
.cs-brand{font-family:var(--font-sora),sans-serif;font-size:18px;color:var(--color-brand);margin:0}
.cs-title{font-family:var(--font-sora),sans-serif;font-weight:500;font-size:40px;line-height:1.1;letter-spacing:-0.01em;margin:0 0 12px}
.cs-lede{font-size:16px;line-height:1.55;color:var(--color-text-secondary);max-width:620px;margin:0 0 40px}
.cs-eyebrow{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--color-text-muted);margin:0 0 6px}
.cs-section{margin:0 0 40px}
.cs-hero{background:var(--color-surface);border:1px solid var(--color-border);border-radius:16px;padding:22px;box-shadow:0 1px 2px var(--color-border);margin-bottom:16px}
.cs-hero h3{font-family:var(--font-sora),sans-serif;font-weight:500;font-size:22px;margin:0 0 6px}
.cs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
.cs-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;transition:border-color .2s,box-shadow .2s}
.cs-card:hover{border-color:var(--color-border-strong)}
.cs-card h3,.cs-hero h3{overflow-wrap:anywhere;min-width:0}
.cs-card h3{font-size:15px;font-weight:600;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cs-card,.cs-hero{min-width:0}
.cs-meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-card .cs-desc,.cs-card .cs-note{font-size:12px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.cs-card .cs-meta{font-size:12px}
.cs-card .cs-note{display:block;-webkit-line-clamp:unset;overflow:visible}
.cs-card .cs-primary,.cs-card .cs-secondary{padding:7px 12px;font-size:13px}
.cs-card .cs-quiet{white-space:nowrap}
.cs-desc{font-size:14px;line-height:1.5;color:var(--color-text-secondary);margin:0}
.cs-meta{font-size:13px;color:var(--color-text-muted);margin:0}
.cs-note{font-size:13px;line-height:1.5;color:var(--color-text-secondary);margin:0}
.cs-invited{font-size:13px;font-weight:600;color:var(--color-brand);margin:0}
.cs-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:auto;padding-top:6px}
.cs-primary{background:var(--color-brand);color:var(--color-surface);border:0;border-radius:10px;padding:10px 18px;font-size:14px;font-weight:600;cursor:pointer;transition:background .2s}
.cs-primary:hover:not(:disabled){background:var(--color-brand-hover)}
.cs-primary:disabled{opacity:.55;cursor:not-allowed}
.cs-secondary{background:var(--color-surface);color:var(--color-text);border:1px solid var(--color-border-strong);border-radius:10px;padding:10px 18px;font-size:14px;font-weight:600;cursor:pointer}
.cs-secondary:disabled{color:var(--color-text-disabled);cursor:not-allowed}
.cs-quiet{background:none;border:0;padding:4px 0;font-size:13px;font-weight:500;color:var(--color-text-secondary);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.cs-quiet:hover{color:var(--color-text)}
.cs-waiting{background:var(--color-brand-light);border:1px solid var(--color-brand-border);border-radius:10px;padding:10px 12px;font-size:13px;color:var(--color-text)}
.cs-waiting strong{display:block}
.cs-card,.cs-hero{position:relative}
.cs-stretch{background:none;border:0;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer}
.cs-stretch::after{content:'';position:absolute;inset:0;border-radius:inherit}
.cs-open{cursor:pointer;transition:border-color .2s}
.cs-open:hover,.cs-open:focus-within{border-color:var(--color-brand)}
.cs-open .cs-count{position:relative;z-index:1}
.cs-open::after{content:'\\2192';position:absolute;color:var(--color-text-disabled);transition:color .2s,transform .2s;pointer-events:none}
.cs-card.cs-open::after{top:10px;right:14px;font-size:16px}
.cs-hero.cs-open::after{top:50%;right:26px;font-size:28px;transform:translateY(-50%)}
.cs-open:hover::after,.cs-open:focus-within::after{color:var(--color-brand)}
.cs-hero.cs-open:hover::after{transform:translate(4px,-50%)}
.cs-card.cs-open h3{padding-right:20px}
.cs-hero.cs-open{padding-right:72px}
.cs-card .cs-actions,.cs-hero .cs-actions{flex-direction:column;align-items:stretch;gap:6px}
.cs-card .cs-actions .cs-primary,.cs-card .cs-actions .cs-secondary,.cs-hero .cs-actions .cs-primary,.cs-hero .cs-actions .cs-secondary{width:100%;text-align:center}
.cs-card .cs-actions .cs-quiet{align-self:center}
.cs-count{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;text-decoration-color:var(--color-border-strong);text-underline-offset:3px;cursor:pointer}
.cs-count:hover{color:var(--color-text)}
.cs-create{background:var(--color-success-light);border:1px dashed var(--color-success);cursor:pointer;font:inherit;color:inherit;align-items:center;justify-content:center;text-align:center}
.cs-plus{font-size:32px;line-height:1;font-weight:300;color:var(--color-success)}
.cs-create h3{color:var(--color-success)}
.cs-input{border:1px solid var(--color-border-strong);border-radius:10px;padding:10px 12px;font-size:14px;width:100%;background:var(--color-surface);color:var(--color-text)}
.cs-error{background:var(--color-error-light);color:var(--color-error);border-radius:10px;padding:10px 14px;font-size:14px;margin:0 0 20px}
.cs-muted{font-size:14px;color:var(--color-text-muted)}
.cs-scrim{position:fixed;inset:0;background:var(--overlay-dim);display:flex;justify-content:flex-end;align-items:stretch;z-index:50;animation:cs-fade .2s ease-out both}
.cs-sheet{background:var(--color-surface);width:min(420px,100%);padding:28px;overflow-y:auto;animation:cs-slide .2s ease-out both}
.cs-sheet-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:20px}
.cs-sheet-title{font-family:var(--font-sora),sans-serif;font-weight:500;font-size:24px;margin:0}
.cs-people{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.cs-people li{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--color-border)}
.cs-avatar{width:32px;height:32px;border-radius:50%;background:var(--color-brand-light);color:var(--color-brand);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;flex:none}
.cs-person-name{flex:1;font-size:15px}
.cs-role{font-size:13px;color:var(--color-text-muted)}
.cs-page button:focus-visible{outline:2px solid var(--color-brand);outline-offset:2px}
.cs-stretch:focus-visible{outline:none}
.cs-open:focus-within{outline:2px solid var(--color-brand);outline-offset:2px}
@keyframes cs-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes cs-fade{from{opacity:0}to{opacity:1}}
@keyframes cs-slide{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}
@media (max-width:640px){
  .cs-page{padding:32px 16px 64px}
  .cs-title{font-size:30px}
  .cs-brand{margin-bottom:32px}
  .cs-hero{padding:20px}
  .cs-scrim{align-items:flex-end}
  .cs-sheet{width:100%;max-height:80vh;border-radius:20px 20px 0 0;animation-name:cs-rise}
}
@media (prefers-reduced-motion:reduce){.cs-wrap,.cs-scrim,.cs-sheet{animation:none}.cs-card,.cs-open::after{transition:none}}
`;
