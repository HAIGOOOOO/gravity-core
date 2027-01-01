// 公開ページの入口（site/_root/index.html）、進み具合ページ（site/progress.html）、
// および企画書ページ（about/ → site/about/）を出力する。
// GitHub の自動処理（.github/workflows/preview.yml）がビルドと動画撮影の後に動かす。

import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const sh = (cmd) => {
  try {
    return execSync(cmd, { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const REPO_URL = 'https://github.com/HAIGOOOOO/gravity-core';
const SITE_URL = 'https://haigooooo.github.io/gravity-core/';

const branch = process.env.GITHUB_REF_NAME || sh('git rev-parse --abbrev-ref HEAD') || 'main';
const commit = sh('git log -1 --format=%h');
const when = sh('git log -1 --format=%cd --date=format:%Y-%m-%d_%H:%M').replace('_', ' ');
const subject = sh('git log -1 --format=%s');

const ROLES = {
  main: { name: '本線（取り込み済み）', file: 'LEAD', video: 'game' },
  'team-b': { name: '担当 B: 続ける（再生・図鑑・記録）', file: 'B', video: 'meta' },
  'team-c': { name: '担当 C: 感じる（演出・音）', file: 'C', video: 'effects' },
  'team-d': { name: '担当 D: 見る（天体・盤面・全画面）', file: 'D', video: 'look' },
};
const role = ROLES[branch] ?? { name: branch, file: 'LEAD', video: 'game' };

// Vite ビルドに含まれない静的ページ（about/plan.html など）を site/about/ へ写す
if (existsSync('about')) {
  await mkdir('site/about', { recursive: true });
  await cp('about', 'site/about', { recursive: true });
}

/** progress の「## いま」「## つぎ」の本文を取り出す。 */
async function section(title) {
  try {
    const text = await readFile(`docs/progress/${role.file}.md`, 'utf8');
    const m = text.match(new RegExp(`## ${title}\\n([\\s\\S]*?)(?=\\n## |$)`));
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

const PROGRESS_STYLE = `
  :root {
    color-scheme: dark;
    --bg: #05060a;
    --dot: rgba(200, 210, 235, 0.07);
    --line: rgba(236, 235, 230, 0.12);
    --line-strong: rgba(236, 235, 230, 0.28);
    --text: #eeede8;
    --sub: #a8a79f;
    --accent: #8fb0ff;
    --font: "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", "Meiryo", sans-serif;
    --mono: ui-monospace, "Cascadia Mono", "Consolas", monospace;
    --ease: cubic-bezier(0.23, 1, 0.32, 1);
  }
  *, *::before, *::after { box-sizing: border-box; }
  html { font-size: 100%; }
  html:lang(ja) { line-break: strict; word-break: normal; overflow-wrap: anywhere; text-autospace: normal; }
  body {
    margin: 0;
    background-color: var(--bg);
    background-image: radial-gradient(circle, var(--dot) 1px, transparent 1.1px);
    background-size: 16px 16px;
    color: var(--text);
    font-family: var(--font);
    font-size: 1rem;
    line-height: 1.7;
  }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  main { max-width: 980px; margin: 0 auto; padding: 32px clamp(16px, 4vw, 32px) 80px; }
  h1 { font-size: 1.5rem; margin: 0 0 8px; line-height: 1.35; }
  h2 { font-size: 1.05rem; margin: 40px 0 12px; padding-top: 20px; border-top: 1px solid var(--line); color: var(--text); }
  .sub { color: var(--sub); font-size: 0.9rem; margin: 0 0 16px; }
  .log-block { padding: 14px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); white-space: pre-wrap; max-width: 46em; }
  a { color: var(--text); text-decoration: none; border-bottom: 1px dotted var(--line-strong); padding-bottom: 2px; transition: border-color 160ms var(--ease); }
  a:hover, a:focus-visible { border-color: var(--text); }
  .links { display: flex; flex-wrap: wrap; gap: 12px 20px; margin: 12px 0; }
  .links a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: 2px; }
  .links a:hover { border-color: var(--text); }
  video { width: 100%; border: 1px solid var(--line); background: #000; display: block; }
  .grid { display: grid; gap: 24px; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
  .note { color: var(--sub); font-size: 0.875rem; margin-top: 8px; }
`;

const LABELS = {
  game: 'ゲーム本体（自動プレイ）',
  look: '見本: 見た目の案（担当 D）',
  board: '見本: 盤面と照準（担当 D）',
  screens: '見本: 画面（担当 D）',
  effects: '見本: 演出（担当 C）',
  sound: '見本: 音（担当 C）',
  meta: '見本: 再生・図鑑・記録（担当 B）',
};
const videos = Object.entries(LABELS).filter(([file]) => existsSync(`site/videos/${file}.webm`));
const devLinks = Object.keys(LABELS)
  .filter((file) => existsSync(`site/dev/${file}.html`))
  .map((file) => `  <a href="dev/${file}.html">${esc(LABELS[file])}</a>`)
  .join('\n');
videos.sort((a, b) => (b[0] === role.video ? 1 : 0) - (a[0] === role.video ? 1 : 0));

const now = await section('いま');
const next = await section('つぎ');

const branchNav = Object.entries(ROLES)
  .map(([b, r]) => `  <a href="../${b}/progress.html">${esc(r.name)}</a>`)
  .join('\n');

const progressPage = `<!doctype html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#05060a">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link rel="icon" sizes="32x32" href="favicon.ico">
<title>${esc(role.name)} | GRAVITY CORE 進み具合</title><style>${PROGRESS_STYLE}</style></head>
<body><main>
<p class="sub"><a href="../">公開ページの入口へ</a></p>
<h1>${esc(role.name)}</h1>
<p class="sub">更新 ${esc(when)}（${esc(commit)} ${esc(subject)}）</p>

<h2>いま</h2><div class="log-block">${esc(now || '（記録なし）')}</div>
<h2>つぎ</h2><div class="log-block">${esc(next || '（記録なし）')}</div>

<h2>触ってみる</h2>
<div class="links">
  <a href="index.html">ゲーム本体</a>
  <a href="about/plan.html">企画書</a>
${devLinks}
  <a href="ranking.html">ランキング</a>
</div>
<p class="note">ブラウザ上でそのまま動きます。</p>

<h2>各ブランチの進み具合</h2>
<div class="links">
${branchNav}
</div>
${videos.length ? `
<h2>自動撮影の動画</h2>
<div class="grid">
${videos.map(([file, label]) => `  <figure style="margin:0"><video src="videos/${file}.webm" poster="videos/${file}.png" controls muted playsinline preload="none"></video><figcaption class="note">${esc(label)}</figcaption></figure>`).join('\n')}
</div>` : ''}
</main></body></html>
`;
await writeFile('site/progress.html', progressPage);

// 紹介動画はファイルが置かれた時だけセクションごと生成する（無い間は出さない・404 を起こさない）
const INTRO_CANDIDATES = [
  { check: 'site/media/intro.mp4', href: 'main/media/intro.mp4', type: 'video/mp4' },
  { check: 'site/media/intro.webm', href: 'main/media/intro.webm', type: 'video/webm' },
  { check: 'site/videos/intro.mp4', href: 'main/videos/intro.mp4', type: 'video/mp4' },
  { check: 'site/videos/intro.webm', href: 'main/videos/intro.webm', type: 'video/webm' },
];
const introVideo = INTRO_CANDIDATES.find((c) => existsSync(c.check)) ?? null;

// CI で自動撮影されたプレイ動画がある場合は、ヒーロー盤面の静止画と切り替えて再生できるようにする
const hasHeroVideo = existsSync('site/videos/game.webm');

const TIERS = [
  { tier: 0, name: '小粒子', color: '#ff5a3c', size: 10 },
  { tier: 1, name: '隕石', color: '#ff8a45', size: 12 },
  { tier: 2, name: '小惑星', color: '#ffb35c', size: 14 },
  { tier: 3, name: '衛星', color: '#ffd88a', size: 16 },
  { tier: 4, name: '小型惑星', color: '#fff1d0', size: 18 },
  { tier: 5, name: '惑星', color: '#f2f4ff', size: 21 },
  { tier: 6, name: '巨大惑星', color: '#cfdcff', size: 24 },
  { tier: 7, name: '恒星前駆体', color: '#a9c2ff', size: 27 },
  { tier: 8, name: '恒星級天体', color: '#8fb0ff', size: 30 },
];

const tierStripHtml = TIERS.map(
  (t) =>
    `          <li class="tier-item"><span class="tier-orb" style="width:${t.size}px;height:${t.size}px;background:${t.color}" aria-hidden="true"></span><span class="tier-name">${t.name}</span></li>`,
).join('\n');

const introNavHtml = introVideo ? '\n          <a class="nav-link" href="#video">紹介動画</a>' : '';

const introSectionHtml = introVideo
  ? `
      <section class="section" id="video" aria-labelledby="heading-video">
        <h2 id="heading-video">紹介動画</h2>
        <div class="video-frame">
          <video controls playsinline preload="metadata" poster="main/media/screen-play.png">
            <source src="${introVideo.href}" type="${introVideo.type}" />
          </video>
        </div>
      </section>`
  : '';

const heroVisualHtml = hasHeroVideo
  ? `          <div class="hero-stage">
            <a class="board-link board-crop" href="main/index.html" aria-label="GRAVITY COREを今すぐ遊ぶ">
              <video
                id="hero-video"
                muted
                playsinline
                preload="metadata"
                width="960"
                height="720"
              >
                <source src="main/videos/game.webm" type="video/webm" />
              </video>
            </a>
            <button type="button" class="motion-toggle" id="hero-toggle" aria-pressed="false">動きを止める</button>
          </div>`
  : `          <div class="hero-stage">
            <a class="board-link" href="main/index.html" aria-label="GRAVITY COREを今すぐ遊ぶ">
              <img
                class="board-media"
                src="main/media/hero-board.png"
                alt="GRAVITY COREの実機盤面。中央の重力核のまわりに点の集合で描かれた天体が積もり、合体の衝撃波が広がっている。"
                width="1068"
                height="1068"
                fetchpriority="high"
                decoding="async"
              />
            </a>
          </div>`;

const root = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#05060a" />
    <title>GRAVITY CORE — 全方位型の天体合体パズル</title>
    <meta
      name="description"
      content="中央の重力核に天体を積み、同じ階級を合体させて星を育てるブラウザゲーム。PCとスマホですぐ遊べます。"
    />
    <link rel="canonical" href="${SITE_URL}" />
    <link rel="icon" type="image/svg+xml" href="main/favicon.svg" />
    <link rel="icon" sizes="32x32" href="main/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="main/apple-touch-icon.png" />
    <link rel="manifest" href="main/manifest.webmanifest" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="GRAVITY CORE" />
    <meta property="og:title" content="GRAVITY CORE — 全方位型の天体合体パズル" />
    <meta
      property="og:description"
      content="中央の重力核に天体を積み、同じ階級を合体させて星を育てるブラウザゲーム。PCとスマホですぐ遊べます。"
    />
    <meta property="og:url" content="${SITE_URL}" />
    <meta property="og:image" content="${SITE_URL}main/ogp.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="GRAVITY CORE — 全方位型の天体合体パズル" />
    <meta
      name="twitter:description"
      content="中央の重力核に天体を積み、同じ階級を合体させて星を育てるブラウザゲーム。"
    />
    <meta name="twitter:image" content="${SITE_URL}main/ogp.png" />
    <style>
      :root {
        color-scheme: dark;
        --bg: #05060a;
        --dot: rgba(200, 210, 235, 0.07);
        --line: rgba(236, 235, 230, 0.12);
        --line-strong: rgba(236, 235, 230, 0.28);
        --text: #eeede8;
        --sub: #a8a79f;
        --cool: #8fb0ff;
        --hot: #ff5a3c;
        --font: "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", "Meiryo", sans-serif;
        --mono: ui-monospace, "Cascadia Mono", "Consolas", monospace;
        --ease: cubic-bezier(0.23, 1, 0.32, 1);
      }
      *, *::before, *::after { box-sizing: border-box; }
      html {
        font-size: 100%;
        -webkit-text-size-adjust: 100%;
        text-size-adjust: 100%;
        scroll-behavior: smooth;
      }
      html:lang(ja) {
        line-break: strict;
        word-break: normal;
        overflow-wrap: anywhere;
        text-autospace: normal;
      }
      @media (prefers-reduced-motion: reduce) {
        html { scroll-behavior: auto; }
      }
      body {
        margin: 0;
        background-color: var(--bg);
        color: var(--text);
        font-family: var(--font);
        font-size: 1rem;
        line-height: 1.7;
        font-variant-numeric: tabular-nums;
        -webkit-font-smoothing: antialiased;
        overflow-x: clip;
      }
      :focus-visible {
        outline: 2px solid var(--cool);
        outline-offset: 3px;
      }
      .skip-link {
        position: absolute;
        left: -9999px;
        top: 8px;
        background: var(--text);
        color: var(--bg);
        padding: 10px 16px;
        font-weight: 700;
        text-decoration: none;
        z-index: 100;
      }
      .skip-link:focus { left: 12px; }

      /* 背景の等間隔点格子（ゲーム本体と共通の宇宙地） */
      #dot-field {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 0;
      }
      .page-shell {
        position: relative;
        z-index: 1;
      }

      /* 上部ナビゲーション */
      .site-header {
        border-bottom: 1px solid var(--line);
        background: rgba(5, 6, 10, 0.84);
      }
      .header-inner {
        max-width: 1180px;
        margin: 0 auto;
        padding: 10px clamp(16px, 4vw, 40px);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }
      .brand {
        font-family: var(--mono);
        font-size: 0.95rem;
        font-weight: 600;
        letter-spacing: 0.16em;
        color: var(--text);
        text-decoration: none;
        white-space: nowrap;
      }
      .site-nav {
        display: flex;
        align-items: center;
        gap: clamp(14px, 3vw, 28px);
      }
      .nav-link {
        position: relative;
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        color: var(--sub);
        text-decoration: none;
        font-size: 0.9rem;
        white-space: nowrap;
        transition: color 180ms var(--ease);
      }
      .nav-link::after {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        bottom: 8px;
        border-bottom: 1px dotted var(--text);
        opacity: 0;
        transform: scaleX(0.5);
        transition: opacity 180ms var(--ease), transform 180ms var(--ease);
      }
      .nav-link:hover, .nav-link:focus-visible { color: var(--text); }
      .nav-link:hover::after, .nav-link:focus-visible::after { opacity: 1; transform: scaleX(1); }

      main {
        max-width: 1180px;
        margin: 0 auto;
        padding: 0 clamp(16px, 4vw, 40px);
      }

      /* ファーストビュー: 本物の盤面と「遊ぶ」を最大に */
      .hero {
        min-height: min(760px, calc(100dvh - 66px));
        padding: clamp(24px, 4vw, 56px) 0 clamp(32px, 5vw, 64px);
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-items: center;
        gap: clamp(24px, 4vw, 56px);
      }
      .hero-copy {
        display: grid;
        gap: 20px;
        align-content: center;
        justify-items: start;
      }
      .hero h1 {
        margin: 0;
        font-size: clamp(2.4rem, 6.2vw, 4.4rem);
        font-weight: 700;
        line-height: 1.04;
        letter-spacing: 0.05em;
        color: var(--text);
      }
      .hero-lead {
        margin: 0;
        font-size: clamp(1rem, 1.5vw, 1.15rem);
        line-height: 1.7;
        color: var(--text);
        max-width: 28em;
        word-break: auto-phrase;
      }
      .hero-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px 24px;
        margin-top: 4px;
      }
      .btn-play {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 220px;
        min-height: 54px;
        padding: 0 32px;
        background: var(--text);
        color: var(--bg);
        text-decoration: none;
        font-size: 1.05rem;
        font-weight: 700;
        letter-spacing: 0.1em;
        border: 1px solid var(--text);
        border-radius: 2px;
        transition: background-color 160ms var(--ease), transform 120ms var(--ease);
      }
      .btn-play:hover { background: #ffffff; border-color: #ffffff; }
      .btn-play:active { transform: scale(0.98); }

      .hero-facts {
        margin: 0;
        padding: 0;
        list-style: none;
        display: flex;
        flex-wrap: wrap;
        gap: 8px 20px;
        color: var(--sub);
        font-size: 0.875rem;
        font-family: var(--mono);
      }

      .hero-stage {
        position: relative;
        width: min(560px, 100%);
        justify-self: center;
      }
      .board-link {
        display: block;
        border-radius: 2px;
        overflow: hidden;
        transition: transform 240ms var(--ease);
      }
      @media (hover: hover) and (pointer: fine) {
        .board-link:hover { transform: scale(1.012); }
      }
      .board-media {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 1 / 1;
        object-fit: cover;
        background: var(--bg);
      }
      /* 録画（960×720）の左にある盤面 640×640 だけを見せる。右の得点欄は切れて見えるので出さない */
      .board-crop {
        position: relative;
        aspect-ratio: 1 / 1;
        background: var(--bg) url("main/media/hero-board.png") center / cover;
      }
      .board-crop video {
        position: absolute;
        left: -1.25%;
        top: -6.25%;
        width: 150%;
        max-width: none;
        height: auto;
      }
      .motion-toggle {
        position: absolute;
        right: 8px;
        bottom: 8px;
        min-height: 36px;
        padding: 0 12px;
        background: rgba(5, 6, 10, 0.86);
        color: var(--sub);
        border: 1px solid var(--line-strong);
        border-radius: 2px;
        font: inherit;
        font-size: 0.8125rem;
        cursor: pointer;
        transition: color 160ms var(--ease), border-color 160ms var(--ease);
      }
      .motion-toggle:hover { color: var(--text); border-color: var(--text); }

      @media (min-width: 760px) {
        .hero {
          grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
        }
        .hero-stage {
          width: min(600px, 100%);
          justify-self: end;
        }
      }
      /* スマホ横向き（844×390 など高さが低い横画面）でも1画面に収める */
      @media (min-width: 640px) and (max-height: 480px) {
        .hero {
          min-height: calc(100dvh - 56px);
          padding: 12px 0 20px;
          grid-template-columns: minmax(0, 1fr) minmax(0, 0.85fr);
          gap: 24px;
        }
        .hero-copy { gap: 10px; }
        .hero h1 { font-size: clamp(1.9rem, 4.5vw, 2.6rem); }
        .hero-lead { font-size: 0.95rem; }
        .btn-play { min-height: 46px; min-width: 180px; }
        .hero-stage { width: min(290px, 72dvh); justify-self: center; }
      }

      /* セクション共通: 箱で囲まず、1pxの水平線と余白だけで区切る */
      .section {
        padding: clamp(48px, 7vw, 88px) 0;
        border-top: 1px solid var(--line);
      }
      .section h2 {
        margin: 0 0 clamp(24px, 4vw, 40px);
        font-size: clamp(1.35rem, 2.6vw, 1.85rem);
        font-weight: 700;
        line-height: 1.35;
        letter-spacing: 0.04em;
        word-break: auto-phrase;
      }

      /* 遊び方 3 つ */
      .howto-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 36px;
      }
      @media (min-width: 760px) {
        .howto-list {
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 32px;
        }
      }
      .howto-item {
        display: grid;
        gap: 14px;
        align-content: start;
      }
      .howto-figure {
        margin: 0;
        border-top: 1px solid var(--line);
        border-bottom: 1px solid var(--line);
        overflow: hidden;
      }
      .howto-figure img {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 16 / 10;
        object-fit: cover;
      }
      .howto-head {
        display: flex;
        align-items: baseline;
        gap: 12px;
      }
      .howto-num {
        font-family: var(--mono);
        font-size: 0.875rem;
        color: var(--sub);
        letter-spacing: 0.08em;
      }
      .howto-item h3 {
        margin: 0;
        font-size: 1.15rem;
        font-weight: 700;
        line-height: 1.4;
      }
      .howto-item p {
        margin: 0;
        color: var(--sub);
        font-size: 0.95rem;
        line-height: 1.7;
        max-width: 34em;
      }

      /* 天体の進化列（9段階の温度色） */
      .tier-strip {
        margin: 44px 0 0;
        padding: 28px 0 0;
        border-top: 1px solid var(--line);
      }
      .tier-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 16px 12px;
      }
      @media (min-width: 760px) {
        .tier-list {
          grid-template-columns: repeat(9, minmax(0, 1fr));
          gap: 12px;
          align-items: end;
        }
      }
      .tier-item {
        display: grid;
        justify-items: center;
        gap: 10px;
      }
      .tier-orb {
        border-radius: 50%;
        display: block;
      }
      .tier-name {
        font-size: 0.8125rem;
        color: var(--sub);
        text-align: center;
        white-space: nowrap;
      }

      /* 特殊天体・大技・3モード（簡潔な罫線リスト） */
      .spec-rows {
        margin: 36px 0 0;
        padding: 0;
        list-style: none;
        border-top: 1px solid var(--line);
      }
      .spec-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 6px 24px;
        padding: 16px 0;
        border-bottom: 1px solid var(--line);
      }
      @media (min-width: 720px) {
        .spec-row {
          grid-template-columns: 200px minmax(0, 1fr);
          align-items: baseline;
        }
      }
      .spec-term {
        font-weight: 600;
        color: var(--text);
        font-size: 0.95rem;
      }
      .spec-desc {
        color: var(--sub);
        font-size: 0.95rem;
        max-width: 40em;
      }

      /* 紹介動画（ファイルがある時だけ出力される） */
      .video-frame {
        max-width: 920px;
        border-top: 1px solid var(--line);
        border-bottom: 1px solid var(--line);
      }
      .video-frame video {
        display: block;
        width: 100%;
        height: auto;
        background: #000000;
      }

      /* 資料とソースコード（行リンク） */
      .resource-list {
        list-style: none;
        margin: 0;
        padding: 0;
        border-top: 1px solid var(--line);
      }
      .resource-link {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px 24px;
        padding: 22px 0;
        border-bottom: 1px solid var(--line);
        color: var(--text);
        text-decoration: none;
        transition: border-color 180ms var(--ease);
      }
      .resource-link:hover, .resource-link:focus-visible {
        border-bottom-color: var(--text);
      }
      .resource-title {
        display: block;
        font-size: 1.15rem;
        font-weight: 700;
        margin-bottom: 4px;
      }
      .resource-desc {
        display: block;
        font-size: 0.92rem;
        color: var(--sub);
      }
      .resource-arrow {
        font-family: var(--mono);
        font-size: 1.1rem;
        color: var(--sub);
        transition: transform 180ms var(--ease), color 180ms var(--ease);
      }
      @media (hover: hover) and (pointer: fine) {
        .resource-link:hover .resource-arrow {
          color: var(--text);
          transform: translateX(6px);
        }
      }

      /* フッター */
      .site-footer {
        border-top: 1px solid var(--line);
        margin-top: 24px;
      }
      .footer-inner {
        max-width: 1180px;
        margin: 0 auto;
        padding: 24px clamp(16px, 4vw, 40px) 40px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px 24px;
        font-size: 0.875rem;
        color: var(--sub);
      }
      .footer-progress {
        color: var(--sub);
        text-decoration: none;
        border-bottom: 1px dotted var(--line-strong);
        padding: 6px 0;
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        transition: color 160ms var(--ease), border-color 160ms var(--ease);
      }
      .footer-progress:hover, .footer-progress:focus-visible {
        color: var(--text);
        border-color: var(--text);
      }
    </style>
  </head>
  <body>
    <a class="skip-link" href="#main-content">本文へ移動</a>
    <canvas id="dot-field" aria-hidden="true"></canvas>

    <div class="page-shell">
      <header class="site-header">
        <div class="header-inner">
          <a class="brand" href="./">GRAVITY CORE</a>
          <nav class="site-nav" aria-label="主要メニュー">
            <a class="nav-link" href="#howto">遊び方</a>${introNavHtml}
            <a class="nav-link" href="main/about/plan.html">企画書</a>
            <a class="nav-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
          </nav>
        </div>
      </header>

      <main id="main-content">
        <section class="hero" aria-label="ゲーム紹介">
          <div class="hero-copy">
            <h1>GRAVITY<br />CORE</h1>
            <p class="hero-lead">同じ天体を合体させ、核のまわりで星を育てる。</p>
            <div class="hero-actions">
              <a class="btn-play" href="main/index.html">遊ぶ</a>
            </div>
            <ul class="hero-facts">
              <li>PC・スマホ対応</li>
              <li>ブラウザですぐ開始</li>
              <li>1プレイ約3分</li>
            </ul>
          </div>
${heroVisualHtml}
        </section>

        <section class="section" id="howto" aria-labelledby="heading-howto">
          <h2 id="heading-howto">遊び方</h2>
          <ol class="howto-list">
            <li class="howto-item">
              <figure class="howto-figure">
                <img
                  src="main/media/howto-drop.png"
                  alt="射出リングから中央の核へまっすぐ落とす操作と、引っぱって曲げて投げる操作の図"
                  width="720"
                  height="450"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <div class="howto-head">
                <span class="howto-num">01</span>
                <h3>操作</h3>
              </div>
              <p>押して離すと核へ落ちる。引っぱると曲げて投げられる。</p>
            </li>
            <li class="howto-item">
              <figure class="howto-figure">
                <img
                  src="main/media/howto-merge.png"
                  alt="同じ大きさの天体2つが触れて合体し、1段大きい星と点の衝撃波が生まれる図"
                  width="720"
                  height="450"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <div class="howto-head">
                <span class="howto-num">02</span>
                <h3>合体</h3>
              </div>
              <p>同じ天体が触れると1段大きい星になる。連続で合体すると連鎖で得点が伸びる。</p>
            </li>
            <li class="howto-item">
              <figure class="howto-figure">
                <img
                  src="main/media/howto-heat.png"
                  alt="積もった天体が限界リングを越えて赤く点灯し、核熱量ドットメータが85まで上昇した図"
                  width="720"
                  height="450"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <div class="howto-head">
                <span class="howto-num">03</span>
                <h3>熱量</h3>
              </div>
              <p>山が限界リングを越えると核熱量が上がり、100で終了。連鎖や大技で冷やせる。</p>
            </li>
          </ol>

          <div class="tier-strip" aria-label="天体の9段階">
            <ol class="tier-list">
${tierStripHtml}
            </ol>
          </div>

          <ul class="spec-rows" aria-label="特殊要素とモード">
            <li class="spec-row">
              <span class="spec-term">特殊天体</span>
              <span class="spec-desc">ブラックホール（小天体を吸収）、虹の彗星（触れた星を1段進化）、パルサー（冷却して山を締める）。</span>
            </li>
            <li class="spec-row">
              <span class="spec-term">重力崩壊コア・パルス</span>
              <span class="spec-desc">合体で核にチャージが溜まったら、核タップまたはSpaceキーで発動。熱量を一気に下げ、同じ星どうしを引き寄せて連鎖を起こす。</span>
            </li>
            <li class="spec-row">
              <span class="spec-term">3つのモード</span>
              <span class="spec-desc">CLASSIC（エンドレス）、SPRINT 90s（90秒）、DAILY（毎日同じ盤面）。</span>
            </li>
          </ul>
        </section>${introSectionHtml}

        <section class="section" id="links" aria-labelledby="heading-links">
          <h2 id="heading-links">資料とコード</h2>
          <ul class="resource-list">
            <li>
              <a class="resource-link" href="main/about/plan.html">
                <span>
                  <span class="resource-title">企画書</span>
                  <span class="resource-desc">目的、円形盤面と中心重力の設計、ルールと物理計算、制作体制</span>
                </span>
                <span class="resource-arrow" aria-hidden="true">&rarr;</span>
              </a>
            </li>
            <li>
              <a class="resource-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">
                <span>
                  <span class="resource-title">ソースコード（GitHub）</span>
                  <span class="resource-desc">Vite + TypeScript + Canvas 2Dによる実装と自動テスト</span>
                </span>
                <span class="resource-arrow" aria-hidden="true">&rarr;</span>
              </a>
            </li>
          </ul>
        </section>
      </main>

      <footer class="site-footer">
        <div class="footer-inner">
          <span>GRAVITY CORE</span>
          <a class="footer-progress" href="main/progress.html">開発の進み具合</a>
        </div>
      </footer>
    </div>

    <script>
      (() => {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

        // ヒーロー動画（存在時）: reduced-motionでは自動再生せず、通常時は一時停止可能
        const heroVideo = document.getElementById('hero-video');
        const heroToggle = document.getElementById('hero-toggle');
        if (heroVideo && heroToggle) {
          const syncLabel = () => {
            const paused = heroVideo.paused;
            heroToggle.textContent = paused ? '盤面を動かす' : '動きを止める';
            heroToggle.setAttribute('aria-pressed', String(paused));
          };
          // 録画の頭はタイトルと空の盤面なので、天体が増えた所から繰り返す
          const startAt = () => (heroVideo.duration > 20 ? 13 : 0);
          const rewind = () => { heroVideo.currentTime = startAt(); };
          if (heroVideo.readyState >= 1) rewind();
          else heroVideo.addEventListener('loadedmetadata', rewind, { once: true });
          heroVideo.addEventListener('ended', () => {
            rewind();
            heroVideo.play().catch(() => {});
          });
          if (!reduceMotion) {
            heroVideo.play().catch(() => {});
          }
          syncLabel();
          heroToggle.addEventListener('click', () => {
            if (heroVideo.paused) {
              heroVideo.play().catch(() => {});
            } else {
              heroVideo.pause();
            }
            syncLabel();
          });
          heroVideo.addEventListener('play', syncLabel);
          heroVideo.addEventListener('pause', syncLabel);
        }

        // 背景の等間隔点格子（ゲーム本体の重力場と同じ表現: ポインタ付近だけわずかに引かれる）
        const canvas = document.getElementById('dot-field');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const PITCH = 18;
        const pointer = { x: -9999, y: -9999, active: false };
        let w = 0;
        let h = 0;
        let rafId = 0;

        const resize = () => {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          w = window.innerWidth;
          h = window.innerHeight;
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          draw(performance.now());
        };

        const draw = (now) => {
          ctx.clearRect(0, 0, w, h);
          const t = reduceMotion ? 0 : now * 0.0007;
          ctx.fillStyle = 'rgba(200, 210, 235, 0.075)';
          ctx.beginPath();
          for (let y = PITCH * 0.5; y < h; y += PITCH) {
            for (let x = PITCH * 0.5; x < w; x += PITCH) {
              let px = x;
              let py = y;
              if (pointer.active && !reduceMotion) {
                const dx = pointer.x - x;
                const dy = pointer.y - y;
                const d2 = dx * dx + dy * dy;
                if (d2 < 32400 && d2 > 4) {
                  const d = Math.sqrt(d2);
                  const pull = (1 - d / 180) * 6.5;
                  px += (dx / d) * pull;
                  py += (dy / d) * pull;
                }
              }
              const r = reduceMotion ? 1.05 : 1.05 + 0.12 * Math.sin(t + (x + y) * 0.012);
              ctx.moveTo(px + r, py);
              ctx.arc(px, py, r, 0, Math.PI * 2);
            }
          }
          ctx.fill();
        };

        const loop = (now) => {
          rafId = 0;
          if (!document.hidden && !reduceMotion) {
            draw(now);
            if (pointer.active) {
              rafId = requestAnimationFrame(loop);
            }
          }
        };

        window.addEventListener('resize', resize, { passive: true });
        if (finePointer && !reduceMotion) {
          window.addEventListener('pointermove', (e) => {
            pointer.x = e.clientX;
            pointer.y = e.clientY;
            pointer.active = true;
            if (!rafId) rafId = requestAnimationFrame(loop);
          }, { passive: true });
          window.addEventListener('pointerleave', () => {
            pointer.active = false;
            draw(performance.now());
          }, { passive: true });
        }
        resize();
      })();
    </script>
  </body>
</html>
`;

await mkdir('site/_root', { recursive: true });
await writeFile('site/_root/index.html', root);
console.log(`site/progress.html と site/_root/index.html を作りました（${branch}、紹介動画=${introVideo ? introVideo.href : 'なし'}、盤面動画=${hasHeroVideo ? 'あり' : 'なし'}）`);
