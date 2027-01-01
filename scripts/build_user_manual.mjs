import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const playwright = require('/usr/local/share/bun-global/node_modules/playwright-core');

const OUTPUT_DIR = path.resolve(process.cwd(), 'docs');
const OUTPUT_PDF = path.join(OUTPUT_DIR, 'Armonia_OS_User_Manual.pdf');

const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Armonía OS — Comprehensive User Manual</title>
<style>
  @page {
    size: Letter;
    margin: 18mm 16mm 18mm 16mm;
    @top-left {
      content: "Armonía OS — Comprehensive User Manual";
      font-family: 'Noto Sans', 'Liberation Sans', sans-serif;
      font-size: 7.4pt;
      color: #64748b;
      vertical-align: bottom;
      padding-bottom: 4mm;
    }
    @top-right {
      content: "Edition 1.0 · 8-Model Free-Tier OS";
      font-family: 'JetBrains Mono', monospace;
      font-size: 7pt;
      color: #64748b;
      vertical-align: bottom;
      padding-bottom: 4mm;
    }
    @bottom-left {
      content: "Intent-First Progressive Web OS · MIT License";
      font-family: 'Noto Sans', 'Liberation Sans', sans-serif;
      font-size: 7.4pt;
      color: #64748b;
      vertical-align: top;
      padding-top: 4mm;
    }
    @bottom-right {
      content: "Page " counter(page) " of " counter(pages);
      font-family: 'JetBrains Mono', monospace;
      font-size: 7.2pt;
      color: #475569;
      vertical-align: top;
      padding-top: 4mm;
    }
  }

  @page cover {
    size: Letter;
    margin: 0;
    @top-left { content: none; }
    @top-right { content: none; }
    @bottom-left { content: none; }
    @bottom-right { content: none; }
  }

  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  :root {
    --obsidian: #0b0e18;
    --obsidian-mid: #13192b;
    --ink: #0f172a;
    --ink-soft: #334155;
    --ink-muted: #64748b;
    --accent: #0284c7;
    --accent-soft: #e0f2fe;
    --accent-dark: #0369a1;
    --surface: #f8fafc;
    --hairline: #e2e8f0;
    --emerald: #059669;
    --emerald-soft: #ecfdf5;
    --amber: #b45309;
    --amber-soft: #fffbeb;
  }

  html, body {
    margin: 0;
    padding: 0;
    font-family: 'Noto Sans', 'Liberation Sans', sans-serif;
    font-size: 9.2pt;
    line-height: 1.5;
    color: var(--ink);
    background: #ffffff;
  }

  /* ── COVER PAGE ─────────────────────────────────────────────── */
  .cover-page {
    page: cover;
    width: 215.9mm;
    height: 279.4mm;
    background: radial-gradient(circle at 76% 24%, #182544 0%, #0b0e18 58%, #070910 100%);
    color: #ffffff;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 22mm 21mm 19mm 21mm;
    page-break-after: always;
    position: relative;
    overflow: hidden;
  }

  .cover-grid-bg {
    position: absolute;
    inset: 0;
    opacity: 0.16;
    pointer-events: none;
  }

  .cover-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
    z-index: 2;
  }

  .cover-eyebrow {
    font-size: 8.4pt;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.58);
    font-weight: 500;
  }

  .cover-edition {
    font-family: 'JetBrains Mono', monospace;
    font-size: 8pt;
    color: rgba(186, 230, 253, 0.9);
    background: rgba(255, 255, 255, 0.07);
    padding: 4px 12px;
    border-radius: 999px;
  }

  .cover-hero {
    position: relative;
    z-index: 2;
    margin-top: -6mm;
  }

  .cover-emblem {
    width: 78px;
    height: 78px;
    margin-bottom: 10mm;
  }

  .cover-title {
    font-family: 'Noto Sans Display', 'Noto Sans', sans-serif;
    font-size: 46pt;
    font-weight: 200;
    letter-spacing: -0.025em;
    line-height: 1.04;
    margin: 0 0 5mm 0;
    color: #ffffff;
    border: none;
    padding: 0;
  }

  .cover-subtitle {
    font-family: 'Noto Sans Display', 'Noto Sans', sans-serif;
    font-size: 16pt;
    font-weight: 300;
    color: rgba(186, 230, 253, 0.92);
    margin: 0 0 8mm 0;
    letter-spacing: 0.01em;
  }

  .cover-lead {
    max-width: 136mm;
    font-size: 10.2pt;
    line-height: 1.65;
    font-weight: 300;
    color: rgba(255, 255, 255, 0.74);
    margin: 0;
  }

  .cover-pillars {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5mm;
    margin-top: 14mm;
    position: relative;
    z-index: 2;
  }

  .cover-pillar {
    background: rgba(255, 255, 255, 0.05);
    border-radius: 10px;
    padding: 4.5mm 5mm;
  }

  .cover-pillar-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.4pt;
    color: #7dd3fc;
    letter-spacing: 0.14em;
    margin-bottom: 2mm;
  }

  .cover-pillar-title {
    font-size: 9.5pt;
    font-weight: 600;
    color: #ffffff;
    margin: 0 0 1.5mm 0;
  }

  .cover-pillar-desc {
    font-size: 8pt;
    line-height: 1.46;
    color: rgba(255, 255, 255, 0.64);
    margin: 0;
  }

  .cover-footer {
    position: relative;
    z-index: 2;
    border-top: 1px solid rgba(255, 255, 255, 0.14);
    padding-top: 5mm;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    font-size: 8pt;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.56);
  }

  .cover-footer strong {
    color: rgba(255, 255, 255, 0.9);
    font-weight: 500;
  }

  .cover-footer code {
    background: rgba(255, 255, 255, 0.1);
    color: #bae6fd;
    padding: 1.5px 6px;
    border-radius: 4px;
    font-size: 7.7pt;
  }

  /* ── TYPOGRAPHY & STRUCTURE ─────────────────────────────────── */
  .chapter {
    page-break-before: always;
  }

  .page-break {
    page-break-before: always;
  }

  .chapter-eyebrow {
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.5pt;
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--accent);
    margin: 0 0 1.6mm 0;
  }

  h1 {
    font-family: 'Noto Sans Display', 'Noto Sans', sans-serif;
    font-size: 19.5pt;
    font-weight: 300;
    letter-spacing: -0.02em;
    color: var(--ink);
    margin: 0 0 3mm 0;
    line-height: 1.16;
    padding-bottom: 2.4mm;
    border-bottom: 1.5px solid var(--obsidian);
  }

  .chapter-intro {
    font-size: 9.6pt;
    color: var(--ink-soft);
    line-height: 1.54;
    margin: 0 0 4.5mm 0;
  }

  h2 {
    font-family: 'Noto Sans Display', 'Noto Sans', sans-serif;
    font-size: 12pt;
    font-weight: 600;
    color: var(--ink);
    margin: 5mm 0 2.2mm 0;
    line-height: 1.24;
    page-break-after: avoid;
    break-after: avoid;
  }

  h3 {
    font-size: 9.6pt;
    font-weight: 600;
    color: var(--obsidian-mid);
    margin: 3.8mm 0 1.5mm 0;
    page-break-after: avoid;
    break-after: avoid;
  }

  p {
    margin: 0 0 2.6mm 0;
    color: var(--ink-soft);
  }

  ul, ol {
    margin: 0 0 3mm 0;
    padding-left: 5mm;
    color: var(--ink-soft);
  }

  li {
    margin-bottom: 1.3mm;
  }

  li strong {
    color: var(--ink);
  }

  code {
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.9pt;
    background: #f1f5f9;
    color: #0f172a;
    padding: 0.8px 4px;
    border-radius: 3.5px;
  }

  .cmd {
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.9pt;
    background: #0b0e18;
    color: #e0f2fe;
    padding: 1.2px 5.5px;
    border-radius: 4px;
    white-space: nowrap;
  }

  .cmd-inline {
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.8pt;
    background: #0b0e18;
    color: #e0f2fe;
    padding: 1px 5px;
    border-radius: 4px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  /* ── COMPONENTS ─────────────────────────────────────────────── */
  .callout {
    border-radius: 7px;
    padding: 3mm 4mm;
    margin: 3.2mm 0 3.8mm 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .callout-tip {
    background: #f0f9ff;
    border-left: 3px solid var(--accent);
  }

  .callout-privacy {
    background: var(--emerald-soft);
    border-left: 3px solid var(--emerald);
  }

  .callout-note {
    background: var(--amber-soft);
    border-left: 3px solid var(--amber);
  }

  .callout-dark {
    background: var(--obsidian);
    color: #ffffff;
    border-left: 3px solid #38bdf8;
  }

  .callout-dark p, .callout-dark li {
    color: rgba(255, 255, 255, 0.82);
  }

  .callout-dark code {
    background: rgba(255, 255, 255, 0.12);
    color: #bae6fd;
  }

  .callout-title {
    font-size: 7.9pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    margin: 0 0 1.1mm 0;
  }

  .callout-tip .callout-title { color: var(--accent-dark); }
  .callout-privacy .callout-title { color: #047857; }
  .callout-note .callout-title { color: #92400e; }
  .callout-dark .callout-title { color: #7dd3fc; }

  .callout p:last-child {
    margin-bottom: 0;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3.8mm;
    margin: 2.8mm 0 3.6mm 0;
    break-inside: avoid;
  }

  .grid-3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3.4mm;
    margin: 2.8mm 0 3.6mm 0;
    break-inside: avoid;
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--hairline);
    border-radius: 7px;
    padding: 3mm 3.6mm;
    break-inside: avoid;
  }

  .card-title {
    font-size: 8.9pt;
    font-weight: 600;
    color: var(--ink);
    margin: 0 0 1.1mm 0;
  }

  .card p {
    font-size: 8.1pt;
    line-height: 1.44;
    margin: 0;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin: 2.4mm 0 3.8mm 0;
    font-size: 8.1pt;
    line-height: 1.38;
  }

  thead {
    display: table-header-group;
  }

  tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  th {
    text-align: left;
    font-size: 7.4pt;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #ffffff;
    background: var(--obsidian-mid);
    padding: 2mm 2.8mm;
  }

  th:first-child { border-top-left-radius: 5px; }
  th:last-child { border-top-right-radius: 5px; }

  td {
    padding: 1.85mm 2.8mm;
    border-bottom: 1px solid var(--hairline);
    color: var(--ink-soft);
    vertical-align: top;
  }

  tbody tr:nth-child(even) td {
    background: #f8fafc;
  }

  td strong {
    color: var(--ink);
  }

  .ultra-table td {
    padding: 1.15mm 2.2mm;
    font-size: 7.45pt;
    line-height: 1.3;
  }

  .ultra-table th {
    padding: 1.55mm 2.2mm;
    font-size: 7pt;
  }

  .ultra-table code {
    font-size: 7.1pt;
    padding: 0.4px 3px;
  }

  .compact-table td {
    padding: 1.55mm 2.5mm;
    font-size: 7.85pt;
  }

  .compact-table th {
    padding: 1.8mm 2.5mm;
    font-size: 7.2pt;
  }

  .diagram-box {
    background: var(--surface);
    border: 1px solid var(--hairline);
    border-radius: 9px;
    padding: 3.2mm 3.6mm;
    margin: 3mm 0 3.8mm 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .diagram-caption {
    font-size: 7.7pt;
    color: var(--ink-muted);
    text-align: center;
    margin-top: 1.8mm;
    font-style: italic;
  }

  /* ── TOC ────────────────────────────────────────────────────── */
  .toc-list {
    list-style: none;
    padding: 0;
    margin: 1.5mm 0 4.5mm 0;
  }

  .toc-item {
    display: flex;
    align-items: baseline;
    gap: 2.8mm;
    padding: 1.65mm 0;
    border-bottom: 1px solid #f1f5f9;
  }

  .toc-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 8pt;
    font-weight: 600;
    color: var(--accent);
    width: 9mm;
    flex-shrink: 0;
  }

  .toc-body {
    flex: 1;
  }

  .toc-title {
    font-size: 9.2pt;
    font-weight: 600;
    color: var(--ink);
    line-height: 1.25;
  }

  .toc-desc {
    font-size: 7.7pt;
    color: var(--ink-muted);
    margin-top: 0.3mm;
    line-height: 1.32;
  }

  .toc-page {
    font-family: 'JetBrains Mono', monospace;
    font-size: 8pt;
    font-weight: 600;
    color: var(--ink-muted);
    flex-shrink: 0;
    padding-left: 3mm;
  }

  .steps-list {
    counter-reset: step;
    list-style: none;
    padding: 0;
    margin: 2.4mm 0 3.5mm 0;
  }

  .steps-list li {
    counter-increment: step;
    display: flex;
    gap: 3mm;
    align-items: flex-start;
    margin-bottom: 2mm;
    break-inside: avoid;
  }

  .steps-list li::before {
    content: counter(step);
    width: 5.1mm;
    height: 5.1mm;
    border-radius: 999px;
    background: var(--obsidian);
    color: #ffffff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 7.4pt;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 0.35mm;
  }

  .swatch-row {
    display: flex;
    gap: 2mm;
    flex-wrap: wrap;
    margin: 2mm 0 3mm 0;
  }

  .swatch {
    display: inline-flex;
    align-items: center;
    gap: 1.8mm;
    background: var(--surface);
    border: 1px solid var(--hairline);
    border-radius: 6px;
    padding: 1.1mm 2.3mm;
    font-size: 7.4pt;
  }

  .swatch-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    border: 1px solid rgba(15, 23, 42, 0.22);
    display: inline-block;
  }

  .two-col-prompts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2.4mm;
    margin: 2.4mm 0 3.8mm 0;
    break-inside: avoid;
  }

  .prompt-card {
    background: #0b0e18;
    color: #ffffff;
    border-radius: 7px;
    padding: 2.6mm 3.4mm;
  }

  .prompt-card-tag {
    font-family: 'JetBrains Mono', monospace;
    font-size: 6.7pt;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: #7dd3fc;
    margin-bottom: 0.9mm;
  }

  .prompt-card-text {
    font-size: 8.3pt;
    font-weight: 400;
    color: #ffffff;
    line-height: 1.32;
  }

  .keep-block {
    break-inside: avoid;
    page-break-inside: avoid;
  }
</style>
</head>
<body>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 1: COVER PAGE
     ═══════════════════════════════════════════════════════════════ -->
<section class="cover-page">
  <svg class="cover-grid-bg" viewBox="0 0 800 1040" xmlns="http://www.w3.org/2000/svg">
    <circle cx="620" cy="240" r="320" fill="none" stroke="#ffffff" stroke-width="0.8" stroke-opacity="0.35" />
    <circle cx="620" cy="240" r="220" fill="none" stroke="#7dd3fc" stroke-width="0.8" stroke-opacity="0.45" />
    <circle cx="620" cy="240" r="120" fill="none" stroke="#ffffff" stroke-width="0.8" stroke-opacity="0.35" />
    <line x1="0" y1="740" x2="800" y2="740" stroke="#ffffff" stroke-width="0.6" stroke-opacity="0.22" />
  </svg>

  <div class="cover-top">
    <span class="cover-eyebrow">Official Product Documentation</span>
    <span class="cover-edition">Edition 1.0 · January 2027</span>
  </div>

  <div class="cover-hero">
    <svg class="cover-emblem" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="512" rx="112" fill="rgba(255,255,255,0.06)" />
      <circle cx="256" cy="256" r="136" fill="none" stroke="#ffffff" stroke-opacity="0.92" stroke-width="14" />
      <circle cx="256" cy="256" r="46" fill="#ffffff" fill-opacity="0.16" />
      <circle cx="256" cy="256" r="14" fill="#ffffff" fill-opacity="0.95" />
    </svg>

    <h1 class="cover-title">Armonía OS</h1>
    <div class="cover-subtitle">Comprehensive User Manual &amp; Operating Guide</div>
    <p class="cover-lead">
      A complete guide to the minimalist, borderless, verb-driven Progressive Web OS powered 100% by the eight-model Gemini API Free Tier. Learn how to navigate by intent, automate compound macros, collaborate with the See-and-Speak Live Visual Co-Pilot, orchestrate Workspace and Cloud Kernel Daemons, and safeguard sensitive data on-device.
    </p>

    <div class="cover-pillars">
      <div class="cover-pillar">
        <div class="cover-pillar-num">01 · INTERACTION</div>
        <div class="cover-pillar-title">Intent Over Icons</div>
        <p class="cover-pillar-desc">Zero app grids, zero nested menus, and seven customizable verb categories built around natural voice and text.</p>
      </div>
      <div class="cover-pillar">
        <div class="cover-pillar-num">02 · INTELLIGENCE</div>
        <div class="cover-pillar-title">8-Model Free-Tier Stack</div>
        <p class="cover-pillar-desc">Zero-token Decision 2 pre-routing, Python code execution, Live 1-FPS Visual Co-Pilot, embeddings, and async daemons.</p>
      </div>
      <div class="cover-pillar">
        <div class="cover-pillar-num">03 · TRUST</div>
        <div class="cover-pillar-title">Private &amp; Resilient</div>
        <p class="cover-pillar-desc">On-device RAM-only PII tokenization, strict server API key isolation, WCAG 2.1 theming, and &lt;15 ms offline fallback.</p>
      </div>
    </div>
  </div>

  <div class="cover-footer">
    <div>
      <strong>Armonía OS</strong> · Progressive Web Operating System<br />
      Author: Ernesto Pablo Lana Ulloa · MIT License
    </div>
    <div style="text-align:right;">
      <strong>Standards</strong>: WCAG 2.1 AA/AAA · PWA Share Target<br />
      SDK: <code>@google/genai ^3.8.0</code> (Server-Isolated)
    </div>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 2: FRONT MATTER & TABLE OF CONTENTS
     ═══════════════════════════════════════════════════════════════ -->
<section>
  <div class="chapter-eyebrow">Front Matter</div>
  <h1>Table of Contents &amp; Guide Conventions</h1>
  <p class="chapter-intro">
    This manual covers every feature of Armonía OS—from your first 60 seconds on the idle canvas to compound macros, visual co-piloting, Google Workspace orchestration, asynchronous research daemons, and kernel telemetry diagnostics.
  </p>

  <ul class="toc-list">
    <li class="toc-item">
      <span class="toc-num">CH 01</span>
      <div class="toc-body">
        <div class="toc-title">Welcome to Armonía OS &amp; Quick Start</div>
        <div class="toc-desc">Design philosophy, idle canvas anatomy, zero-login boot, PWA installation, Web Share Target &amp; gesture reference.</div>
      </div>
      <span class="toc-page">p. 3</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 02</span>
      <div class="toc-body">
        <div class="toc-title">Voice, Text &amp; Verb-Driven Navigation</div>
        <div class="toc-desc">Tap-to-listen capture, 0.5 s preview pause, tap-to-correct keyboard, 6 flagship 1-tap prompts &amp; 7 verb categories.</div>
      </div>
      <span class="toc-page">p. 5</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 03</span>
      <div class="toc-body">
        <div class="toc-title">Ephemeral Settings, Adaptive Luminance &amp; Compound Macros</div>
        <div class="toc-desc">WCAG 2.1 light/dark canvas inversion, complete 30-setting catalog, Smart Match search, Harmonize macros &amp; whispers.</div>
      </div>
      <span class="toc-page">p. 7</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 04</span>
      <div class="toc-body">
        <div class="toc-title">Invisible Quantitative Utilities &amp; Visual Receipt Math</div>
        <div class="toc-desc">Server-side Python code execution, bill splits, currency/unit conversions, inline SVG charts &amp; receipt scanning.</div>
      </div>
      <span class="toc-page">p. 9</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 05</span>
      <div class="toc-body">
        <div class="toc-title">See-and-Speak Live Visual Co-Pilot, Camera &amp; Live Interpreter</div>
        <div class="toc-desc">1-FPS Camera Lens &amp; Screen Co-Worker, 16 kHz duplex voice with barge-in, Snap &amp; Coach &amp; bilingual interpretation.</div>
      </div>
      <span class="toc-page">p. 10</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 06</span>
      <div class="toc-body">
        <div class="toc-title">Dual-Mode Workspace Fabric &amp; Cloud Kernel Daemons</div>
        <div class="toc-desc">Zero-Login Digital Twin, opt-in Google OAuth 2.0, multi-step Agenda/Inbox/Tasks &amp; non-blocking research daemons.</div>
      </div>
      <span class="toc-page">p. 11</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 07</span>
      <div class="toc-body">
        <div class="toc-title">Personal Memory Vault, Grounded Knowledge, Maps &amp; Media</div>
        <div class="toc-desc">Semantic memory recall via Gemini Embedding 2, Search/Maps/URL grounding, YouTube, CC-BY cinema &amp; connectors.</div>
      </div>
      <span class="toc-page">p. 12</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 08</span>
      <div class="toc-body">
        <div class="toc-title">Privacy Shield, Security, Accessibility &amp; Offline Kernel</div>
        <div class="toc-desc">On-device RAM PII tokenization, strict server key isolation, Eyes-Free accessibility &amp; &lt;15 ms offline fallback.</div>
      </div>
      <span class="toc-page">p. 13</span>
    </li>
    <li class="toc-item">
      <span class="toc-num">CH 09</span>
      <div class="toc-body">
        <div class="toc-title">Kernel Telemetry, Architecture Reference &amp; Troubleshooting</div>
        <div class="toc-desc">Voice-summoned telemetry inspector, 8-model Free-Tier architecture diagram, HTTP API reference, troubleshooting &amp; credits.</div>
      </div>
      <span class="toc-page">p. 14</span>
    </li>
  </ul>

  <h2>Reading Conventions</h2>
  <div class="grid-3">
    <div class="card">
      <div class="card-title">Voice &amp; Text Intents</div>
      <p>Spoken or typed prompts appear in dark chips such as <span class="cmd">Volume to 50%</span>. Speak them naturally or type them in Edit Intent.</p>
    </div>
    <div class="card">
      <div class="card-title">System Identifiers</div>
      <p>Settings keys, API routes, and model IDs appear in light code style such as <code>/api/os/compute</code> or <code>night_shift</code>.</p>
    </div>
    <div class="card">
      <div class="card-title">Guidance Callouts</div>
      <p>Blue boxes show <strong>Best Practices</strong>, green boxes show <strong>Privacy Guarantees</strong>, and amber boxes show <strong>Quota / Hardware Notes</strong>.</p>
    </div>
  </div>

  <div class="callout callout-tip">
    <div class="callout-title">Zero Login Wall Promise</div>
    <p>Armonía OS boots directly into a complete operating environment in any modern browser—including Incognito or Private windows. No account registration, payment card, or mandatory OAuth login is ever required to explore every feature, including Google Workspace orchestration via the pre-seeded Personal Digital Twin.</p>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGES 3–4: CHAPTER 01 — WELCOME & QUICK START
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 01</div>
  <h1>Welcome to Armonía OS &amp; Quick Start</h1>
  <p class="chapter-intro">
    Conventional mobile and desktop operating systems turn people into manual routers—forcing you to remember which app stores a boarding pass, which messenger a contact prefers, and which nested sub-menu controls screen warmth. Armonía OS replaces grids of icons with a calm, borderless canvas organized around human intent.
  </p>

  <h2>Core Design Philosophy</h2>
  <ul>
    <li><strong>Minimalist Borderless Canvas</strong>: Every control, overlay, and list separates information through whitespace, typography, and subtle tonal contrast—using zero hard borders, card outlines, or visual clutter.</li>
    <li><strong>Hardware Microphone Off Until Tapped</strong>: On the idle home screen, Armonía OS never opens your microphone automatically and never binds scroll-wheel or passive gestures to audio capture. Voice capture starts strictly when you tap the central harmonic orb.</li>
    <li><strong>Verb-Oriented Taxonomy</strong>: Instead of brand icons, actions group naturally under seven customizable verbs: <strong>Connect</strong>, <strong>Move</strong>, <strong>Do</strong>, <strong>Watch</strong>, <strong>Create</strong>, <strong>Learn</strong>, and <strong>Plan</strong>.</li>
    <li><strong>Invisible Background Execution</strong>: Settings apply via brief ephemeral HUDs, messaging routes automatically to each contact's preferred connector, and research daemons run asynchronously in the cloud while you remain on your home canvas.</li>
  </ul>

  <div class="diagram-box">
    <svg viewBox="0 0 680 240" width="100%" xmlns="http://www.w3.org/2000/svg">
      <!-- Left phone: Idle Home Screen -->
      <rect x="18" y="8" width="195" height="224" rx="22" fill="#0b0e18" />
      <text x="115" y="31" text-anchor="middle" fill="rgba(255,255,255,0.45)" font-size="7.5" font-family="JetBrains Mono">IDLE HOME CANVAS</text>
      <text x="115" y="84" text-anchor="middle" fill="#ffffff" font-size="33" font-weight="200" font-family="Noto Sans Display">11:52</text>
      <text x="115" y="102" text-anchor="middle" fill="rgba(255,255,255,0.52)" font-size="8.4" font-family="Noto Sans">Friday, January 1</text>
      <rect x="34" y="118" width="163" height="22" rx="11" fill="rgba(255,255,255,0.06)" />
      <text x="115" y="132" text-anchor="middle" fill="rgba(186,230,253,0.86)" font-size="6.9" font-family="Noto Sans">Evening calm · Enable Night Shift?</text>
      <!-- Simple translucent icon-free orb -->
      <circle cx="115" cy="190" r="24" fill="rgba(255,255,255,0.08)" />
      <circle cx="115" cy="190" r="14" fill="rgba(255,255,255,0.12)" />

      <!-- Callout annotations -->
      <line x1="213" y1="76" x2="248" y2="58" stroke="#0284c7" stroke-width="1" />
      <text x="254" y="56" fill="#0f172a" font-size="8" font-weight="600" font-family="Noto Sans">Adaptive Clock &amp; Date</text>
      <text x="254" y="67" fill="#64748b" font-size="7" font-family="Noto Sans">12h/24h, optional seconds &amp; battery</text>

      <line x1="213" y1="129" x2="248" y2="119" stroke="#0284c7" stroke-width="1" />
      <text x="254" y="117" fill="#0f172a" font-size="8" font-weight="600" font-family="Noto Sans">Situational Whisper</text>
      <text x="254" y="128" fill="#64748b" font-size="7" font-family="Noto Sans">Shown only when Decision 2 ≥ 0.82 &amp; DND off</text>

      <line x1="213" y1="190" x2="248" y2="182" stroke="#0284c7" stroke-width="1" />
      <text x="254" y="180" fill="#0f172a" font-size="8" font-weight="600" font-family="Noto Sans">Harmonic Trigger Orb</text>
      <text x="254" y="191" fill="#64748b" font-size="7" font-family="Noto Sans">Simple translucent circle · Tap to listen or type</text>

      <!-- Right phone: Listening / Edit Intent -->
      <rect x="466" y="8" width="195" height="224" rx="22" fill="#0b0e18" />
      <text x="563" y="31" text-anchor="middle" fill="rgba(255,255,255,0.45)" font-size="7.5" font-family="JetBrains Mono">LISTENING &amp; INTENT SURFACE</text>
      <text x="484" y="60" fill="rgba(255,255,255,0.92)" font-size="11.2" font-weight="300" font-family="Noto Sans">Split a $148.60 dinner</text>
      <text x="484" y="75" fill="rgba(255,255,255,0.92)" font-size="11.2" font-weight="300" font-family="Noto Sans">with 15% tip 4 ways</text>
      <rect x="484" y="86" width="158" height="2" rx="1" fill="rgba(125,211,252,0.75)" />
      <text x="484" y="100" fill="rgba(255,255,255,0.44)" font-size="6.8" font-family="Noto Sans">Tap text to edit · 0.5 s preview before running</text>
      <text x="484" y="123" fill="rgba(186,230,253,0.74)" font-size="6.7" font-family="JetBrains Mono">1-TAP SHOWCASE INTENTS</text>
      <text x="484" y="137" fill="rgba(255,255,255,0.64)" font-size="7" font-family="Noto Sans">• Show my workspace agenda</text>
      <text x="484" y="149" fill="rgba(255,255,255,0.64)" font-size="7" font-family="Noto Sans">• What gate is my flight?</text>
      <text x="484" y="161" fill="rgba(255,255,255,0.64)" font-size="7" font-family="Noto Sans">• Start visual co-pilot</text>
      <text x="563" y="209" text-anchor="middle" fill="rgba(255,255,255,0.52)" font-size="6.8" letter-spacing="0.4" font-family="Noto Sans">Connect · Move · Do · Watch · Create · Learn · Plan</text>
    </svg>
    <div class="diagram-caption">Figure 1.1 — Idle Home Canvas (left) and Active Listening / Edit Intent Surface (right).</div>
  </div>

  <h2>Getting Started in 60 Seconds</h2>
  <ol class="steps-list">
    <li><div><strong>Open Armonía OS</strong> in Chrome, Edge, Safari, or Arc on mobile or desktop. You immediately see the idle canvas with local time, date, and the simple translucent harmonic orb.</div></li>
    <li><div><strong>Tap the Harmonic Orb</strong> once to open the Listening surface. Speak naturally—or tap the transcript area to switch to cursor/keyboard typing mode.</div></li>
    <li><div><strong>Try an Ephemeral Control</strong>: Say or type <span class="cmd">Volume to 50%</span> or <span class="cmd">Apply a light theme</span>. Armonía adjusts the OS immediately without opening any settings menu.</div></li>
    <li><div><strong>Explore Verb Categories</strong>: Tap any verb along the bottom navigation strip (such as <strong>Do</strong>, <strong>Create</strong>, or <strong>Learn</strong>) to browse curated prompts and connected background services.</div></li>
  </ol>

  <div class="page-break"></div>

  <h2>Installing as a Progressive Web App (PWA) &amp; Web Share Target</h2>
  <p>
    Armonía OS ships with a standards-compliant Web App Manifest (<code>public/manifest.json</code>) and Service Worker (<code>public/sw.js</code>) so it installs as a standalone borderless OS shell on phones and laptops, complete with offline asset caching and OS-level Share Target intake.
  </p>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Desktop &amp; Android Installation</div>
      <p>Say <span class="cmd">Install Armonía</span> or click your browser's address-bar install icon. On Android, Armonía registers as a <strong>Share Target</strong>: sharing any webpage URL or text note from another app routes it directly into Armonía for instant URL summarization or Memory Vault saving.</p>
    </div>
    <div class="card">
      <div class="card-title">iOS / iPadOS Installation</div>
      <p>Open Armonía OS in Safari, tap the <strong>Share</strong> button, and select <strong>Add to Home Screen</strong>. Launch from your home screen for a full-bleed standalone experience with native safe-area inset padding and haptic feedback.</p>
    </div>
  </div>

  <h2>Quick-Reference Gestures &amp; Navigation Controls</h2>
  <p>
    Because Armonía OS eliminates traditional toolbars and hamburger menus, every surface follows a consistent, calm set of gestures across touchscreens and desktop pointers:
  </p>
  <table>
    <thead>
      <tr>
        <th style="width:28%;">Action / Control</th>
        <th style="width:26%;">Where Available</th>
        <th style="width:46%;">Behavior</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Tap Harmonic Orb</strong></td>
        <td>Idle Home Canvas</td>
        <td>Opens the Listening overlay and activates microphone capture (tap again or tap Close to return to idle).</td>
      </tr>
      <tr>
        <td><strong>Tap Live Transcript</strong></td>
        <td>Listening Overlay</td>
        <td>Immediately pauses microphone capture and switches into the borderless <strong>Edit Intent</strong> text field and on-screen keyboard.</td>
      </tr>
      <tr>
        <td><strong>Press Enter / Tap Up Arrow</strong></td>
        <td>Edit Intent &amp; Co-Pilot</td>
        <td>Submits the typed intent immediately without waiting for voice pause timers.</td>
      </tr>
      <tr>
        <td><strong>Tap Any Verb Label</strong></td>
        <td>Listening Footer</td>
        <td>Opens the borderless verb category sheet showing sample prompts, active connectors, and quick execution triggers.</td>
      </tr>
      <tr>
        <td><strong>Tap Active Notification</strong></td>
        <td>Home Canvas</td>
        <td>Opens the live status or completed briefing of a running Cloud Daemon, active ride, or background service task.</td>
      </tr>
      <tr>
        <td><strong>Tap Close (×) or Esc</strong></td>
        <td>Any Overlay</td>
        <td>Cleanly tears down active streams (camera, screen share, WebSockets) and returns to the calm idle clock.</td>
      </tr>
    </tbody>
  </table>

  <div class="callout callout-privacy">
    <div class="callout-title">Strict Hardware Idle Guarantee</div>
    <p>Closing the Listening overlay, Camera, Live Interpreter, or Live Visual Co-Pilot immediately stops all media tracks (<code>MediaStreamTrack.stop()</code>) and closes any active WebSocket connections. Your microphone and camera indicator lights stay completely off whenever you are on the idle home screen.</p>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGES 5–6: CHAPTER 02 — VOICE, TEXT & VERB NAVIGATION
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 02</div>
  <h1>Voice, Text &amp; Verb-Driven Navigation</h1>
  <p class="chapter-intro">
    Armonía OS treats voice and text as equal, interchangeable citizens. Whether you speak hands-free, tap to fix a word mid-sentence, or trigger one of the six curated showcase intents, the path from thought to execution stays transparent and controllable.
  </p>

  <h2>The Tap-to-Listen &amp; 0.5-Second Preview Lifecycle</h2>
  <ol class="steps-list">
    <li><div><strong>Tap to Begin Capture</strong>: Tapping the harmonic orb activates browser speech recognition (with automatic MediaRecorder fallback routed to <code>gemini-transcribe-1</code> on browsers without Web Speech API).</div></li>
    <li><div><strong>Configurable Silence Countdown</strong>: When you pause speaking, Armonía displays a subtle progress bar for your configured <strong>Voice Pause Delay</strong> (default <code>2.5 seconds</code>, adjustable from <code>1.5 s</code> to <code>4.0 s</code> via <span class="cmd">Set voice pause to 3 seconds</span>).</div></li>
    <li><div><strong>0.5-Second Full-Transcript Preview Gap</strong>: Once speech capture finishes, Armonía holds the complete finalized transcript on screen for a deliberate <code>0.5 s</code> beat before dispatching the action—ensuring you always see the full text before anything runs.</div></li>
    <li><div><strong>Tap-to-Correct Borderless Keyboard</strong>: Tapping the transcript at any moment pauses microphone capture and reveals the borderless <strong>Edit Intent</strong> input alongside an optional on-screen keyboard (toggle digits via <span class="cmd">Show keyboard numbers row</span>).</div></li>
  </ol>

  <h2>Six Flagship 1-Tap Showcase Prompts</h2>
  <p>
    Inside the <strong>Edit Intent</strong> view of the listening overlay, six curated 1-tap showcase prompts exercise the complete eight-model Free-Tier Gemini pipeline immediately on a single tap—while leaving the idle home screen completely serene:
  </p>

  <div class="two-col-prompts">
    <div class="prompt-card">
      <div class="prompt-card-tag">Python Code Execution</div>
      <div class="prompt-card-text">Split a $148.60 dinner with 15% tip 4 ways</div>
    </div>
    <div class="prompt-card">
      <div class="prompt-card-tag">Workspace Digital Twin</div>
      <div class="prompt-card-text">Show my workspace agenda</div>
    </div>
    <div class="prompt-card">
      <div class="prompt-card-tag">Gemini Embedding 2 Memory</div>
      <div class="prompt-card-text">What gate is my flight?</div>
    </div>
    <div class="prompt-card">
      <div class="prompt-card-tag">1-FPS Live Visual Co-Pilot</div>
      <div class="prompt-card-text">Start visual co-pilot</div>
    </div>
    <div class="prompt-card">
      <div class="prompt-card-tag">Async Cloud Kernel Daemon</div>
      <div class="prompt-card-text">Run a background research daemon on solid-state batteries in 2027</div>
    </div>
    <div class="prompt-card">
      <div class="prompt-card-tag">8-Model Live Inspector</div>
      <div class="prompt-card-text">Show kernel telemetry</div>
    </div>
  </div>

  <div class="callout callout-tip">
    <div class="callout-title">Voice Language Switching</div>
    <p>Armonía supports six speech recognition locales out of the box—English (<code>en-US</code>), Español (<code>es-ES</code>), Français (<code>fr-FR</code>), Deutsch (<code>de-DE</code>), Português (<code>pt-BR</code>), and Italiano (<code>it-IT</code>). Switch instantly by saying <span class="cmd">Switch voice language to Spanish</span>.</p>
  </div>

  <div class="page-break"></div>

  <h2>The Seven Customizable Verb Categories</h2>
  <p>
    Every everyday intent belongs to a human action rather than a software brand. Tap any verb along the bottom of the Listening surface to browse ready-made prompts and inspect connected services—or expand your OS vocabulary anytime with <span class="cmd">Add category Meditate</span>.
  </p>

  <table>
    <thead>
      <tr>
        <th style="width:13%;">Verb</th>
        <th style="width:28%;">Primary Capabilities</th>
        <th style="width:59%;">Representative Prompts</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Connect</strong></td>
        <td>Smart contact messaging &amp; bilingual Live Interpreter</td>
        <td><code>"Tell my girlfriend I'm coming in 30 minutes"</code> · <code>"Send a quick check-in to Carlos"</code> · <code>"Start live interpreter"</code></td>
      </tr>
      <tr>
        <td><strong>Move</strong></td>
        <td>Google Maps navigation, local discovery &amp; ride dispatch</td>
        <td><code>"Drive home"</code> · <code>"Find coffee shops nearby"</code> · <code>"Show my ride"</code> · <code>"Show my map"</code></td>
      </tr>
      <tr>
        <td><strong>Do</strong></td>
        <td>Workspace orchestration, Python compute, settings &amp; active tasks</td>
        <td><code>"Open workspace"</code> · <code>"Split a $148.60 dinner with 15% tip 4 ways"</code> · <code>"Show me running actions"</code> · <code>"Show settings catalog"</code></td>
      </tr>
      <tr>
        <td><strong>Watch</strong></td>
        <td>YouTube search/playback &amp; CC-BY open cinema streams</td>
        <td><code>"Play lofi hip hop on YouTube"</code> · <code>"I want to watch Blue Forest Tales"</code> · <code>"Watch Cosmos Odyssey"</code></td>
      </tr>
      <tr>
        <td><strong>Create</strong></td>
        <td>Live Visual Co-Pilot, Screen Co-Worker, Camera &amp; voice memos</td>
        <td><code>"Start visual co-pilot"</code> · <code>"Share my screen with Armonía"</code> · <code>"Open camera"</code> · <code>"Take a selfie"</code></td>
      </tr>
      <tr>
        <td><strong>Learn</strong></td>
        <td>Background daemons, web/URL grounding, document scan &amp; telemetry</td>
        <td><code>"Run a background research daemon on solid-state batteries in 2027"</code> · <code>"Summarize https://ai.google.dev"</code> · <code>"Show kernel telemetry"</code></td>
      </tr>
      <tr>
        <td><strong>Plan</strong></td>
        <td>Compound macros, Memory Vault, custom verbs &amp; canvas themes</td>
        <td><code>"Heading home: dim screen, Night Shift on, and text Sofia my ETA"</code> · <code>"What gate is my flight?"</code> · <code>"Background color to obsidian"</code></td>
      </tr>
    </tbody>
  </table>

  <h2>Multi-Turn Follow-Ups &amp; Ambiguity Disambiguation</h2>
  <p>
    Armonía OS chains stateful conversation turns using the Gemini Interactions API <code>previous_interaction_id</code>. When a request is intentionally open-ended—for example <span class="cmd">I want to go home</span>—Armonía avoids risky guesswork and presents calm, borderless options such as <em>Drive via Google Maps</em> or <em>Order VeloRide</em>. Tapping an option or speaking a follow-up (<span class="cmd">Take a ride</span>) continues the exact same reasoning chain seamlessly.
  </p>

  <div class="grid-2">
    <div class="card">
      <div class="card-title">Zero-Token Fast Path (Decision 2)</div>
      <p>Clear single-intent commands (settings, camera launch, telemetry, memory lookup) are routed by <code>gemini-decision-2</code> with zero output tokens—cutting latency and conserving Free-Tier token budget.</p>
    </div>
    <div class="card">
      <div class="card-title">Automatic Escalation</div>
      <p>Multi-step instructions, Workspace mutations, nuanced phrasing, and follow-up clarifications escalate automatically to <code>gemini-3.5-flash-lite</code> or <code>gemini-helium</code> with strict JSON schema validation.</p>
    </div>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGES 7–8: CHAPTER 03 — EPHEMERAL SETTINGS, LUMINANCE & MACROS
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 03</div>
  <h1>Ephemeral Settings, Adaptive Luminance &amp; Macros</h1>
  <p class="chapter-intro">
    Instead of burying 30 toggles across five layers of nested menus, Armonía OS surfaces each control only at the instant you ask for it—via a borderless Ephemeral Setting HUD—or lets you search all 30 settings semantically by describing what feels wrong.
  </p>

  <h2>Adaptive WCAG 2.1 Canvas Luminance Theming</h2>
  <p>
    Reshape your OS atmosphere anytime with color names, themes, or atmospheric gradients: <span class="cmd">Apply a light theme</span>, <span class="cmd">Background to deep ocean</span>, <span class="cmd">Ambient aurora canvas</span>, or <span class="cmd">Background to obsidian</span>. Whenever the canvas color changes, <code>src/utils/themeLuminance.ts</code> computes its exact WCAG 2.1 sRGB relative luminance:
  </p>
  <div class="callout callout-tip">
    <div class="callout-title">Automatic Light/Dark Contrast Inversion (Threshold = 0.42)</div>
    <p>When canvas luminance exceeds <code>0.42</code> (Daylight Paper <code>#f4f3ef</code>, Snow, Cream, or Pastel themes), Armonía sets <code>data-theme="light"</code>, flipping typography, sliders, SVG charts, translucent fills, and the home orb to crisp dark slate ink—while locking Camera, Live Visual Co-Pilot, and Video overlays to <code>data-force-dark="true"</code> so live media stays legible.</p>
  </div>

  <div class="swatch-row">
    <div class="swatch"><span class="swatch-dot" style="background:#0b0e18;"></span>Obsidian <code>#0b0e18</code> (Dark)</div>
    <div class="swatch"><span class="swatch-dot" style="background:#0f223d;"></span>Deep Ocean <code>#0f223d</code> (Dark)</div>
    <div class="swatch"><span class="swatch-dot" style="background:#1c1917;"></span>Warm Charcoal <code>#1c1917</code> (Dark)</div>
    <div class="swatch"><span class="swatch-dot" style="background:#f4f3ef;"></span>Daylight Paper <code>#f4f3ef</code> (Light)</div>
    <div class="swatch"><span class="swatch-dot" style="background:#ffffff;"></span>Pure Snow <code>#ffffff</code> (Light)</div>
  </div>

  <h2>Compound "Harmonize" Macros &amp; Situational Whispers</h2>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Compound Multi-Action Macros</div>
      <p>Combine device settings and background services in one natural sentence, such as <span class="cmd-inline">Heading home: dim screen, Night Shift on, and text Sofia my ETA</span>. Armonía builds a structured <code>macro_execution</code> chain and executes each step sequentially with live progress feedback.</p>
    </div>
    <div class="card">
      <div class="card-title">Whisper-Quiet Situational Routines</div>
      <p>When Do Not Disturb is off, <code>gemini-decision-2</code> evaluates time of day, battery level, and active tasks (render threshold <code>&ge; 0.82</code>). Only high-confidence suggestions appear as a dismissible 1-line whisper on the idle home canvas—such as Night Shift late at night or Battery Saver at low charge.</p>
    </div>
  </div>

  <h2>Semantic Settings Search ("Smart Match")</h2>
  <p>
    Say <span class="cmd">Show settings catalog</span> to view all 30 controls across seven categories. Typing plain-English frustrations into the <strong>Smart Match</strong> bar—such as <em>"too bright at night"</em> or <em>"my eyes are tired"</em>—queries <code>gemini-embedding-2</code> (<code>POST /api/os/semantic-search</code>) to surface matching toggles immediately, backed by a 10-minute server LRU cache for instant repeat queries.
  </p>

  <div class="page-break"></div>

  <h2>Complete 30-Setting Reference Catalog</h2>
  <table class="ultra-table">
    <thead>
      <tr>
        <th style="width:17%;">Category</th>
        <th style="width:23%;">Setting Label</th>
        <th style="width:14%;">Control</th>
        <th style="width:46%;">Example Voice / Text Commands</th>
      </tr>
    </thead>
    <tbody>
      <tr><td rowspan="5"><strong>Sound &amp; Focus</strong></td><td>Master Volume</td><td>Slider (0–100%)</td><td><code>"Volume to 50%"</code> · <code>"Turn volume up"</code> · <code>"Mute volume"</code></td></tr>
      <tr><td>Do Not Disturb</td><td>Toggle</td><td><code>"Turn on Do Not Disturb"</code> · <code>"Disable Do Not Disturb"</code></td></tr>
      <tr><td>Spoken Clarifications</td><td>Toggle</td><td><code>"Enable spoken replies"</code> · <code>"Turn off voice replies"</code></td></tr>
      <tr><td>Tactile Haptics</td><td>Toggle</td><td><code>"Turn off haptics"</code> · <code>"Enable vibration feedback"</code></td></tr>
      <tr><td>Eyes-Free Mode</td><td>Toggle</td><td><code>"Enable Eyes-Free Mode"</code> · <code>"Accessibility narrator on"</code></td></tr>

      <tr><td rowspan="7"><strong>Display &amp; Canvas</strong></td><td>Screen Brightness</td><td>Slider (20–100%)</td><td><code>"Brightness to 75%"</code> · <code>"Dim the screen"</code> · <code>"Max brightness"</code></td></tr>
      <tr><td>Ambient Canvas</td><td>Color / Mood</td><td><code>"Apply a light theme"</code> · <code>"Ambient aurora canvas"</code> · <code>"Obsidian"</code></td></tr>
      <tr><td>Night Shift</td><td>Toggle</td><td><code>"Turn on Night Shift"</code> · <code>"Disable blue light filter"</code></td></tr>
      <tr><td>Text Size</td><td>Choice (3)</td><td><code>"Make text larger"</code> · <code>"Compact text"</code> · <code>"Default text size"</code></td></tr>
      <tr><td>High Contrast</td><td>Toggle</td><td><code>"Enable high contrast"</code> · <code>"Turn off high contrast"</code></td></tr>
      <tr><td>Grayscale Mode</td><td>Toggle</td><td><code>"Turn on grayscale"</code> · <code>"Exit monochrome mode"</code></td></tr>
      <tr><td>Reduce Motion</td><td>Toggle</td><td><code>"Reduce motion"</code> · <code>"Turn animations back on"</code></td></tr>

      <tr><td rowspan="4"><strong>Battery &amp; Power</strong></td><td>Check Battery Status</td><td>Action</td><td><code>"Check battery"</code> · <code>"What is my battery level?"</code></td></tr>
      <tr><td>Battery on Home Screen</td><td>Toggle</td><td><code>"Show battery on home screen"</code> · <code>"Hide battery percentage"</code></td></tr>
      <tr><td>Battery Saver</td><td>Toggle</td><td><code>"Turn on battery saver"</code> · <code>"Disable low power mode"</code></td></tr>
      <tr><td>Keep Screen Awake</td><td>Toggle</td><td><code>"Keep screen awake"</code> · <code>"Allow screen to sleep"</code></td></tr>

      <tr><td rowspan="4"><strong>Home &amp; Clock</strong></td><td>Clock Format</td><td>Choice (12h/24h)</td><td><code>"Switch to 12-hour clock"</code> · <code>"Use 24-hour time"</code></td></tr>
      <tr><td>Clock Seconds</td><td>Toggle</td><td><code>"Show seconds on clock"</code> · <code>"Hide clock seconds"</code></td></tr>
      <tr><td>Home Screen Date</td><td>Toggle</td><td><code>"Hide date on home screen"</code> · <code>"Show the date"</code></td></tr>
      <tr><td>Home Status Strip</td><td>Toggle</td><td><code>"Show status bar"</code> · <code>"Hide status indicators"</code></td></tr>

      <tr><td rowspan="5"><strong>Connectivity</strong></td><td>Wi-Fi</td><td>Toggle</td><td><code>"Turn off Wi-Fi"</code> · <code>"Enable Wi-Fi"</code></td></tr>
      <tr><td>Bluetooth</td><td>Toggle</td><td><code>"Turn on Bluetooth"</code> · <code>"Disable Bluetooth"</code></td></tr>
      <tr><td>Airplane Mode</td><td>Toggle</td><td><code>"Turn on airplane mode"</code> · <code>"Disable flight mode"</code></td></tr>
      <tr><td>Mobile Data</td><td>Toggle</td><td><code>"Turn off mobile data"</code> · <code>"Enable cellular data"</code></td></tr>
      <tr><td>Location Services</td><td>Toggle</td><td><code>"Turn off location"</code> · <code>"Enable GPS"</code></td></tr>

      <tr><td rowspan="3"><strong>Voice &amp; Input</strong></td><td>Voice Pause Delay</td><td>Slider (1.5–4 s)</td><td><code>"Set voice pause to 3 seconds"</code> · <code>"Voice pause 2 seconds"</code></td></tr>
      <tr><td>Voice Language</td><td>Choice (6 langs)</td><td><code>"Switch voice language to Spanish"</code> (en, es, fr, de, pt, it)</td></tr>
      <tr><td>Keyboard Numbers Row</td><td>Toggle</td><td><code>"Show keyboard numbers row"</code> · <code>"Hide number row"</code></td></tr>

      <tr><td rowspan="2"><strong>Utilities &amp; System</strong></td><td>Screen Flashlight</td><td>Toggle</td><td><code>"Turn on flashlight"</code> · <code>"Turn off torch"</code></td></tr>
      <tr><td>Reset All Settings</td><td>Action</td><td><code>"Reset all settings"</code> · <code>"Restore default settings"</code></td></tr>
    </tbody>
  </table>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 9: CHAPTER 04 — QUANTITATIVE UTILITIES & RECEIPT MATH
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 04</div>
  <h1>Invisible Quantitative Utilities &amp; Receipt Math</h1>
  <p class="chapter-intro">
    Language models alone can hallucinate arithmetic. Armonía OS solves everyday math, tax and tip splitting, unit or currency conversions, compound loan schedules, and visual receipt breakdowns by executing real Python code silently on the server via Gemini's built-in <code>code_execution</code> sandbox.
  </p>

  <h2>How Quantitative Compute Works</h2>
  <ol class="steps-list">
    <li><div><strong>Automatic Zero-Token Routing</strong>: Speaking or typing a quantitative intent—such as <span class="cmd">Split a $148.60 dinner with 15% tip 4 ways</span>—routes directly via <code>gemini-decision-2</code> into <code>compute_utility</code>.</div></li>
    <li><div><strong>Fast Server-Side Python Sandbox</strong>: Armonía invokes <code>gemini-3.5-flash-lite</code> with Python <code>codeExecution</code> enabled (adding <code>googleSearch</code> only when live FX rates, stock/crypto prices, or current inflation data are explicitly requested), resolving in ~1–5 seconds.</div></li>
    <li><div><strong>Borderless ComputeResultOverlay</strong>: Verified totals appear alongside itemized breakdowns, an adaptive inline SVG bar chart for multi-point comparisons, and an expandable <strong>Inspect Python &amp; Output</strong> drawer showing the exact executed Python script and stdout.</div></li>
    <li><div><strong>1-Tap Contact Split Dispatch</strong>: When splitting a bill or sharing numbers with known contacts (such as Sofia or Carlos), Armonía proposes a 1-tap button to send each person's verified share via their preferred messaging connector.</div></li>
  </ol>

  <h2>Example Quantitative Intents</h2>
  <table class="compact-table">
    <thead>
      <tr>
        <th style="width:23%;">Use Case</th>
        <th style="width:45%;">Sample Prompt</th>
        <th style="width:32%;">Output Highlights</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Dinner &amp; Tip Split</strong></td>
        <td><code>"Split a $148.60 dinner with 15% tip 4 ways"</code></td>
        <td>Exact total ($170.89), per-person share ($42.72), line items &amp; Python proof</td>
      </tr>
      <tr>
        <td><strong>Compound Growth</strong></td>
        <td><code>"Plot $10,000 invested at 7% annual compound interest over 5 years"</code></td>
        <td>Year-by-year balances + adaptive inline SVG bar chart</td>
      </tr>
      <tr>
        <td><strong>Unit &amp; Pace Math</strong></td>
        <td><code>"Convert 18.5 km to miles and pace for 1h 28m"</code></td>
        <td>Exact distance conversion &amp; verified pace per mile / km</td>
      </tr>
      <tr>
        <td><strong>Live FX Conversion</strong></td>
        <td><code>"Convert 250 EUR to USD at today's exchange rate"</code></td>
        <td>Combines <code>codeExecution</code> + live <code>googleSearch</code> rate citation</td>
      </tr>
      <tr>
        <td><strong>Camera Receipt Math</strong></td>
        <td>Open Camera &rarr; choose <strong>Receipt &amp; Math</strong> &rarr; capture bill</td>
        <td>Reads line items visually and verifies subtotal, tax &amp; tip in Python</td>
      </tr>
    </tbody>
  </table>

  <div class="callout callout-tip">
    <div class="callout-title">Instant Sub-10 ms Repeat Cache</div>
    <p>Deterministic text-only quantitative prompts are cached in a lightweight 10-minute server LRU cache (max 40 entries). Repeating an identical calculation returns verified results in under 10 milliseconds while consuming zero duplicate Free-Tier quota.</p>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 10: CHAPTER 05 — LIVE VISUAL CO-PILOT, CAMERA & INTERPRETER
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 05</div>
  <h1>See-and-Speak Live Visual Co-Pilot &amp; Audio Modes</h1>
  <p class="chapter-intro">
    Armonía OS merges camera, desktop screen sharing, real-time speech coaching, and simultaneous bilingual interpretation into borderless full-screen surfaces powered by server-minted single-use Gemini Live ephemeral tokens.
  </p>

  <h2>See-and-Speak Live Visual Co-Pilot</h2>
  <p>
    Launch the Co-Pilot anytime by saying <span class="cmd">Start visual co-pilot</span>, <span class="cmd">Share my screen with Armonía</span>, or <span class="cmd">Coach me through my camera</span>—or tap the Co-Pilot launcher directly inside the Camera overlay.
  </p>

  <div class="grid-3">
    <div class="card">
      <div class="card-title">Camera Lens (1 FPS)</div>
      <p>Streams <code>640×360</code> JPEG frames every second from rear or front cameras for hands-free coaching on cooking, hardware, study problems, or signage.</p>
    </div>
    <div class="card">
      <div class="card-title">Screen Co-Worker (1 FPS)</div>
      <p>On desktop browsers supporting <code>getDisplayMedia</code>, streams <code>1280×720</code> window or desktop frames for live UI walkthroughs, charts, or code review.</p>
    </div>
    <div class="card">
      <div class="card-title">Low-Vision Guide</div>
      <p>Toggle <strong>Low-Vision Guide</strong> (or Eyes-Free Mode) for concise spatial orientation calling out doorways, labels, signage, and obstacles in 1–2 calm sentences.</p>
    </div>
  </div>

  <h3>Duplex Voice Streaming, Barge-In &amp; Memory Saving</h3>
  <ul>
    <li><strong>16 kHz PCM Input &amp; 24 kHz Playback</strong>: Tap <strong>Start Live Duplex Stream</strong> to connect directly via WebSocket (<code>BidiGenerateContentConstrained</code>) using a server-minted single-use token from <code>POST /api/os/live-copilot-token</code>.</li>
    <li><strong>Instant Barge-In</strong>: Speaking over the Co-Pilot (or tapping <strong>Barge-In</strong>) immediately flushes playback audio so coaching feels conversational.</li>
    <li><strong>Rolling Captions &amp; 1-Tap Memory</strong>: Live transcripts appear cleanly over the dark vignette; tap <strong>Save Insight to Memory</strong> to store key takeaways permanently in your Memory Vault.</li>
    <li><strong>Cursor-Only &amp; Resilient Snap &amp; Coach Turn</strong>: Type a question in the bottom borderless bar or tap <strong>Snap &amp; Coach Turn</strong> to analyze the active frame via <code>/api/os/vision</code> + <code>/api/os/transcribe</code> + <code>/api/os/tts</code>.</li>
  </ul>

  <h2>Smart Camera Overlay &amp; Bilingual Live Interpreter</h2>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Smart Camera (5 Borderless Modes)</div>
      <p>Say <span class="cmd">Open camera</span> or <span class="cmd">Scan document with camera</span> to switch between <strong>Vision Q&amp;A</strong>, <strong>Live Translate</strong>, <strong>Document Scan</strong>, <strong>Receipt &amp; Math</strong> (Python sandbox), and <strong>Photo / Video Capture</strong>.</p>
    </div>
    <div class="card">
      <div class="card-title">Bilingual Live Interpreter</div>
      <p>Say <span class="cmd">Start live interpreter</span> or <span class="cmd">Live translate to Spanish</span> for bidirectional speech translation across English &harr; Spanish, French, Portuguese, Japanese, and Spanish &harr; German, with 1-tap swap.</p>
    </div>
  </div>

  <div class="callout callout-note">
    <div class="callout-title">Automatic Free-Tier 20 RPD Quota Resilience (HTTP 429 Fallback)</div>
    <p>Gemini Live streaming includes a 20-session daily Free-Tier allowance. If <code>/api/os/live-token</code> or <code>/api/os/live-copilot-token</code> returns HTTP <code>429</code>, both <strong>Live Interpreter</strong> and <strong>Live Visual Co-Pilot</strong> display a calm 1-line borderless notice and automatically switch to their built-in turn-by-turn pipeline (<code>/api/os/transcribe</code> + <code>/api/os/vision</code> + <code>/api/os/tts</code>) with zero interruption.</p>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 11: CHAPTER 06 — WORKSPACE FABRIC & CLOUD DAEMONS
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 06</div>
  <h1>Dual-Mode Workspace &amp; Cloud Kernel Daemons</h1>
  <p class="chapter-intro">
    Armonía OS unifies calendar events, email drafts, to-do lists, document briefs, and long-running background research into two seamlessly integrated execution engines—both operable with zero login friction.
  </p>

  <h2>Dual-Mode Google Workspace Fabric</h2>
  <p>
    Open your Workspace anytime with <span class="cmd">Open workspace</span> or <span class="cmd">Show my workspace agenda</span>, or issue compound multi-step commands directly from the home orb:
  </p>
  <div class="callout callout-dark">
    <div class="callout-title">Compound Workspace Example</div>
    <p style="font-family:'JetBrains Mono',monospace;font-size:8.4pt;color:#e0f2fe;">"Move my 3pm review to tomorrow at 4pm, draft an email to Sofia with the update, and add prepare deck to my tasks"</p>
    <p style="margin-top:1.8mm;">In a single request to <code>POST /api/os/workspace</code>, Armonía reschedules the meeting, creates the email draft, appends the new task, and returns a crisp summary of all three mutations.</p>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title">Mode 1: Zero-Login Personal Digital Twin</div>
      <p>Active immediately on boot with realistic seeded Agenda meetings (<em>Armonía Spatial UX Sync</em>, <em>Q3 Product Architecture Review</em>, <em>Andes Hardware Partner Briefing</em>), Inbox threads, Tasks, and Drive Briefs persisted locally in browser storage so every mutation survives page reloads.</p>
    </div>
    <div class="card">
      <div class="card-title">Mode 2: Opt-In Live Google OAuth 2.0</div>
      <p>When configured with <code>VITE_GOOGLE_CLIENT_ID</code>, click <strong>Connect Google</strong> inside the Workspace overlay to authorize client-side Google Identity Services OAuth 2.0 (Calendar, Gmail, Tasks, Drive). Access tokens remain strictly in browser RAM and are passed per-request via Bearer headers—never written to disk or server globals.</p>
    </div>
  </div>

  <h2>Asynchronous Cloud Kernel Daemons</h2>
  <p>
    Research questions requiring multi-paragraph synthesis or live web investigation should never freeze your screen. Saying <span class="cmd">Run a background research daemon on solid-state batteries in 2027</span> dispatches a non-blocking Cloud Kernel Daemon:
  </p>
  <ol class="steps-list">
    <li><div><strong>Instant &lt;30 ms Non-Blocking Dispatch</strong>: <code>POST /api/os/daemon/start</code> allocates a server job handle immediately and returns you to your home canvas while the background worker runs asynchronously.</div></li>
    <li><div><strong>Resilient 3-Stage Background Worker</strong>: The server first attempts Gemini Interactions API <code>background: true</code> execution with web tools, falls back to fast <code>models.generateContent</code> Google Search grounding (12 s cap), and guarantees completion via Flash-Lite synthesis (22 s cap) so deep briefings never time out prematurely.</div></li>
    <li><div><strong>Monitor, Read, or Cancel Anytime</strong>: Active daemons appear as quiet notifications on the home screen and inside <span class="cmd">Show me running actions</span>. Tap a completed daemon to read its full briefing and web citations, or cancel an in-progress daemon immediately via <code>POST /api/os/daemon/:id/cancel</code>.</div></li>
  </ol>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 12: CHAPTER 07 — MEMORY VAULT, GROUNDING, MAPS & MEDIA
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 07</div>
  <h1>Memory Vault, Grounded Knowledge, Maps &amp; Media</h1>
  <p class="chapter-intro">
    Armonía replaces separate Notes, Search, Maps, and Video apps with cohesive borderless overlays driven by semantic embeddings, live Google grounding, and open-licensed media playback.
  </p>

  <h2>Zero-App Personal Memory Vault</h2>
  <p>
    Say <span class="cmd">Show my memory vault</span> to inspect saved personal facts, or ask natural questions directly from the home orb without opening the vault at all:
  </p>
  <ul>
    <li><strong>Pre-Seeded Demo Memories</strong>: Ready out of the box with <em>Flight Boarding Pass</em> (Flight LA-1482 to Quito, Gate B14, Boarding 18:40, Seat 07A) and <em>Studio Wi-Fi &amp; Door Code</em> (Network: Armonia-Lab-5G, Wi-Fi code: Andes2027, Entry keypad: 4820).</li>
    <li><strong>Semantic Recall via Gemini Embedding 2</strong>: Asking <span class="cmd">What gate is my flight?</span> or <span class="cmd">What is the studio Wi-Fi?</span> ranks memories by vector similarity (<code>POST /api/os/memory/query</code>) and synthesizes a concise 1–2 sentence answer—plus an optional 1-tap button to share the info with a contact.</li>
    <li><strong>Capture Everywhere</strong>: Save new notes by voice (<span class="cmd">Remember my locker code is 7194</span>), from Camera Document Scans, from Live Visual Co-Pilot insights, or via the PWA Share Target.</li>
  </ul>

  <h2>Live Grounded Knowledge, Maps &amp; URL Reader</h2>
  <table class="compact-table">
    <thead>
      <tr>
        <th style="width:21%;">Grounding Surface</th>
        <th style="width:36%;">Example Prompts</th>
        <th style="width:43%;">What Armonía Delivers</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Google Search</strong></td>
        <td><code>"Latest news on solid-state batteries"</code></td>
        <td>Concise 2–4 sentence synthesis with clickable web citation links and automatic Flash-Lite fallback on quota limits.</td>
      </tr>
      <tr>
        <td><strong>Google Maps</strong></td>
        <td><code>"Find coffee shops nearby"</code> · <code>"Drive home"</code></td>
        <td>Local discovery cards with clickable Google Maps links, plus interactive Google Maps Platform Place &amp; Directions embeds.</td>
      </tr>
      <tr>
        <td><strong>URL Context</strong></td>
        <td><code>"Summarize https://ai.google.dev"</code></td>
        <td>Reads public webpages or YouTube links directly and preserves clickable source links.</td>
      </tr>
    </tbody>
  </table>

  <h2>YouTube Playback, Open Cinema &amp; Sandboxed Connectors</h2>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">YouTube &amp; CC-BY Open Cinema</div>
      <p>Say <span class="cmd">Play lofi hip hop on YouTube</span> to browse or autoplay privacy-enhanced <code>youtube-nocookie.com</code> streams. Say <span class="cmd">I want to watch Blue Forest Tales</span> or <span class="cmd">Watch Cosmos Odyssey</span> for full-screen Creative Commons CC-BY animated films from the Blender Foundation (<em>Big Buck Bunny</em> and <em>Sintel</em>).</p>
    </div>
    <div class="card">
      <div class="card-title">Contact Affinity &amp; Connectors</div>
      <p>Armonía tracks preferred connectors per contact (Sofia prefers <em>PulseChat</em>; Carlos prefers <em>DirectSMS</em>) alongside trademark-safe sandboxed connectors (<em>Google Maps</em>, <em>RouteFlow Live</em>, <em>VeloRide</em>, <em>CineStream</em>, <em>AuraVideo+</em>, <em>FocusNotes Cloud</em>). Saying <span class="cmd-inline">Tell my girlfriend I'm on my way</span> resolves Sofia automatically.</p>
    </div>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGE 13: CHAPTER 08 — PRIVACY, ACCESSIBILITY & OFFLINE KERNEL
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 08</div>
  <h1>Privacy Shield, Accessibility &amp; Offline Kernel</h1>
  <p class="chapter-intro">
    Personal operating systems handle your most sensitive details—and must stay usable for everyone, even when cellular or Wi-Fi connections drop. Armonía OS enforces privacy, accessibility, and offline resilience at the kernel layer.
  </p>

  <h2>On-Device Privacy Shield</h2>
  <p>
    Before any voice or text prompt leaves your browser, <code>src/utils/privacyShield.ts</code> deterministically detects sensitive personal identifiers and replaces them with reversible placeholders stored strictly in volatile browser RAM (never persisted to <code>localStorage</code>, cookies, IndexedDB, or any server):
  </p>

  <div class="diagram-box">
    <svg viewBox="0 0 680 104" width="100%" xmlns="http://www.w3.org/2000/svg">
      <rect x="8" y="10" width="142" height="84" rx="10" fill="#0b0e18" />
      <text x="79" y="30" text-anchor="middle" fill="#7dd3fc" font-size="7.2" font-family="JetBrains Mono">1. USER PROMPT</text>
      <text x="79" y="49" text-anchor="middle" fill="#ffffff" font-size="7.5" font-family="Noto Sans">"Save card 4532-8910-</text>
      <text x="79" y="62" text-anchor="middle" fill="#ffffff" font-size="7.5" font-family="Noto Sans">2211-9041 &amp; PIN 4820"</text>
      <text x="79" y="82" text-anchor="middle" fill="rgba(255,255,255,0.48)" font-size="6.8" font-family="Noto Sans">Browser RAM only</text>

      <line x1="150" y1="52" x2="176" y2="52" stroke="#059669" stroke-width="1.6" />
      <polygon points="176,48 184,52 176,56" fill="#059669" />

      <rect x="186" y="10" width="148" height="84" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="1.2" />
      <text x="260" y="30" text-anchor="middle" fill="#047857" font-size="7.2" font-weight="600" font-family="JetBrains Mono">2. PRIVACY SHIELD</text>
      <text x="260" y="49" text-anchor="middle" fill="#0f172a" font-size="7.4" font-family="JetBrains Mono">[PRIVATE_CARD_1]</text>
      <text x="260" y="63" text-anchor="middle" fill="#0f172a" font-size="7.4" font-family="JetBrains Mono">[PRIVATE_SECRET_1]</text>
      <text x="260" y="82" text-anchor="middle" fill="#047857" font-size="6.8" font-family="Noto Sans">In-memory Map (Zero Disk)</text>

      <line x1="334" y1="52" x2="360" y2="52" stroke="#0284c7" stroke-width="1.6" />
      <polygon points="360,48 368,52 360,56" fill="#0284c7" />

      <rect x="370" y="10" width="136" height="84" rx="10" fill="#f0f9ff" stroke="#0284c7" stroke-width="1.2" />
      <text x="438" y="30" text-anchor="middle" fill="#0369a1" font-size="7.2" font-weight="600" font-family="JetBrains Mono">3. SERVER KERNEL</text>
      <text x="438" y="50" text-anchor="middle" fill="#0f172a" font-size="7.4" font-family="Noto Sans">Gemini Free Tier sees</text>
      <text x="438" y="63" text-anchor="middle" fill="#0f172a" font-size="7.4" font-family="Noto Sans">placeholders only</text>
      <text x="438" y="82" text-anchor="middle" fill="#0369a1" font-size="6.8" font-family="Noto Sans">GEMINI_API_KEY isolated</text>

      <line x1="506" y1="52" x2="532" y2="52" stroke="#059669" stroke-width="1.6" />
      <polygon points="532,48 540,52 532,56" fill="#059669" />

      <rect x="542" y="10" width="130" height="84" rx="10" fill="#0b0e18" />
      <text x="607" y="30" text-anchor="middle" fill="#7dd3fc" font-size="7.2" font-family="JetBrains Mono">4. RE-HYDRATION</text>
      <text x="607" y="50" text-anchor="middle" fill="#ffffff" font-size="7.4" font-family="Noto Sans">Original values restored</text>
      <text x="607" y="63" text-anchor="middle" fill="#ffffff" font-size="7.4" font-family="Noto Sans">locally in browser UI</text>
      <text x="607" y="82" text-anchor="middle" fill="#6ee7b7" font-size="6.8" font-family="Noto Sans">Protected count logged</text>
    </svg>
    <div class="diagram-caption">Figure 8.1 — On-Device Privacy Shield reversible tokenization and local re-hydration pipeline.</div>
  </div>

  <table class="compact-table">
    <thead>
      <tr>
        <th style="width:24%;">Protected Category</th>
        <th style="width:29%;">Placeholder Token</th>
        <th style="width:47%;">Automatically Detected Patterns</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>Payment Cards</strong></td><td><code>[PRIVATE_CARD_n]</code></td><td>13-to-19-digit card sequences (with optional spaces or hyphens)</td></tr>
      <tr><td><strong>National IDs / Passports</strong></td><td><code>[PRIVATE_ID_n]</code></td><td>Labeled passport, SSN, cédula, DNI, or unlabeled 9–13 digit ID sequences</td></tr>
      <tr><td><strong>Bank Accounts / IBANs</strong></td><td><code>[PRIVATE_IBAN_n]</code></td><td>International IBAN codes (15–34 chars) and labeled bank/routing numbers</td></tr>
      <tr><td><strong>Secrets &amp; Passcodes</strong></td><td><code>[PRIVATE_SECRET_n]</code></td><td>API keys (<code>sk-</code>, <code>ghp_</code>, <code>AIza</code>, JWTs), labeled passwords, PINs, Wi-Fi/door codes</td></tr>
    </tbody>
  </table>

  <div class="callout callout-privacy">
    <div class="callout-title">Strict Server Key Isolation</div>
    <p><code>@google/genai</code> is never imported anywhere in client code (<code>src/</code>), and <code>GEMINI_API_KEY</code> is never bundled into frontend assets. Real-time WebSocket overlays receive short-lived, single-use ephemeral tokens minted server-side via <code>authTokens.create</code>.</p>
  </div>

  <h2>Eyes-Free Accessibility &amp; Hybrid Offline Kernel</h2>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Eyes-Free Accessibility Mode</div>
      <p>Say <span class="cmd">Enable Eyes-Free Mode</span> to activate large typography, high contrast, automatic spoken TTS confirmations (<code>gemini-3.8-flash-lite-tts</code>), tactile haptic cues, and 1-tap Low-Vision Guide scene narration in Camera and Live Visual Co-Pilot.</p>
    </div>
    <div class="card">
      <div class="card-title">Hybrid Offline Local Kernel (&lt;15 ms)</div>
      <p>When your device goes offline, a subtle borderless dark translucent notice appears and <code>src/utils/offlineKernel.ts</code> resolves settings, light/dark themes, clock formats, Memory Vault searches, and navigation intents locally in under 15 milliseconds.</p>
    </div>
  </div>
</section>

<!-- ═══════════════════════════════════════════════════════════════
     PAGES 14–15: CHAPTER 09 — TELEMETRY, ARCHITECTURE & TROUBLESHOOTING
     ═══════════════════════════════════════════════════════════════ -->
<section class="chapter">
  <div class="chapter-eyebrow">Chapter 09</div>
  <h1>Telemetry, Architecture &amp; Troubleshooting</h1>
  <p class="chapter-intro">
    Every intelligence decision inside Armonía OS is inspectable on demand—giving power users, developers, and reviewers complete transparency into routing latency, zero-token savings, privacy masking, and API health.
  </p>

  <h2>Voice-Summoned Kernel Telemetry Inspector</h2>
  <p>
    Say <span class="cmd">Show kernel telemetry</span> to open the live borderless telemetry dashboard. It displays the active 8-model Free-Tier roster, cumulative zero-output-token routes handled by <code>gemini-decision-2</code>, total sensitive items shielded in RAM by On-Device Privacy Shield, active stateful <code>previous_interaction_id</code> chains, and per-command latency logs.
  </p>

  <div class="diagram-box">
    <svg viewBox="0 0 680 182" width="100%" xmlns="http://www.w3.org/2000/svg">
      <!-- Client layer -->
      <rect x="10" y="8" width="175" height="166" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
      <text x="97" y="27" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="700" font-family="JetBrains Mono">BROWSER PWA SHELL</text>
      <rect x="22" y="38" width="151" height="24" rx="5" fill="#0b0e18" />
      <text x="97" y="53" text-anchor="middle" fill="#ffffff" font-size="7.2" font-family="Noto Sans">Borderless React 19 UI + WCAG 2.1</text>
      <rect x="22" y="68" width="151" height="24" rx="5" fill="#ecfdf5" stroke="#059669" stroke-width="0.8" />
      <text x="97" y="83" text-anchor="middle" fill="#047857" font-size="7.2" font-family="Noto Sans">On-Device Privacy Shield (RAM)</text>
      <rect x="22" y="98" width="151" height="24" rx="5" fill="#e0f2fe" stroke="#0284c7" stroke-width="0.8" />
      <text x="97" y="113" text-anchor="middle" fill="#0369a1" font-size="7.2" font-family="Noto Sans">Offline Local Kernel (&lt;15 ms)</text>
      <rect x="22" y="128" width="151" height="33" rx="5" fill="#f1f5f9" />
      <text x="97" y="142" text-anchor="middle" fill="#334155" font-size="6.9" font-family="Noto Sans">Direct WebSocket Live Audio/1-FPS</text>
      <text x="97" y="153" text-anchor="middle" fill="#64748b" font-size="6.5" font-family="JetBrains Mono">(Single-Use Ephemeral Token)</text>

      <!-- Arrow -->
      <line x1="185" y1="91" x2="218" y2="91" stroke="#0f172a" stroke-width="1.5" />
      <polygon points="218,87 226,91 218,95" fill="#0f172a" />

      <!-- Server layer -->
      <rect x="228" y="8" width="442" height="166" rx="10" fill="#0b0e18" />
      <text x="449" y="27" text-anchor="middle" fill="#7dd3fc" font-size="7.8" font-weight="700" font-family="JetBrains Mono">EXPRESS KERNEL (SERVER-ONLY @google/genai ^3.8.0 · 8 FREE-TIER MODELS)</text>

      <!-- Row 1 -->
      <rect x="240" y="38" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="290" y="54" text-anchor="middle" fill="#7dd3fc" font-size="7.1" font-family="JetBrains Mono">gemini-decision-2</text>
      <text x="290" y="68" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Zero-token router &amp;</text>
      <text x="290" y="79" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">routine whispers</text>

      <rect x="348" y="38" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="398" y="54" text-anchor="middle" fill="#7dd3fc" font-size="6.7" font-family="JetBrains Mono">gemini-3.5-flash-lite</text>
      <text x="398" y="68" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Orchestration, macros,</text>
      <text x="398" y="79" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Python, Search &amp; Maps</text>

      <rect x="456" y="38" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="506" y="54" text-anchor="middle" fill="#7dd3fc" font-size="7.1" font-family="JetBrains Mono">gemini-helium</text>
      <text x="506" y="68" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Complex reasoning,</text>
      <text x="506" y="79" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">URL context &amp; daemons</text>

      <rect x="564" y="38" width="96" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="612" y="54" text-anchor="middle" fill="#7dd3fc" font-size="6.8" font-family="JetBrains Mono">gemini-embedding-2</text>
      <text x="612" y="68" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">30-setting Smart Match</text>
      <text x="612" y="79" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">&amp; Memory Vault</text>

      <!-- Row 2 -->
      <rect x="240" y="102" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="290" y="118" text-anchor="middle" fill="#6ee7b7" font-size="7.1" font-family="JetBrains Mono">gemini-live-1</text>
      <text x="290" y="132" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Live Visual Co-Pilot &amp;</text>
      <text x="290" y="143" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Bilingual Interpreter</text>

      <rect x="348" y="102" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="398" y="118" text-anchor="middle" fill="#6ee7b7" font-size="6.5" font-family="JetBrains Mono">gemini-live-duplex-1</text>
      <text x="398" y="132" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Registered duplex voice</text>
      <text x="398" y="143" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">co-pilot capability</text>

      <rect x="456" y="102" width="100" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="506" y="118" text-anchor="middle" fill="#fcd34d" font-size="6.8" font-family="JetBrains Mono">gemini-transcribe-1</text>
      <text x="506" y="132" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Server-side STT &amp;</text>
      <text x="506" y="143" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">fallback voice turns</text>

      <rect x="564" y="102" width="96" height="54" rx="6" fill="rgba(255,255,255,0.07)" />
      <text x="612" y="118" text-anchor="middle" fill="#fcd34d" font-size="6.5" font-family="JetBrains Mono">3.8-flash-lite-tts</text>
      <text x="612" y="132" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Unary WAV speech &amp;</text>
      <text x="612" y="143" text-anchor="middle" fill="rgba(255,255,255,0.75)" font-size="6.6" font-family="Noto Sans">Eyes-Free narration</text>
    </svg>
    <div class="diagram-caption">Figure 9.1 — Complete 8-Model 100% Free-Tier Gemini architecture and server isolation boundary.</div>
  </div>

  <h2>Server API Quick Reference</h2>
  <table class="ultra-table">
    <thead>
      <tr>
        <th style="width:35%;">Endpoint</th>
        <th style="width:65%;">Purpose</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><code>GET /api/health</code></td><td>Returns active status, 8 Free-Tier model IDs, tool capabilities, and Maps Embed readiness.</td></tr>
      <tr><td><code>POST /api/os/interpret</code></td><td>Primary intent router (Decision 2 &rarr; settings, macros, grounding, compute, workspace, daemons).</td></tr>
      <tr><td><code>POST /api/os/compute</code></td><td>Python <code>codeExecution</code> quantitative utility (with 10-min 40-entry LRU cache on text prompts).</td></tr>
      <tr><td><code>POST /api/os/workspace</code></td><td>Dual-Mode Workspace orchestrator (Digital Twin or request-scoped Google OAuth Bearer token).</td></tr>
      <tr><td><code>POST /api/os/daemon/start</code></td><td>Non-blocking (&lt;30 ms) Cloud Kernel Daemon launcher; poll <code>GET /api/os/daemon/:id</code> or cancel via <code>/cancel</code>.</td></tr>
      <tr><td><code>POST /api/os/live-copilot-token</code></td><td>Mints single-use v1beta ephemeral token for 1-FPS Live Visual Co-Pilot (sibling: <code>/api/os/live-token</code>).</td></tr>
      <tr><td><code>POST /api/os/vision</code></td><td>Multimodal scene Q&amp;A, Live Translate, Document Scan, and Snap &amp; Coach Turn analysis.</td></tr>
      <tr><td><code>POST /api/os/memory/query</code></td><td>Semantic Personal Memory Vault recall via <code>gemini-embedding-2</code> + Flash-Lite synthesis.</td></tr>
      <tr><td><code>POST /api/os/semantic-search</code></td><td>Semantic Smart Match over all 30 settings (10-min 40-entry LRU cache).</td></tr>
      <tr><td><code>POST /api/os/transcribe</code> · <code>/tts</code></td><td>Server-side speech-to-text (<code>gemini-transcribe-1</code>) and unary WAV audio (<code>gemini-3.8-flash-lite-tts</code>).</td></tr>
    </tbody>
  </table>

  <div class="page-break"></div>

  <h2>Troubleshooting Guide</h2>
  <p>
    Use this reference table to resolve common browser permissions, quota notices, or display adjustments quickly:
  </p>
  <table>
    <thead>
      <tr>
        <th style="width:28%;">Symptom</th>
        <th style="width:72%;">Recommended Resolution</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Microphone won't capture</strong></td>
        <td>Verify browser microphone permission for the site. You can also tap the transcript area at any time to type intents directly with zero microphone access required.</td>
      </tr>
      <tr>
        <td><strong>Live stream shows quota notice</strong></td>
        <td>The 20 RPD Free-Tier Live stream cap was reached. Keep using the automatically enabled turn-by-turn <strong>Snap &amp; Coach Turn</strong> or <strong>Transcribe + TTS</strong> interpreter seamlessly.</td>
      </tr>
      <tr>
        <td><strong>Screen Co-Worker unavailable</strong></td>
        <td><code>getDisplayMedia</code> is supported on desktop Chromium, Firefox, and Safari browsers; mobile browsers automatically default to <strong>Camera Lens</strong>.</td>
      </tr>
      <tr>
        <td><strong>Need brighter or softer canvas</strong></td>
        <td>Say <span class="cmd">Apply a light theme</span> for WCAG-inverted Daylight Paper (<code>#f4f3ef</code>) or <span class="cmd">Background to obsidian</span> for deep dark mode (<code>#0b0e18</code>).</td>
      </tr>
      <tr>
        <td><strong>Offline / poor network</strong></td>
        <td>Continue adjusting settings, themes, clock formats, and searching your Memory Vault—the local offline kernel handles them in &lt;15 ms without network access.</td>
      </tr>
      <tr>
        <td><strong>Want to restore defaults</strong></td>
        <td>Say <span class="cmd">Reset all settings</span> to return canvas color, clock, volume, accessibility, and voice timing back to factory defaults immediately.</td>
      </tr>
    </tbody>
  </table>

  <h2>Self-Hosting &amp; 12-Point Live Verification</h2>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Local Quickstart (Node.js 22+)</div>
      <p>Copy <code>.env.example</code> to <code>.env</code>, set your server-side <code>GEMINI_API_KEY</code>, install dependencies with <code>npm install</code>, and start the unified Vite + Express kernel with <code>npm run dev</code>.</p>
    </div>
    <div class="card">
      <div class="card-title">Automated 12-Point Compliance Audit</div>
      <p>Run <code>npm run verify:live -- https://your-url</code> to verify public reachability, zero leaked keys in client bundles, 8-model health, Decision 2, stateful chaining, TTS, embeddings, Memory Vault, Live tokens, Python compute, and Workspace.</p>
    </div>
  </div>

  <div class="callout callout-tip" style="margin-top:4mm;">
    <div class="callout-title">Disclosures, Credits &amp; License</div>
    <p>Armonía OS was built as original work by Ernesto Pablo Lana Ulloa (Dec 31, 2026 – Jan 10, 2027) for <em>Build the future with the Gemini API</em>, initialized from <code>google-gemini/aistudio-repository-template</code>. Powered by React, TypeScript, Vite, Tailwind CSS, Express, Lucide Icons, the official <code>@google/genai</code> SDK, Google Maps Platform, optional Google Identity Services OAuth 2.0, privacy-enhanced YouTube embeds, and Blender Foundation Creative Commons CC-BY films (<em>Big Buck Bunny</em> and <em>Sintel</em>). Released under the <strong>MIT License</strong>.</p>
  </div>
</section>

</body>
</html>`;

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
    });

    await page.pdf({
      path: OUTPUT_PDF,
      format: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });

    const stats = fs.statSync(OUTPUT_PDF);
    console.log(`Generated ${OUTPUT_PDF} (${Math.round(stats.size / 1024)} KB)`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Failed to build user manual PDF:', err);
  process.exit(1);
});
