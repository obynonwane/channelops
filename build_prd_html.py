#!/usr/bin/env python3
"""Generate SAAS_PRD.html — interactive viewer for the ChannelOps PRD."""

import json
import os

SRC = os.path.join(os.path.dirname(__file__), "SAAS_PRD.md")
OUT = os.path.join(os.path.dirname(__file__), "SAAS_PRD.html")

with open(SRC, "r", encoding="utf-8") as f:
    raw_markdown = f.read()

md_js = json.dumps(raw_markdown)  # safely JSON-encoded — no escaping issues

HTML = f"""<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ChannelOps — SaaS PRD</title>
<script src="https://cdn.jsdelivr.net/npm/marked@12/marked.min.js"></script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github-dark.min.css" id="hljs-theme">
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/core.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/sql.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/typescript.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/javascript.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/bash.min.js"></script>
<style>
/* ─── Reset & Base ─────────────────────────────────────────────────── */
*, *::before, *::after {{ box-sizing: border-box; margin: 0; padding: 0; }}

:root {{
  --bg:         #0d1117;
  --surface:    #161b22;
  --surface2:   #21262d;
  --border:     #30363d;
  --accent:     #0ea5e9;
  --accent-dim: #0c4a6e;
  --text:       #e6edf3;
  --text-muted: #8b949e;
  --text-faint: #484f58;
  --green:      #3fb950;
  --yellow:     #d29922;
  --red:        #f85149;
  --sidebar-w:  290px;
  --header-h:   52px;
  --radius:     6px;
  --font:       -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Helvetica, Arial, sans-serif;
  --mono:       "JetBrains Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace;
}}

[data-theme="light"] {{
  --bg:         #ffffff;
  --surface:    #f6f8fa;
  --surface2:   #eaeef2;
  --border:     #d0d7de;
  --text:       #1f2328;
  --text-muted: #57606a;
  --text-faint: #afb8c1;
  --accent-dim: #dbeafe;
}}

html {{ font-size: 15px; scroll-behavior: smooth; }}

body {{
  font-family: var(--font);
  background: var(--bg);
  color: var(--text);
  line-height: 1.7;
  overflow-x: hidden;
}}

/* ─── Progress Bar ─────────────────────────────────────────────────── */
#progress {{
  position: fixed;
  top: 0; left: 0;
  height: 2px;
  width: 0%;
  background: var(--accent);
  z-index: 1000;
  transition: width 0.1s;
}}

/* ─── Header ───────────────────────────────────────────────────────── */
#header {{
  position: fixed;
  top: 0; left: 0; right: 0;
  height: var(--header-h);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  z-index: 100;
}}

#logo {{
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
}}

#logo-badge {{
  background: var(--accent);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}}

#search-wrap {{
  flex: 1;
  max-width: 480px;
  position: relative;
}}

#search {{
  width: 100%;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 13px;
  font-family: var(--font);
  padding: 6px 10px 6px 32px;
  outline: none;
  transition: border-color 0.15s;
}}
#search:focus {{ border-color: var(--accent); }}
#search::placeholder {{ color: var(--text-faint); }}
#search-icon {{
  position: absolute;
  left: 9px; top: 50%;
  transform: translateY(-50%);
  color: var(--text-faint);
  pointer-events: none;
  font-size: 13px;
}}
#search-kbd {{
  position: absolute;
  right: 8px; top: 50%;
  transform: translateY(-50%);
  color: var(--text-faint);
  font-size: 11px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 1px 5px;
}}

#search-results {{
  position: absolute;
  top: calc(100% + 6px);
  left: 0; right: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  max-height: 420px;
  overflow-y: auto;
  display: none;
  z-index: 200;
  box-shadow: 0 8px 32px rgba(0,0,0,0.4);
}}
#search-results.open {{ display: block; }}
.sr-item {{
  padding: 10px 14px;
  cursor: pointer;
  border-bottom: 1px solid var(--border);
  transition: background 0.1s;
}}
.sr-item:last-child {{ border-bottom: none; }}
.sr-item:hover, .sr-item.active {{ background: var(--surface2); }}
.sr-title {{ font-size: 13px; font-weight: 500; color: var(--text); }}
.sr-ctx {{ font-size: 12px; color: var(--text-muted); margin-top: 2px; }}
.sr-ctx mark {{ background: none; color: var(--accent); font-weight: 500; }}
.sr-section {{ font-size: 11px; color: var(--text-faint); margin-top: 3px; }}

#header-actions {{
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}}

.btn-icon {{
  background: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  cursor: pointer;
  font-size: 14px;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}}
.btn-icon:hover {{ color: var(--text); border-color: var(--text-muted); background: var(--surface2); }}

#mobile-toggle {{ display: none; }}

/* ─── Layout ───────────────────────────────────────────────────────── */
#app {{
  display: flex;
  padding-top: var(--header-h);
  min-height: 100vh;
}}

/* ─── Sidebar ──────────────────────────────────────────────────────── */
#sidebar {{
  position: fixed;
  top: var(--header-h);
  left: 0;
  width: var(--sidebar-w);
  height: calc(100vh - var(--header-h));
  overflow-y: auto;
  border-right: 1px solid var(--border);
  background: var(--surface);
  padding: 12px 0 40px;
  z-index: 90;
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}}

#sidebar-search {{
  margin: 0 12px 8px;
}}

#toc {{ list-style: none; }}

.toc-h2 {{ margin-top: 2px; }}
.toc-h2 > .toc-link {{
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 16px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-muted);
  text-decoration: none;
  border-radius: 0;
  transition: color 0.15s, background 0.15s;
  cursor: pointer;
}}
.toc-h2 > .toc-link:hover {{ color: var(--text); background: var(--surface2); }}
.toc-h2 > .toc-link.active {{ color: var(--accent); background: var(--accent-dim); }}

.toc-toggle {{
  background: none;
  border: none;
  color: inherit;
  font-size: 10px;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  transition: transform 0.15s;
  flex-shrink: 0;
}}
.toc-toggle.open {{ transform: rotate(90deg); }}

.toc-num {{
  font-size: 10px;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
  min-width: 22px;
}}

.toc-children {{
  list-style: none;
  display: none;
  padding-left: 0;
}}
.toc-children.open {{ display: block; }}

.toc-h3 > .toc-link {{
  display: block;
  padding: 3px 16px 3px 38px;
  font-size: 12px;
  color: var(--text-faint);
  text-decoration: none;
  transition: color 0.15s, background 0.15s;
}}
.toc-h3 > .toc-link:hover {{ color: var(--text-muted); background: var(--surface2); }}
.toc-h3 > .toc-link.active {{ color: var(--accent); }}

/* ─── Main Content ─────────────────────────────────────────────────── */
#main {{
  margin-left: var(--sidebar-w);
  flex: 1;
  min-width: 0;
}}

#content {{
  max-width: 860px;
  padding: 48px 56px 120px;
  margin: 0 auto;
}}

/* ─── Typography ───────────────────────────────────────────────────── */
#content h1 {{
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text);
  margin-bottom: 8px;
  line-height: 1.2;
}}

#content h2 {{
  font-size: 1.35rem;
  font-weight: 600;
  color: var(--text);
  margin: 56px 0 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
  letter-spacing: -0.01em;
  scroll-margin-top: calc(var(--header-h) + 16px);
}}

#content h3 {{
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--text);
  margin: 32px 0 12px;
  scroll-margin-top: calc(var(--header-h) + 16px);
}}

#content h4 {{
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-muted);
  margin: 24px 0 8px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  scroll-margin-top: calc(var(--header-h) + 16px);
}}

#content p {{
  margin-bottom: 14px;
  color: var(--text);
}}

#content a {{
  color: var(--accent);
  text-decoration: none;
}}
#content a:hover {{ text-decoration: underline; }}

/* anchor link on heading hover */
.heading-wrap {{
  position: relative;
  display: flex;
  align-items: baseline;
  gap: 8px;
}}
.anchor-link {{
  font-size: 14px;
  color: var(--text-faint);
  opacity: 0;
  text-decoration: none;
  transition: opacity 0.15s;
  flex-shrink: 0;
  margin-top: 2px;
}}
.heading-wrap:hover .anchor-link {{ opacity: 1; }}
.anchor-link:hover {{ color: var(--accent) !important; text-decoration: none !important; }}

/* ─── Lists ────────────────────────────────────────────────────────── */
#content ul, #content ol {{
  padding-left: 24px;
  margin-bottom: 14px;
}}
#content li {{ margin-bottom: 4px; }}
#content li > ul, #content li > ol {{ margin-bottom: 4px; margin-top: 4px; }}

/* ─── Tables ───────────────────────────────────────────────────────── */
.table-wrap {{
  overflow-x: auto;
  margin: 24px 0;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
  -webkit-overflow-scrolling: touch;
}}

.table-wrap::-webkit-scrollbar {{ height: 4px; }}
.table-wrap::-webkit-scrollbar-track {{ background: transparent; }}
.table-wrap::-webkit-scrollbar-thumb {{ background: var(--border); border-radius: 2px; }}

#content table {{
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
  table-layout: auto;
}}

/* Sticky header */
#content thead {{
  position: sticky;
  top: 0;
  z-index: 1;
}}

#content thead tr {{
  background: var(--surface2);
}}

#content th {{
  text-align: left;
  padding: 10px 16px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  border-bottom: 2px solid var(--border);
  white-space: nowrap;
  background: var(--surface2);
}}

/* Zebra striping */
#content tbody tr:nth-child(even) td {{
  background: rgba(255,255,255,0.025);
}}

[data-theme="light"] #content tbody tr:nth-child(even) td {{
  background: rgba(0,0,0,0.03);
}}

#content td {{
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  color: var(--text);
  vertical-align: top;
  word-break: break-word;
  min-width: 80px;
  line-height: 1.6;
}}

#content tr:last-child td {{ border-bottom: none; }}

/* Row hover — tinted accent instead of flat surface */
#content tbody tr:hover td {{
  background: rgba(14,165,233,0.06) !important;
}}

/* First column = label/key column — slightly bold */
#content tbody td:first-child {{
  font-weight: 500;
  color: var(--text);
}}

/* Code inside cells — keep readable */
#content td code, #content th code {{
  font-size: 0.82em;
  white-space: nowrap;
  padding: 1px 4px;
}}

/* Tick/cross/emoji-only cells — center align */
#content td:only-child {{ text-align: center; }}

/* ─── Code ─────────────────────────────────────────────────────────── */
#content code {{
  font-family: var(--mono);
  font-size: 0.82em;
  background: var(--surface2);
  color: #f97316;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--border);
}}

#content pre {{
  background: #010409;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 18px 20px;
  overflow-x: auto;
  margin: 16px 0;
  position: relative;
}}

#content pre code {{
  background: none;
  border: none;
  padding: 0;
  color: #e6edf3;
  font-size: 0.82rem;
  line-height: 1.6;
}}

.copy-btn {{
  position: absolute;
  top: 8px; right: 8px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-family: var(--font);
  padding: 3px 8px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s;
}}
#content pre:hover .copy-btn {{ opacity: 1; }}
.copy-btn:hover {{ color: var(--text); background: var(--border); }}
.copy-btn.copied {{ color: var(--green); }}

/* ─── Blockquotes ──────────────────────────────────────────────────── */
#content blockquote {{
  border-left: 3px solid var(--accent);
  padding: 12px 18px;
  margin: 16px 0;
  background: var(--surface);
  border-radius: 0 var(--radius) var(--radius) 0;
  color: var(--text-muted);
  font-size: 0.94em;
}}

#content blockquote p {{ margin-bottom: 6px; color: var(--text-muted); }}
#content blockquote p:last-child {{ margin-bottom: 0; }}
#content blockquote strong {{ color: var(--text); }}

/* ─── HR ───────────────────────────────────────────────────────────── */
#content hr {{
  border: none;
  border-top: 1px solid var(--border);
  margin: 40px 0;
}}

/* ─── Inline highlight ─────────────────────────────────────────────── */
.highlight-match {{
  background: rgba(14,165,233,0.25);
  color: var(--accent);
  border-radius: 2px;
  padding: 0 1px;
}}

/* ─── Back to top ──────────────────────────────────────────────────── */
#back-top {{
  position: fixed;
  bottom: 28px;
  right: 28px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 50%;
  width: 36px; height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s, color 0.15s, background 0.15s;
  z-index: 50;
  font-size: 16px;
}}
#back-top.visible {{ opacity: 1; pointer-events: all; }}
#back-top:hover {{ color: var(--text); background: var(--border); }}

/* ─── Stats bar ────────────────────────────────────────────────────── */
#stats {{
  display: flex;
  gap: 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  font-size: 11.5px;
  color: var(--text-faint);
  overflow-x: auto;
}}
.stat {{
  padding: 7px 18px;
  border-right: 1px solid var(--border);
  white-space: nowrap;
}}
.stat strong {{ color: var(--text-muted); }}

/* ─── Section badge ────────────────────────────────────────────────── */
.section-badge {{
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-faint);
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 7px;
  margin-left: 8px;
  font-weight: 500;
  vertical-align: middle;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}}
.section-badge:hover {{ color: var(--accent); border-color: var(--accent); }}

/* ─── No results ───────────────────────────────────────────────────── */
#no-results {{
  display: none;
  text-align: center;
  padding: 80px 40px;
  color: var(--text-faint);
}}
#no-results.show {{ display: block; }}

/* ─── Print ────────────────────────────────────────────────────────── */
@media print {{
  #header, #sidebar, #progress, #back-top, #stats {{ display: none !important; }}
  #main {{ margin-left: 0 !important; }}
  #content {{ max-width: 100% !important; padding: 0 !important; }}
  [data-theme="dark"] {{ --bg: white; --text: black; --surface: #f5f5f5; --border: #ccc; }}
  #content pre {{ border: 1px solid #ccc; }}
  #content a {{ color: #0070f3; }}
}}

/* ─── Responsive ───────────────────────────────────────────────────── */
@media (max-width: 900px) {{
  #sidebar {{ transform: translateX(-100%); transition: transform 0.2s; }}
  #sidebar.open {{ transform: translateX(0); }}
  #main {{ margin-left: 0; }}
  #content {{ padding: 32px 24px 80px; }}
  #mobile-toggle {{ display: flex; }}
}}

@media (max-width: 600px) {{
  #content {{ padding: 24px 16px 80px; }}
  #content h2 {{ font-size: 1.15rem; }}
}}

/* ─── Scrollbar ────────────────────────────────────────────────────── */
::-webkit-scrollbar {{ width: 6px; height: 6px; }}
::-webkit-scrollbar-track {{ background: transparent; }}
::-webkit-scrollbar-thumb {{ background: var(--border); border-radius: 3px; }}
::-webkit-scrollbar-thumb:hover {{ background: var(--text-faint); }}

/* ─── Spinner ──────────────────────────────────────────────────────── */
#loader {{
  position: fixed; inset: 0;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  gap: 16px;
  font-size: 14px;
  color: var(--text-muted);
}}
.spinner {{
  width: 32px; height: 32px;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}}
@keyframes spin {{ to {{ transform: rotate(360deg); }} }}
</style>
</head>
<body>

<!-- Loading screen -->
<div id="loader">
  <div class="spinner"></div>
  Rendering PRD…
</div>

<!-- Reading progress -->
<div id="progress"></div>

<!-- Header -->
<header id="header">
  <button class="btn-icon" id="mobile-toggle" aria-label="Toggle sidebar">☰</button>
  <a href="#" id="logo" onclick="window.scrollTo(0,0);return false;">
    <span>ChannelOps</span>
    <span id="logo-badge">PRD</span>
  </a>
  <div id="search-wrap">
    <span id="search-icon">⌕</span>
    <input id="search" type="text" placeholder="Search sections, concepts, tables…" autocomplete="off" spellcheck="false">
    <span id="search-kbd">/</span>
    <div id="search-results"></div>
  </div>
  <div id="header-actions">
    <button class="btn-icon" id="theme-toggle" title="Toggle light/dark mode">◑</button>
    <button class="btn-icon" id="print-btn" title="Print / Save as PDF" onclick="window.print()">⎙</button>
  </div>
</header>

<!-- Stats bar -->
<div id="stats" style="margin-left:var(--sidebar-w); padding-top:var(--header-h);">
</div>

<!-- Main layout -->
<div id="app">
  <nav id="sidebar" aria-label="Table of contents">
    <ul id="toc"></ul>
  </nav>
  <div id="main">
    <div id="content"></div>
    <div id="no-results">
      <div style="font-size:2rem;margin-bottom:12px;">⌕</div>
      <div>No sections match your search.</div>
      <div style="margin-top:8px;font-size:12px;">Try a different term or <a href="#" id="clear-search" style="color:var(--accent)">clear search</a>.</div>
    </div>
  </div>
</div>

<!-- Back to top -->
<button id="back-top" title="Back to top" onclick="window.scrollTo({{top:0,behavior:'smooth'}})">↑</button>

<!-- Markdown source -->
<script id="prd-source" type="application/json">{md_js}</script>

<script>
(function() {{
  'use strict';

  // ── Markdown source ──────────────────────────────────────────────────
  const RAW = JSON.parse(document.getElementById('prd-source').textContent);

  // ── Marked config ────────────────────────────────────────────────────
  const renderer = new marked.Renderer();

  // Wrap tables for horizontal scroll
  renderer.table = function(header, body) {{
    return `<div class="table-wrap"><table><thead>${{header}}</thead><tbody>${{body}}</tbody></table></div>`;
  }};

  // Add heading IDs + anchor links + wrapping
  renderer.heading = function(text, level) {{
    const slug = text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^a-z0-9\\s-]/g, '')
      .replace(/\\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    const anchor = `<a class="anchor-link" href="#${{slug}}" title="Copy link">§</a>`;
    return `<h${{level}} id="${{slug}}"><span class="heading-wrap">${{text}}${{level <= 3 ? anchor : ''}}</span></h${{level}}>`;
  }};

  marked.setOptions({{
    renderer,
    gfm: true,
    breaks: false,
    highlight: function(code, lang) {{
      if (lang && hljs.getLanguage(lang)) {{
        try {{ return hljs.highlight(code, {{ language: lang }}).value; }} catch(e) {{}}
      }}
      return hljs.highlightAuto(code).value;
    }}
  }});

  // ── Render ───────────────────────────────────────────────────────────
  const contentEl   = document.getElementById('content');
  const tocEl       = document.getElementById('toc');
  const searchEl    = document.getElementById('search');
  const resultsEl   = document.getElementById('search-results');
  const progressEl  = document.getElementById('progress');
  const backTopEl   = document.getElementById('back-top');
  const statsEl     = document.getElementById('stats');
  const noResults   = document.getElementById('no-results');
  const loader      = document.getElementById('loader');
  const statsBar    = document.getElementById('stats');

  // Render markdown async so loader shows
  setTimeout(function() {{
    contentEl.innerHTML = marked.parse(RAW);

    // Add copy buttons to code blocks
    contentEl.querySelectorAll('pre').forEach(function(pre) {{
      const btn = document.createElement('button');
      btn.className = 'copy-btn';
      btn.textContent = 'Copy';
      btn.addEventListener('click', function() {{
        const code = pre.querySelector('code');
        navigator.clipboard.writeText(code ? code.textContent : pre.textContent).then(function() {{
          btn.textContent = 'Copied!';
          btn.classList.add('copied');
          setTimeout(function() {{ btn.textContent = 'Copy'; btn.classList.remove('copied'); }}, 1500);
        }});
      }});
      pre.appendChild(btn);
    }});

    // Wrap h2/h3 anchor links
    contentEl.querySelectorAll('a.anchor-link').forEach(function(a) {{
      a.addEventListener('click', function(e) {{
        e.preventDefault();
        const href = a.getAttribute('href');
        const target = document.querySelector(href);
        if (target) {{
          target.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
          history.replaceState(null, '', href);
        }}
        navigator.clipboard.writeText(location.origin + location.pathname + href).catch(function(){{}});
      }});
    }});

    // ── Build TOC ─────────────────────────────────────────────────────
    const headings = Array.from(contentEl.querySelectorAll('h1,h2,h3'));
    const allSections = [];
    let currentH2Li = null;
    let currentChildren = null;
    let h2Count = 0;

    headings.forEach(function(h) {{
      const text = h.textContent.replace(/§$/, '').trim();
      const id   = h.getAttribute('id');
      if (!id) return;

      if (h.tagName === 'H1') return; // skip the main title in TOC

      if (h.tagName === 'H2') {{
        h2Count++;
        const li = document.createElement('li');
        li.className = 'toc-h2';

        const link = document.createElement('a');
        link.className = 'toc-link';
        link.href = '#' + id;
        link.dataset.id = id;

        const numSpan = document.createElement('span');
        numSpan.className = 'toc-num';
        numSpan.textContent = '§' + (h2Count < 10 ? h2Count : h2Count);

        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'toc-toggle';
        toggleBtn.textContent = '▶';
        toggleBtn.setAttribute('aria-label', 'Toggle subsections');

        const textNode = document.createTextNode(text.replace(/^##\\s*\\d+\\.\\s*/, '').replace(/^\\d+\\.\\s*/, '').split('—')[0].trim());

        link.appendChild(numSpan);
        link.appendChild(toggleBtn);
        link.appendChild(textNode);

        const childUl = document.createElement('ul');
        childUl.className = 'toc-children';

        link.addEventListener('click', function(e) {{
          e.preventDefault();
          const target = document.getElementById(id);
          if (target) target.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
        }});

        toggleBtn.addEventListener('click', function(e) {{
          e.stopPropagation();
          childUl.classList.toggle('open');
          toggleBtn.classList.toggle('open');
        }});

        li.appendChild(link);
        li.appendChild(childUl);
        tocEl.appendChild(li);

        currentH2Li = li;
        currentChildren = childUl;
        allSections.push({{ el: h, id, text, level: 2, tocLink: link }});

      }} else if (h.tagName === 'H3' && currentChildren) {{
        const li = document.createElement('li');
        li.className = 'toc-h3';

        const link = document.createElement('a');
        link.className = 'toc-link';
        link.href = '#' + id;
        link.dataset.id = id;
        link.textContent = text.replace(/^###\\s*/, '');

        link.addEventListener('click', function(e) {{
          e.preventDefault();
          const target = document.getElementById(id);
          if (target) target.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
          // open parent
          if (currentChildren) currentChildren.classList.add('open');
        }});

        li.appendChild(link);
        currentChildren.appendChild(li);
        allSections.push({{ el: h, id, text, level: 3, tocLink: link }});
      }}
    }});

    // ── Stats bar ─────────────────────────────────────────────────────
    const wordCount = RAW.split(/\\s+/).length;
    const tableCount = contentEl.querySelectorAll('table').length;
    const codeCount  = contentEl.querySelectorAll('pre').length;
    const sectionCount = contentEl.querySelectorAll('h2').length;
    const subsectionCount = contentEl.querySelectorAll('h3').length;

    statsBar.innerHTML = [
      `<div class="stat">📄 <strong>${{sectionCount}}</strong> sections</div>`,
      `<div class="stat">📑 <strong>${{subsectionCount}}</strong> subsections</div>`,
      `<div class="stat">📊 <strong>${{tableCount}}</strong> tables</div>`,
      `<div class="stat">💻 <strong>${{codeCount}}</strong> code blocks</div>`,
      `<div class="stat">📝 <strong>${{(wordCount/1000).toFixed(0)}}k</strong> words</div>`,
    ].join('');

    // ── Intersection Observer (active TOC) ────────────────────────────
    const allTocLinks = tocEl.querySelectorAll('.toc-link[data-id]');

    const observer = new IntersectionObserver(function(entries) {{
      entries.forEach(function(entry) {{
        if (entry.isIntersecting) {{
          const id = entry.target.getAttribute('id');
          allTocLinks.forEach(function(l) {{
            l.classList.remove('active');
          }});
          const active = tocEl.querySelector(`.toc-link[data-id="${{id}}"]`);
          if (active) {{
            active.classList.add('active');
            // Open parent if it's an h3
            const parentUl = active.closest('.toc-children');
            if (parentUl) parentUl.classList.add('open');
            const toggle = parentUl && parentUl.previousElementSibling && parentUl.previousElementSibling.querySelector('.toc-toggle');
            if (toggle) toggle.classList.add('open');
            // Scroll TOC to show active item
            active.scrollIntoView({{ block: 'nearest', behavior: 'smooth' }});
          }}
        }}
      }});
    }}, {{ rootMargin: '-52px 0px -60% 0px', threshold: 0 }});

    allSections.forEach(function(s) {{ observer.observe(s.el); }});

    // ── Search ────────────────────────────────────────────────────────
    const lines = RAW.split('\\n');
    const searchIndex = [];

    // Build search index from headings + surrounding text
    let currentSection = '';
    let currentSectionId = '';
    let buffer = [];

    function commitBuffer() {{
      if (currentSectionId && buffer.length) {{
        searchIndex.push({{
          id: currentSectionId,
          title: currentSection,
          body: buffer.join(' ').replace(/[#*`|>_~\\[\\]]/g, ' ').replace(/\\s+/g, ' ').substring(0, 400)
        }});
      }}
      buffer = [];
    }}

    lines.forEach(function(line) {{
      if (line.startsWith('## ') || line.startsWith('### ')) {{
        commitBuffer();
        currentSection = line.replace(/^#+\\s*/, '').replace(/^\\d+\\.\\s*/, '').trim();
        currentSectionId = currentSection
          .toLowerCase()
          .replace(/[^a-z0-9\\s-]/g, '')
          .replace(/\\s+/g, '-')
          .replace(/-+/g, '-');
      }} else {{
        buffer.push(line);
      }}
    }});
    commitBuffer();

    let searchTimeout;
    let activeResultIdx = -1;
    let currentResults = [];

    searchEl.addEventListener('input', function() {{
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(doSearch, 150);
    }});

    searchEl.addEventListener('keydown', function(e) {{
      if (e.key === 'Escape') {{
        closeSearch();
        searchEl.blur();
      }} else if (e.key === 'ArrowDown') {{
        e.preventDefault();
        activeResultIdx = Math.min(activeResultIdx + 1, currentResults.length - 1);
        updateActiveResult();
      }} else if (e.key === 'ArrowUp') {{
        e.preventDefault();
        activeResultIdx = Math.max(activeResultIdx - 1, 0);
        updateActiveResult();
      }} else if (e.key === 'Enter' && activeResultIdx >= 0) {{
        e.preventDefault();
        const item = currentResults[activeResultIdx];
        if (item) navigateToResult(item);
      }}
    }});

    function doSearch() {{
      const q = searchEl.value.trim();
      if (!q) {{ closeSearch(); return; }}

      const terms = q.toLowerCase().split(/\\s+/);
      currentResults = searchIndex.filter(function(entry) {{
        const hay = (entry.title + ' ' + entry.body).toLowerCase();
        return terms.every(function(t) {{ return hay.includes(t); }});
      }}).slice(0, 12);

      activeResultIdx = -1;
      renderSearchResults(currentResults, q);
    }}

    function renderSearchResults(results, q) {{
      if (!results.length) {{
        resultsEl.innerHTML = '<div class="sr-item"><div class="sr-ctx">No matches found</div></div>';
        resultsEl.classList.add('open');
        return;
      }}

      resultsEl.innerHTML = results.map(function(r, i) {{
        const body = highlight(r.body, q);
        const excerpt = body.substring(0, 140) + (r.body.length > 140 ? '…' : '');
        return `<div class="sr-item" data-idx="${{i}}">
          <div class="sr-title">${{highlight(r.title, q)}}</div>
          <div class="sr-ctx">${{excerpt}}</div>
        </div>`;
      }}).join('');

      resultsEl.querySelectorAll('.sr-item').forEach(function(item) {{
        item.addEventListener('click', function() {{
          const idx = parseInt(item.dataset.idx, 10);
          navigateToResult(results[idx]);
        }});
      }});

      resultsEl.classList.add('open');
    }}

    function highlight(text, q) {{
      const terms = q.trim().split(/\\s+/);
      let result = text;
      terms.forEach(function(t) {{
        const re = new RegExp('(' + t.replace(/[.*+?^${{}}()|[\\]\\\\]/g, '\\\\$&') + ')', 'gi');
        result = result.replace(re, '<mark>$1</mark>');
      }});
      return result;
    }}

    function updateActiveResult() {{
      resultsEl.querySelectorAll('.sr-item').forEach(function(item, i) {{
        item.classList.toggle('active', i === activeResultIdx);
      }});
    }}

    function navigateToResult(result) {{
      const target = document.getElementById(result.id);
      if (target) {{
        closeSearch();
        searchEl.value = '';
        target.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
        // Flash effect
        target.style.transition = 'background 0.3s';
        target.style.background = 'var(--accent-dim)';
        setTimeout(function() {{ target.style.background = ''; }}, 1200);
      }}
    }}

    function closeSearch() {{
      resultsEl.classList.remove('open');
      currentResults = [];
    }}

    document.addEventListener('click', function(e) {{
      if (!e.target.closest('#search-wrap')) closeSearch();
    }});

    // Keyboard shortcut: / to focus search
    document.addEventListener('keydown', function(e) {{
      if (e.key === '/' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {{
        e.preventDefault();
        searchEl.focus();
        searchEl.select();
      }}
    }});

    // ── TOC filter ────────────────────────────────────────────────────
    // (sidebar search already removed; global search handles it)

    // ── Progress + back-to-top ────────────────────────────────────────
    window.addEventListener('scroll', function() {{
      const scrollTop = window.scrollY;
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      progressEl.style.width = (docH > 0 ? (scrollTop / docH * 100) : 0) + '%';
      backTopEl.classList.toggle('visible', scrollTop > 400);
    }});

    // ── Theme toggle ──────────────────────────────────────────────────
    const themeBtn = document.getElementById('theme-toggle');
    const hljsTheme = document.getElementById('hljs-theme');
    themeBtn.addEventListener('click', function() {{
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
      hljsTheme.href = isDark
        ? 'https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github.min.css'
        : 'https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github-dark.min.css';
      localStorage.setItem('co-prd-theme', isDark ? 'light' : 'dark');
    }});

    // Restore saved theme
    const savedTheme = localStorage.getItem('co-prd-theme');
    if (savedTheme) {{
      document.documentElement.setAttribute('data-theme', savedTheme);
      if (savedTheme === 'light') {{
        hljsTheme.href = 'https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github.min.css';
      }}
    }}

    // ── Mobile sidebar ────────────────────────────────────────────────
    const sidebar = document.getElementById('sidebar');
    document.getElementById('mobile-toggle').addEventListener('click', function() {{
      sidebar.classList.toggle('open');
    }});
    document.addEventListener('click', function(e) {{
      if (window.innerWidth <= 900 && !e.target.closest('#sidebar') && !e.target.closest('#mobile-toggle')) {{
        sidebar.classList.remove('open');
      }}
    }});

    // Adjust stats bar position
    statsBar.style.marginLeft = 'var(--sidebar-w)';
    statsBar.style.paddingTop = '0';

    // ── Open first h2's children ──────────────────────────────────────
    const firstToggle = tocEl.querySelector('.toc-toggle');
    const firstChildren = tocEl.querySelector('.toc-children');
    if (firstToggle && firstChildren) {{
      firstToggle.classList.add('open');
      firstChildren.classList.add('open');
    }}

    // Done — hide loader
    loader.style.display = 'none';
  }}, 50);

}})();
</script>
</body>
</html>"""

with open(OUT, "w", encoding="utf-8") as f:
    f.write(HTML)

size_kb = os.path.getsize(OUT) / 1024
print(f"✓ Written: {OUT}")
print(f"  Size: {size_kb:.0f} KB")
