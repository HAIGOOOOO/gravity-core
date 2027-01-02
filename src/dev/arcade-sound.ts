import type { Tier } from '../arcade/types';
import {
  ALL_ARCADE_STEMS,
  ARCADE_SLOT_MAP,
  MERGE_PROPOSALS,
  createArcadeSound,
  getArcadeSoundEngine,
  inspectArcadeSound,
  mergeSlotId,
  pentatonicStepSemitones,
  semitonesToRate,
  type ArcadeSoundSlotId,
  type MergeProposal,
} from '../arcade/sound';

const TIER_COLORS: readonly string[] = [
  '#ff5a3c',
  '#ff8a45',
  '#ffb35c',
  '#ffd88a',
  '#fff1d0',
  '#f2f4ff',
  '#cfdcff',
  '#a9c2ff',
  '#8fb0ff',
];

const sound = createArcadeSound();
const engine = getArcadeSoundEngine(sound)!;

const btnMute = document.querySelector<HTMLButtonElement>('#btn-mute')!;
const btnStop = document.querySelector<HTMLButtonElement>('#btn-stop')!;
const volMaster = document.querySelector<HTMLInputElement>('#vol-master')!;
const outMaster = document.querySelector<HTMLOutputElement>('#out-master')!;
const volMusic = document.querySelector<HTMLInputElement>('#vol-music')!;
const outMusic = document.querySelector<HTMLOutputElement>('#out-music')!;
const tState = document.querySelector<HTMLElement>('#t-state')!;
const tLoaded = document.querySelector<HTMLElement>('#t-loaded')!;
const tVoices = document.querySelector<HTMLElement>('#t-voices')!;
const tProp = document.querySelector<HTMLElement>('#t-prop')!;
const tierStrip = document.querySelector<HTMLElement>('#tier-strip')!;
const proposalList = document.querySelector<HTMLElement>('#proposal-list')!;
const bgmLayerBtns = [...document.querySelectorAll<HTMLButtonElement>('#bgm-layers button[data-layer]')];
const btnBgmAll = document.querySelector<HTMLButtonElement>('#btn-bgm-all')!;
const btnBgmOff = document.querySelector<HTMLButtonElement>('#btn-bgm-off')!;
const btnBgmMuffle = document.querySelector<HTMLButtonElement>('#btn-bgm-muffle')!;
const btnBgmDuck = document.querySelector<HTMLButtonElement>('#btn-bgm-duck')!;
const sfxRoot = document.querySelector<HTMLElement>('#sfx-root')!;
const waveCanvas = document.querySelector<HTMLCanvasElement>('#wave-canvas')!;
const mLabel = document.querySelector<HTMLElement>('#m-label')!;
const mDur = document.querySelector<HTMLElement>('#m-dur')!;
const mPeak = document.querySelector<HTMLElement>('#m-peak')!;

let selectedTier: Tier = 4;
let muted = false;
let muffled = false;
let holeHumOn = false;
let holeEatStep = 0;
let finaleEatStep = 0;
const manualLayers: [boolean, boolean, boolean, boolean] = [false, false, false, false];
const activeTimers: number[] = [];

function clearTimers(): void {
  while (activeTimers.length > 0) {
    window.clearTimeout(activeTimers.pop());
  }
}

async function ensureReady(): Promise<void> {
  sound.unlock();
  await engine.preloadAll();
  updateTelemetry();
}

function updateTelemetry(): void {
  const info = inspectArcadeSound(sound);
  if (!info) return;
  const st = info.state === 'running' ? '稼働' : info.state === 'suspended' ? '停止' : '待機';
  tState.textContent = `${st} (${info.format.toUpperCase()})`;
  tLoaded.textContent = `${info.loaded}/${ALL_ARCADE_STEMS.length}`;
  tVoices.textContent = String(info.voices);
  tProp.textContent = info.proposal.toUpperCase();
}

function drawSlotWaveform(slotId: ArcadeSoundSlotId, customLabel?: string): void {
  const spec = ARCADE_SLOT_MAP[slotId];
  mLabel.textContent = customLabel ?? spec?.label ?? slotId;
  const stem = spec?.stems[0];
  const buf = stem ? engine.getDecodedBuffer(stem) : null;
  const ctx = waveCanvas.getContext('2d');
  if (!ctx) return;

  const w = waveCanvas.width;
  const h = waveCanvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(236, 235, 230, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  if (!buf) {
    mDur.textContent = '読込中';
    mPeak.textContent = '—';
    return;
  }

  const ch = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < ch.length; i++) {
    const v = Math.abs(ch[i]!);
    if (v > peak) peak = v;
  }
  const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -99;
  mDur.textContent = `${buf.duration.toFixed(2)}s`;
  mPeak.textContent = `${peakDb.toFixed(1)} dBFS`;

  ctx.strokeStyle = '#fff1d0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const stride = Math.max(1, Math.floor(ch.length / w));
  for (let x = 0; x < w; x++) {
    const idx = Math.min(ch.length - 1, x * stride);
    let maxV = 0;
    for (let j = 0; j < stride && idx + j < ch.length; j++) {
      const v = ch[idx + j]!;
      if (Math.abs(v) > Math.abs(maxV)) maxV = v;
    }
    const y = h / 2 - maxV * (h * 0.44);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ─── Tier 選択行 ───
for (let t = 0; t <= 8; t++) {
  const tier = t as Tier;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tier-btn';
  btn.setAttribute('aria-pressed', String(tier === selectedTier));
  btn.innerHTML = `<span class="tier-dot" style="background:${TIER_COLORS[t]}"></span>T${t}`;
  btn.addEventListener('click', () => {
    selectedTier = tier;
    for (const el of tierStrip.querySelectorAll<HTMLButtonElement>('.tier-btn')) {
      el.setAttribute('aria-pressed', String(el === btn));
    }
  });
  tierStrip.appendChild(btn);
}

// ─── 合体音 3 案 UI ───
const proposalBlocks = new Map<MergeProposal, HTMLElement>();

function syncSelectedProposalUi(prop: MergeProposal): void {
  engine.setMergeProposal(prop);
  for (const [id, block] of proposalBlocks) {
    const active = id === prop;
    block.classList.toggle('is-selected', active);
    const badge = block.querySelector<HTMLElement>('.proposal-badge');
    if (badge) badge.textContent = active ? '選択中 (?merge=' + id + ')' : '';
    const pickBtn = block.querySelector<HTMLButtonElement>('.proposal-pick-btn');
    if (pickBtn) pickBtn.setAttribute('aria-pressed', String(active));
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('merge', prop);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore
  }
  updateTelemetry();
}

for (const info of MERGE_PROPOSALS) {
  const block = document.createElement('div');
  block.className = 'proposal-block';
  block.innerHTML = `
    <div class="proposal-head">
      <h3 class="proposal-title">${info.name}</h3>
      <span class="proposal-badge"></span>
    </div>
    <p class="proposal-tag">${info.tagline}</p>
    <p class="proposal-mat">${info.materials}</p>
    <div class="proposal-actions">
      <button type="button" data-act="single" class="btn-primary">1 発</button>
      <button type="button" data-act="chain8" class="btn-primary">8 連鎖</button>
      <button type="button" data-act="rapid8">連射 (8回/秒)</button>
      <button type="button" data-act="grand">大連鎖＋ドン</button>
    </div>
    <div class="proposal-chain-row" aria-label="${info.shortName} 1〜8連鎖個別"></div>
    <button type="button" class="proposal-pick-btn">この案を既定にする（?merge=${info.id}）</button>
  `;

  const chainRow = block.querySelector<HTMLElement>('.proposal-chain-row')!;
  for (let c = 1; c <= 8; c++) {
    const cb = document.createElement('button');
    cb.type = 'button';
    cb.textContent = String(c);
    cb.title = `${info.shortName} ${c}連鎖`;
    cb.addEventListener('click', async () => {
      await ensureReady();
      engine.playMerge(c, selectedTier, { proposal: info.id, bypassCooldown: true });
      drawSlotWaveform(mergeSlotId(info.id, c), `${info.shortName} ${c}連鎖 (T${selectedTier})`);
      updateTelemetry();
    });
    chainRow.appendChild(cb);
  }

  block.querySelector<HTMLButtonElement>('[data-act="single"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    engine.playMerge(1, selectedTier, { proposal: info.id, bypassCooldown: true });
    drawSlotWaveform(mergeSlotId(info.id, 1), `${info.shortName} 1発 (T${selectedTier})`);
    updateTelemetry();
  });

  block.querySelector<HTMLButtonElement>('[data-act="chain8"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    for (let c = 1; c <= 8; c++) {
      const id = window.setTimeout(() => {
        const tier = Math.min(8, Math.max(selectedTier, c - 1)) as Tier;
        engine.playMerge(c, tier, { proposal: info.id, bypassCooldown: true });
        drawSlotWaveform(mergeSlotId(info.id, c), `${info.shortName} ${c}連鎖`);
        updateTelemetry();
      }, (c - 1) * 240);
      activeTimers.push(id);
    }
  });

  block.querySelector<HTMLButtonElement>('[data-act="rapid8"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    // 毎秒 8 回 × 2 秒 = 16 発（125ms 間隔）
    for (let k = 0; k < 16; k++) {
      const id = window.setTimeout(() => {
        const c = (k % 4) + 1;
        const tier = (k % 5 === 4 ? 5 : 1) as Tier;
        engine.playMerge(c, tier, { proposal: info.id, bypassCooldown: true });
        if (k === 0) drawSlotWaveform(mergeSlotId(info.id, 1), `${info.shortName} 毎秒8回連射`);
        updateTelemetry();
      }, k * 125);
      activeTimers.push(id);
    }
  });

  block.querySelector<HTMLButtonElement>('[data-act="grand"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    for (let c = 1; c <= 8; c++) {
      const id = window.setTimeout(() => {
        const tier = Math.min(8, 2 + c) as Tier;
        engine.playMerge(c, tier, { proposal: info.id, bypassCooldown: true });
        drawSlotWaveform(mergeSlotId(info.id, c), `${info.shortName} 大連鎖 ${c}段`);
        updateTelemetry();
      }, (c - 1) * 135);
      activeTimers.push(id);
    }
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('chain_end', { bypassCooldown: true });
        updateTelemetry();
      }, 8 * 135 + 40),
    );
  });

  block.querySelector<HTMLButtonElement>('.proposal-pick-btn')!.addEventListener('click', async () => {
    await ensureReady();
    syncSelectedProposalUi(info.id);
    engine.playMerge(3, selectedTier, { proposal: info.id, bypassCooldown: true });
  });

  proposalBlocks.set(info.id, block);
  proposalList.appendChild(block);
}

syncSelectedProposalUi(engine.getMergeProposal());

// ─── BGM 4 層操作 ───
function syncBgmButtons(): void {
  bgmLayerBtns.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(manualLayers[i]));
  });
  btnBgmMuffle.setAttribute('aria-pressed', String(muffled));
  updateTelemetry();
}

bgmLayerBtns.forEach((btn) => {
  const idx = Number(btn.dataset.layer);
  btn.addEventListener('click', async () => {
    await ensureReady();
    manualLayers[idx] = !manualLayers[idx];
    engine.setManualBgmLayers(manualLayers);
    drawSlotWaveform(`bgm_l${idx + 1}` as ArcadeSoundSlotId);
    syncBgmButtons();
  });
});

btnBgmAll.addEventListener('click', async () => {
  await ensureReady();
  manualLayers[0] = true;
  manualLayers[1] = true;
  manualLayers[2] = true;
  manualLayers[3] = true;
  engine.setManualBgmLayers(manualLayers);
  drawSlotWaveform('bgm_l4', 'BGM 全 4 層同時再生');
  syncBgmButtons();
});

btnBgmOff.addEventListener('click', () => {
  manualLayers[0] = false;
  manualLayers[1] = false;
  manualLayers[2] = false;
  manualLayers[3] = false;
  engine.setManualBgmLayers(manualLayers);
  syncBgmButtons();
});

btnBgmMuffle.addEventListener('click', async () => {
  await ensureReady();
  muffled = !muffled;
  engine.setBgmMuffled(muffled);
  syncBgmButtons();
});

btnBgmDuck.addEventListener('click', async () => {
  await ensureReady();
  if (!manualLayers.some(Boolean)) {
    manualLayers[0] = true;
    manualLayers[1] = true;
    manualLayers[2] = true;
    engine.setManualBgmLayers(manualLayers);
  }
  engine.playSlot('slam_cast', { bypassCooldown: true });
  drawSlotWaveform('slam_cast', '大技（BGM 一瞬ダッキング）');
  syncBgmButtons();
});

// ─── その他の全効果音 ───
const SFX_SECTIONS: readonly {
  title: string;
  items: readonly { id: ArcadeSoundSlotId; label: string; custom?: () => Promise<void> }[];
}[] = [
  {
    title: '射出・着地・武器',
    items: [
      { id: 'shot_hand', label: '撃つ（手・軽快）' },
      { id: 'shot_auto', label: '自動発射（さらに小）' },
      { id: 'land', label: '着地' },
      { id: 'laser_sizzle', label: '回転光線（焼ける）' },
      { id: 'missile_launch', label: '追尾弾・発射' },
      { id: 'explosion', label: '追尾弾・爆発' },
      { id: 'magnet_pull', label: '重力磁石' },
      { id: 'comet_hit', label: '虹の彗星' },
      { id: 'merge_sub', label: '大星の下支えドン' },
    ],
  },
  {
    title: 'ブラックホール',
    items: [
      { id: 'hole_open', label: '穴・開く' },
      {
        id: 'hole_eat',
        label: '穴・吸う（連打で上昇）',
        custom: async () => {
          await ensureReady();
          holeEatStep = (holeEatStep + 1) % 14;
          const st = Math.min(12, holeEatStep * 0.85);
          engine.playSlot('hole_eat', { playbackRate: semitonesToRate(st, 0, 12), bypassCooldown: true });
          drawSlotWaveform('hole_eat', `穴・吸う (${holeEatStep + 1}個目)`);
        },
      },
      { id: 'hole_mash', label: '穴・連打' },
      { id: 'hole_collapse', label: '穴・ため (0.3s)' },
      { id: 'hole_burst', label: '穴・大爆発' },
      {
        id: 'hole_hum',
        label: '穴・うなり ON/OFF',
        custom: async () => {
          await ensureReady();
          holeHumOn = !holeHumOn;
          engine.setHoleHumPreview(holeHumOn, 0.55);
          drawSlotWaveform('hole_hum', holeHumOn ? '穴・うなり ON' : '穴・うなり OFF');
        },
      },
    ],
  },
  {
    title: '大技・山場・カード・進化',
    items: [
      { id: 'slam_ready', label: '大技・満タン' },
      { id: 'slam_cast', label: '大技・ためと炸裂' },
      { id: 'supernova', label: '超新星' },
      { id: 'overdrive', label: '暴走（熱100）' },
      { id: 'chain_end', label: '大連鎖締め' },
      { id: 'gauge_ready', label: 'ゲージ満タン' },
      { id: 'card_offer', label: 'カードが出る' },
      { id: 'card_pick', label: 'カードを選ぶ' },
      { id: 'evolve', label: '進化（金カード）' },
    ],
  },
  {
    title: '危険・時間・締め・結果・UI',
    items: [
      { id: 'over_limit_start', label: '限界超過（スマホ可聴）' },
      { id: 'over_limit_end', label: '限界回復' },
      { id: 'danger_pulse', label: '危険パルス（1〜2.5kHz）' },
      { id: 'last_ten', label: '残り 10 秒' },
      { id: 'countdown_tick', label: 'カウント刻み' },
      { id: 'finale_start', label: '締め・開始' },
      {
        id: 'finale_eat',
        label: '締め・1個ずつ上昇',
        custom: async () => {
          await ensureReady();
          const st = pentatonicStepSemitones(finaleEatStep % 7);
          finaleEatStep += 1;
          engine.playSlot('finale_eat', { playbackRate: semitonesToRate(st, 0, 14), bypassCooldown: true });
          drawSlotWaveform('finale_eat', `締め ${finaleEatStep}個目 (+${st}st)`);
        },
      },
      { id: 'game_over', label: '結果ファンファーレ' },
      { id: 'ui_button', label: 'UI ボタン' },
      { id: 'ui_hover', label: 'UI ホバー' },
      { id: 'ui_start', label: 'UI ゲーム開始' },
    ],
  },
];

for (const sec of SFX_SECTIONS) {
  const wrap = document.createElement('div');
  wrap.className = 'sfx-group';
  const h = document.createElement('h3');
  h.textContent = sec.title;
  wrap.appendChild(h);

  const grid = document.createElement('div');
  grid.className = 'sfx-grid';
  for (const item of sec.items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = item.label;
    b.addEventListener('click', async () => {
      if (item.custom) {
        await item.custom();
        if (item.id === 'hole_hum') b.setAttribute('aria-pressed', String(holeHumOn));
      } else {
        await ensureReady();
        engine.playSlot(item.id, { bypassCooldown: true });
        drawSlotWaveform(item.id, item.label);
      }
      updateTelemetry();
    });
    grid.appendChild(b);
  }
  wrap.appendChild(grid);
  sfxRoot.appendChild(wrap);
}

// ─── 全体コントロール ───
volMaster.addEventListener('input', () => {
  const m = Number(volMaster.value);
  outMaster.textContent = `${m}%`;
  sound.setVolume(m / 100, Number(volMusic.value) / 100);
});
volMusic.addEventListener('input', () => {
  const mu = Number(volMusic.value);
  outMusic.textContent = `${mu}%`;
  sound.setVolume(Number(volMaster.value) / 100, mu / 100);
});
btnMute.addEventListener('click', () => {
  muted = !muted;
  sound.setMuted(muted);
  btnMute.setAttribute('aria-pressed', String(muted));
  btnMute.textContent = muted ? '消音 ON' : '消音 OFF';
  updateTelemetry();
});
btnStop.addEventListener('click', () => {
  clearTimers();
  holeHumOn = false;
  manualLayers[0] = false;
  manualLayers[1] = false;
  manualLayers[2] = false;
  manualLayers[3] = false;
  engine.stopAllPreview();
  syncBgmButtons();
  updateTelemetry();
});

// 起動直後に裏先読み＋定期テレメトリ更新
engine.prefetchAllRaw();
updateTelemetry();
window.setInterval(updateTelemetry, 500);
