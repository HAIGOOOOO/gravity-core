import type { Tier } from '../contracts/game';
import { createAudioManager, getSampleEngine, inspectAudio } from '../audio';
import { createLaunchPreview } from '../audio/launch-preview';
import {
  ALL_STEMS,
  SOUND_SLOTS,
  SOUND_SLOT_MAP,
  type SoundGroup,
  type SoundSlotId,
  type SoundSlotSpec,
} from '../audio/sample-catalog';
import { tierWeightProfile } from '../audio/sample-engine';
import { AUDIO } from '../audio/tuning';

const TIER_COLORS: readonly string[] = [
  '#ff5a3c', '#ff8a45', '#ffb35c', '#ffd88a', '#fff1d0',
  '#f2f4ff', '#cfdcff', '#a9c2ff', '#8fb0ff',
];

const GROUP_LABELS: Record<SoundGroup, string> = {
  merge: '合体・超新星',
  basic: '基本操作（控えめ）',
  special: '特殊天体',
  core: '重力崩壊コア・パルス',
  status: '限界・警告・終了',
  ui: '画面・記録',
};

const GROUP_ORDER: readonly SoundGroup[] = ['merge', 'basic', 'special', 'core', 'status', 'ui'];

const audio = createAudioManager();
const engine = getSampleEngine(audio)!;

const btnSfx = document.querySelector<HTMLButtonElement>('#btn-sfx')!;
const volumeInput = document.querySelector<HTMLInputElement>('#volume')!;
const volumeOut = document.querySelector<HTMLOutputElement>('#volume-out')!;
const btnPause = document.querySelector<HTMLButtonElement>('#btn-pause')!;
const btnCritical = document.querySelector<HTMLButtonElement>('#btn-critical')!;
const btnStop = document.querySelector<HTMLButtonElement>('#btn-stop')!;
const tState = document.querySelector<HTMLElement>('#t-state')!;
const tLoaded = document.querySelector<HTMLElement>('#t-loaded')!;
const tVoices = document.querySelector<HTMLElement>('#t-voices')!;
const tierRow = document.querySelector<HTMLElement>('#tier-row')!;
const groupsRoot = document.querySelector<HTMLElement>('#groups-root')!;
const waveCanvas = document.querySelector<HTMLCanvasElement>('#wave-canvas')!;
const waveTitle = document.querySelector<HTMLElement>('#wave-title')!;
const mDur = document.querySelector<HTMLElement>('#m-dur')!;
const mPeak = document.querySelector<HTMLElement>('#m-peak')!;
const mRms = document.querySelector<HTMLElement>('#m-rms')!;
const mRate = document.querySelector<HTMLElement>('#m-rate')!;
const liveBoard = document.querySelector<HTMLCanvasElement>('#live-board')!;
const liveLog = document.querySelector<HTMLElement>('#live-log')!;

const livePreview = createLaunchPreview(liveBoard, liveLog, () => Number(volumeInput.value));

let sfxOn = true;
let paused = false;
let criticalOn = false;
let selectedTier: Tier = 2;
const seqTimers: number[] = [];
const rowElements = new Map<SoundSlotId, HTMLElement>();

function clearSeqTimers(): void {
  while (seqTimers.length > 0) {
    window.clearTimeout(seqTimers.pop());
  }
}

async function ensureReady(): Promise<void> {
  audio.unlock();
  if (paused) {
    paused = false;
    btnPause.setAttribute('aria-pressed', 'false');
    btnPause.textContent = '一時停止';
    audio.resume();
  }
  await engine.preloadAll();
  updateTelemetry();
}

function updateTelemetry(): void {
  const info = inspectAudio(audio);
  const stateLabel =
    info.state === 'running' ? '稼働' : info.state === 'suspended' ? '一時停止' : '待機';
  tState.textContent = `${stateLabel} (${info.format.toUpperCase()})`;
  tLoaded.textContent = `${info.loaded}/${ALL_STEMS.length}`;
  tVoices.textContent = String(info.voices);
}

function drawWaveform(buffer: AudioBuffer | null, label: string, rate: number): void {
  waveTitle.textContent = label;
  mRate.textContent = `${rate.toFixed(2)}x`;
  const ctx = waveCanvas.getContext('2d')!;
  const w = waveCanvas.width;
  const h = waveCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // 中央の基準線
  ctx.strokeStyle = 'rgba(236, 235, 230, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  if (!buffer) {
    mDur.textContent = '読込中';
    mPeak.textContent = '—';
    mRms.textContent = '—';
    return;
  }

  const data = buffer.getChannelData(0);
  let peak = 0;
  let energy = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]!);
    if (v > peak) peak = v;
    energy += data[i]! * data[i]!;
  }
  const rms = Math.sqrt(energy / Math.max(1, data.length));
  const pkDb = 20 * Math.log10(Math.max(1e-6, peak));
  const rmsDb = 20 * Math.log10(Math.max(1e-6, rms));

  mDur.textContent = `${(buffer.duration / rate).toFixed(2)} s`;
  mPeak.textContent = `${pkDb.toFixed(1)} dBFS`;
  mRms.textContent = `${rmsDb.toFixed(1)} dBFS`;

  // 点と縦線で描く計器スタイル波形
  const cols = Math.floor(w / 3);
  const step = Math.max(1, Math.floor(data.length / cols));
  ctx.fillStyle = '#fff1d0';
  for (let c = 0; c < cols; c++) {
    let hi = 0;
    const base = c * step;
    for (let j = 0; j < step && base + j < data.length; j++) {
      const v = Math.abs(data[base + j]!);
      if (v > hi) hi = v;
    }
    const bar = Math.max(1, Math.round(hi * (h * 0.44)));
    const x = c * 3 + 1;
    ctx.fillRect(x, h / 2 - bar, 1.5, bar * 2);
  }
}

function highlightRow(slotId: SoundSlotId, ms = 420): void {
  const row = rowElements.get(slotId);
  if (!row) return;
  row.classList.add('active');
  window.setTimeout(() => row.classList.remove('active'), ms);
}

async function triggerSlot(slotId: SoundSlotId, takeIndex?: number): Promise<void> {
  await ensureReady();
  const spec = SOUND_SLOT_MAP[slotId];
  let rate = 1.0;
  let gainScale = 1.0;
  if (slotId.startsWith('merge_c')) {
    const w = tierWeightProfile(selectedTier, 'merge');
    rate = w.rate;
    gainScale = w.gainScale;
  } else if (slotId === 'launch' || slotId === 'land') {
    const w = tierWeightProfile(selectedTier, slotId);
    rate = w.rate;
    gainScale = w.gainScale;
  }
  const played = engine.playSlot(slotId, {
    playbackRate: rate,
    gain: gainScale,
    takeIndex,
    bypassRateLimit: true,
  });
  const stem = spec.stems[takeIndex !== undefined ? takeIndex % spec.stems.length : 0]!;
  drawWaveform(engine.getLoadedBuffer(stem), `${spec.label} (${stem})`, rate);
  if (played) highlightRow(slotId);
  updateTelemetry();
}

// Tier 0〜8 ボタン群（星温度色の丸い点つき）
for (let t = 0; t <= 8; t++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tier-btn';
  btn.setAttribute('aria-pressed', String(t === selectedTier));
  const dot = document.createElement('span');
  dot.className = 'tier-dot';
  dot.style.background = TIER_COLORS[t]!;
  btn.append(dot, `T${t}`);
  btn.addEventListener('click', () => {
    selectedTier = t as Tier;
    tierRow.querySelectorAll<HTMLButtonElement>('.tier-btn').forEach((b, idx) => {
      b.setAttribute('aria-pressed', String(idx === selectedTier));
    });
    void triggerSlot('merge_c1');
  });
  tierRow.append(btn);
}

// カテゴリ別の全 24 音リストを構築
for (const group of GROUP_ORDER) {
  const slots: SoundSlotSpec[] = SOUND_SLOTS.filter((s) => s.group === group);
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = GROUP_LABELS[group];
  const count = document.createElement('span');
  count.className = 'meta';
  count.textContent = `${slots.length} 種`;
  heading.append(count);
  section.append(heading);

  for (const slot of slots) {
    const row = document.createElement('div');
    row.className = 'slot-row';
    rowElements.set(slot.id, row);

    const dot = document.createElement('span');
    dot.className = 'slot-dot';

    const info = document.createElement('div');
    info.className = 'slot-info';
    const title = document.createElement('div');
    title.className = 'slot-title';
    const nameEl = document.createElement('span');
    nameEl.textContent = slot.label;
    const idEl = document.createElement('span');
    idEl.className = 'slot-id';
    idEl.textContent = slot.id;
    title.append(nameEl, idEl);

    const desc = document.createElement('p');
    desc.className = 'slot-desc';
    desc.textContent = slot.summary;
    info.append(title, desc);

    const btns = document.createElement('div');
    btns.className = 'slot-btns';

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.textContent = '鳴らす';
    mainBtn.addEventListener('click', () => void triggerSlot(slot.id));
    btns.append(mainBtn);

    if (slot.stems.length > 1) {
      slot.stems.forEach((_, idx) => {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.textContent = String.fromCharCode(65 + idx);
        tb.title = `${slot.label} テイク ${String.fromCharCode(65 + idx)}`;
        tb.addEventListener('click', () => void triggerSlot(slot.id, idx));
        btns.append(tb);
      });
    }

    row.append(dot, info, btns);
    section.append(row);
  }
  groupsRoot.append(section);
}

// コントロールのイベント接続
btnSfx.addEventListener('click', () => {
  sfxOn = !sfxOn;
  btnSfx.setAttribute('aria-pressed', String(sfxOn));
  btnSfx.textContent = sfxOn ? '効果音 ON' : '効果音 OFF';
  audio.setSettings({ sfx: sfxOn, volume: Number(volumeInput.value) });
  updateTelemetry();
});

volumeInput.addEventListener('input', () => {
  const v = Number(volumeInput.value);
  volumeOut.textContent = `${v}%`;
  audio.setSettings({ sfx: sfxOn, volume: v });
  livePreview.setVolume();
  updateTelemetry();
});

btnPause.addEventListener('click', () => {
  paused = !paused;
  btnPause.setAttribute('aria-pressed', String(paused));
  btnPause.textContent = paused ? '再開' : '一時停止';
  if (paused) {
    clearSeqTimers();
    audio.suspend();
  } else {
    audio.resume();
  }
  updateTelemetry();
});

btnCritical.addEventListener('click', async () => {
  await ensureReady();
  criticalOn = !criticalOn;
  btnCritical.setAttribute('aria-pressed', String(criticalOn));
  audio.setCritical(criticalOn);
  if (criticalOn) {
    drawWaveform(engine.getLoadedBuffer('critical'), '熱量が危ない（臨界心拍）', 1.0);
  }
  updateTelemetry();
});

btnStop.addEventListener('click', () => {
  clearSeqTimers();
  livePreview.stop();
  criticalOn = false;
  btnCritical.setAttribute('aria-pressed', 'false');
  audio.setCritical(false);
  engine.stopAll();
  updateTelemetry();
});

document.querySelector<HTMLButtonElement>('#btn-chain-seq')!.addEventListener('click', async () => {
  await ensureReady();
  clearSeqTimers();
  const offsets = [0, 360, 690, 990, 1270];
  const slots: SoundSlotId[] = ['merge_c1', 'merge_c2', 'merge_c3', 'merge_c4', 'merge_c5'];
  const w = tierWeightProfile(selectedTier, 'merge');
  offsets.forEach((ms, idx) => {
    const id = window.setTimeout(() => {
      const slot = slots[idx]!;
      engine.playSlot(slot, { playbackRate: w.rate, gain: w.gainScale, bypassRateLimit: true });
      drawWaveform(engine.getLoadedBuffer(SOUND_SLOT_MAP[slot].stems[0]!), `${SOUND_SLOT_MAP[slot].label} (T${selectedTier})`, w.rate);
      highlightRow(slot);
      updateTelemetry();
    }, ms);
    seqTimers.push(id);
  });
});

document.querySelector<HTMLButtonElement>('#btn-rr-test')!.addEventListener('click', async () => {
  await ensureReady();
  clearSeqTimers();
  const w = tierWeightProfile(selectedTier, 'merge');
  [0, 440, 880].forEach((ms, idx) => {
    const id = window.setTimeout(() => {
      engine.playSlot('merge_c1', { takeIndex: idx, playbackRate: w.rate, gain: w.gainScale, bypassRateLimit: true });
      const stem = SOUND_SLOT_MAP.merge_c1.stems[idx]!;
      drawWaveform(engine.getLoadedBuffer(stem), `合体 1連鎖 テイク ${String.fromCharCode(65 + idx)}`, w.rate);
      highlightRow('merge_c1');
      updateTelemetry();
    }, ms);
    seqTimers.push(id);
  });
});

document.querySelector<HTMLButtonElement>('#btn-nova-demo')!.addEventListener('click', async () => {
  await ensureReady();
  clearSeqTimers();
  engine.stopAll(0.02);
  engine.playSlot('supernova', { delay: AUDIO.novaSilence, bypassRateLimit: true });
  drawWaveform(engine.getLoadedBuffer('supernova'), '超新星（0.15s の間の後に発音）', 1.0);
  highlightRow('supernova', 1600);
  updateTelemetry();
});

document.querySelector<HTMLButtonElement>('#btn-live-one')!.addEventListener('click', () => {
  liveBoard.hidden = false;
  livePreview.start(1);
});

document.querySelector<HTMLButtonElement>('#btn-live-three')!.addEventListener('click', () => {
  liveBoard.hidden = false;
  livePreview.start(3);
});

// 初期表示の基準線描画と定期ステータス更新
drawWaveform(null, 'ボタンで音を鳴らすと波形を表示', 1.0);
audio.setSettings({ sfx: true, volume: 70 });
updateTelemetry();
window.setInterval(updateTelemetry, 400);
