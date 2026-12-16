import {
  AUDIO_SLOTS,
  type AudioSlot,
  type FallbackMode,
} from '../audio/manifest';
import { selectMergeVoice } from '../audio/pentatonic';
import {
  createSampleEngine,
  runOfflineAudit,
  type AuditReport,
  type SampleEngine,
  type SlotSourceKind,
  type SlotStatus,
  type TriggerResult,
} from '../audio/sampler';
import { AUDIO } from '../audio/tuning';

type GroupDef = Readonly<{
  id: string;
  title: string;
  slots: readonly AudioSlot[];
  hasChain?: boolean;
}>;

const SLOT_GROUPS: readonly GroupDef[] = [
  { id: 'basic', title: 'BASIC', slots: ['launch', 'land'] },
  { id: 'merge', title: 'MERGE / CHAIN', slots: ['merge_low', 'merge_mid', 'merge_high'], hasChain: true },
  {
    id: 'special',
    title: 'SPECIAL',
    slots: ['supernova', 'bh_open', 'bh_swallow', 'bh_close', 'comet', 'pulsar_ignite', 'pulsar_pulse'],
  },
  { id: 'core', title: 'CORE PULSE', slots: ['core_ready', 'core_activate', 'core_resonance'] },
  { id: 'system', title: 'SYSTEM', slots: ['ui_click', 'ui_best', 'overheat'] },
];

// DESIGN.md §4 star temperature palette (cool Tier 8 -> hot Tier 0)
const STAR_COOL_TO_HOT: readonly string[] = [
  '#8fb0ff',
  '#a9c2ff',
  '#cfdcff',
  '#f2f4ff',
  '#fff1d0',
  '#ffd88a',
  '#ffb35c',
  '#ff8a45',
  '#ff5a3c',
];

// DESIGN.md §5 discrete 5-step brightness levels
const BRIGHTNESS_LEVELS: readonly number[] = [0.07, 0.25, 0.5, 0.8, 1.0];
const BASE_DOT_COLOR = 'rgba(200, 210, 235, 0.07)';
const HAIRLINE_COLOR = 'rgba(236, 235, 230, 0.07)';
const CHAIN_STEPS = 5;
const CHAIN_INTERVAL_MS = 175;
const REDUCED_FRAME_MS = 160;

type SlotDom = Readonly<{
  row: HTMLElement;
  triggerBtn: HTMLButtonElement;
  statusDot: HTMLSpanElement;
  hitDot: HTMLSpanElement;
  statusTag: HTMLSpanElement;
  customName: HTMLSpanElement;
  clearBtn: HTMLButtonElement;
  loadBtn: HTMLButtonElement;
  fileInput: HTMLInputElement;
}>;

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing required element: ${selector}`);
  return el;
}

function quantizeBrightness(value: number): number {
  if (value <= 0.12) return BRIGHTNESS_LEVELS[0];
  if (value <= 0.34) return BRIGHTNESS_LEVELS[1];
  if (value <= 0.60) return BRIGHTNESS_LEVELS[2];
  if (value <= 0.84) return BRIGHTNESS_LEVELS[3];
  return BRIGHTNESS_LEVELS[4];
}

function starColor(level01: number): string {
  const clamped = Math.min(1, Math.max(0, level01));
  const idx = Math.min(
    STAR_COOL_TO_HOT.length - 1,
    Math.floor(clamped * STAR_COOL_TO_HOT.length),
  );
  return STAR_COOL_TO_HOT[idx];
}

function dotRadiusFactor(brightness: number): number {
  if (brightness <= 0.07) return 0.18;
  if (brightness <= 0.25) return 0.28;
  if (brightness <= 0.5) return 0.38;
  return 0.46;
}

function formatSourceLabel(source: SlotSourceKind | 'silent'): string {
  switch (source) {
    case 'sample': return 'SAMPLE';
    case 'custom': return 'CUSTOM';
    case 'fallback': return 'FALLBACK';
    case 'silent': return 'SILENT';
  }
}

function isAcceptedAudioFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.wav') || lower.endsWith('.ogg')) return true;
  const type = file.type.toLowerCase();
  return type === 'audio/wav' || type === 'audio/x-wav' || type === 'audio/wave' || type === 'audio/ogg';
}

function initSoundLab(): void {
  const volumeInput = requireEl<HTMLInputElement>('#volume');
  const volumeOutput = requireEl<HTMLOutputElement>('#volume-value');
  const muteBtn = requireEl<HTMLButtonElement>('#btn-mute');
  const muteDot = requireEl<HTMLSpanElement>('#dot-mute');
  const reducedBtn = requireEl<HTMLButtonElement>('#btn-reduced');
  const reducedDot = requireEl<HTMLSpanElement>('#dot-reduced');
  const fallbackBtn = requireEl<HTMLButtonElement>('#btn-fallback');
  const fallbackDot = requireEl<HTMLSpanElement>('#dot-fallback');
  const fallbackLabel = requireEl<HTMLSpanElement>('#fallback-mode-label');
  const stopBtn = requireEl<HTMLButtonElement>('#btn-stop');
  const auditBtn = requireEl<HTMLButtonElement>('#btn-audit');
  const auditBtnDot = requireEl<HTMLSpanElement>('#dot-audit');

  const auditStatusDot = requireEl<HTMLSpanElement>('#audit-status-dot');
  const auditStatusEl = requireEl<HTMLSpanElement>('#audit-status');
  const auditPeakEl = requireEl<HTMLSpanElement>('#audit-peak');
  const auditStressEl = requireEl<HTMLSpanElement>('#audit-stress');
  const auditClipEl = requireEl<HTMLSpanElement>('#audit-clip');
  const auditDotsContainer = requireEl<HTMLDivElement>('#audit-dots');

  const vizCanvas = requireEl<HTMLCanvasElement>('#dot-viz');
  const telPeak = requireEl<HTMLSpanElement>('#tel-peak');
  const telVoices = requireEl<HTMLSpanElement>('#tel-voices');
  const telDuck = requireEl<HTMLSpanElement>('#tel-duck');
  const telSource = requireEl<HTMLSpanElement>('#tel-source');
  const telRate = requireEl<HTMLSpanElement>('#tel-rate');
  const telLast = requireEl<HTMLSpanElement>('#tel-last');
  const noticeEl = requireEl<HTMLSpanElement>('#lab-notice');
  const groupsRoot = requireEl<HTMLElement>('#slot-groups');

  const AudioCtxCtor = globalThis.AudioContext;
  if (typeof AudioCtxCtor !== 'function') {
    noticeEl.textContent = 'WEB AUDIO UNAVAILABLE';
    return;
  }

  const audioCtx = new AudioCtxCtor();
  const engine: SampleEngine = createSampleEngine(audioCtx, {
    enableAnalyser: true,
    autoPreload: true,
  });

  const customAuditBuffers = new Map<AudioSlot, AudioBuffer>();
  const slotDomMap = new Map<AudioSlot, SlotDom>();
  const auditDotMap = new Map<AudioSlot, HTMLSpanElement>();
  const hitTimers = new Map<AudioSlot, number>();
  let chainTimers: number[] = [];
  let chainStepDots: HTMLSpanElement[] = [];

  let muted = false;
  let reducedMotion =
    typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  let fallbackMode: FallbackMode = engine.getFallbackMode();
  let noticeTimer = 0;

  function setNotice(message: string): void {
    noticeEl.textContent = message;
    if (noticeTimer) window.clearTimeout(noticeTimer);
    if (message.length > 0) {
      noticeTimer = window.setTimeout(() => {
        noticeEl.textContent = '';
        noticeTimer = 0;
      }, 3600);
    }
  }

  async function ensureUnlocked(): Promise<void> {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
  }

  function clearChainSequence(): void {
    for (const id of chainTimers) window.clearTimeout(id);
    chainTimers = [];
    for (const dot of chainStepDots) dot.classList.remove('active');
  }

  function flashSlotHit(slot: AudioSlot): void {
    const dom = slotDomMap.get(slot);
    if (!dom) return;
    const prev = hitTimers.get(slot);
    if (prev !== undefined) window.clearTimeout(prev);

    dom.hitDot.classList.add('flash');
    dom.triggerBtn.classList.add('hit');
    const timer = window.setTimeout(() => {
      dom.hitDot.classList.remove('flash');
      dom.triggerBtn.classList.remove('hit');
      hitTimers.delete(slot);
    }, reducedMotion ? 120 : 220);
    hitTimers.set(slot, timer);
  }

  function updateTriggerTelemetry(result: TriggerResult): void {
    telSource.textContent = formatSourceLabel(result.source);
    telSource.classList.remove('pass', 'fail');
    if (result.source === 'sample') telSource.classList.add('pass');
    else if (result.source === 'silent') telSource.classList.add('fail');
    telRate.textContent = `${result.playbackRate.toFixed(2)}×`;
    telLast.textContent = result.slot;
  }

  async function fireSlot(slot: AudioSlot, playbackRate?: number): Promise<void> {
    try {
      await ensureUnlocked();
      const result = engine.triggerSlot(
        slot,
        playbackRate !== undefined ? { playbackRate } : undefined,
      );
      updateTriggerTelemetry(result);
      if (result.played) flashSlotHit(slot);
    } catch {
      setNotice(`TRIGGER FAILED: ${slot}`);
    }
  }

  async function runChainSequence(): Promise<void> {
    try {
      await ensureUnlocked();
      clearChainSequence();
      for (let step = 1; step <= CHAIN_STEPS; step++) {
        const delay = (step - 1) * CHAIN_INTERVAL_MS;
        const timerId = window.setTimeout(() => {
          const selection = selectMergeVoice(2, step);
          const result = engine.triggerSlot(selection.slot, {
            playbackRate: selection.playbackRate,
          });
          updateTriggerTelemetry(result);
          if (result.played) flashSlotHit(selection.slot);

          chainStepDots.forEach((dot, idx) => {
            dot.classList.toggle('active', idx < step);
          });
        }, delay);
        chainTimers.push(timerId);
      }
      const endTimer = window.setTimeout(() => {
        for (const dot of chainStepDots) dot.classList.remove('active');
        chainTimers = [];
      }, CHAIN_STEPS * CHAIN_INTERVAL_MS + 260);
      chainTimers.push(endTimer);
    } catch {
      setNotice('CHAIN PLAYBACK FAILED');
    }
  }

  async function handleCustomFile(slot: AudioSlot, file: File): Promise<void> {
    if (!isAcceptedAudioFile(file)) {
      setNotice(`UNSUPPORTED FILE: ${file.name}`);
      return;
    }
    try {
      await ensureUnlocked();
      const raw = await file.arrayBuffer();
      const decodedForAudit = await audioCtx.decodeAudioData(raw.slice(0));
      await engine.loadCustomSample(slot, raw, file.name);
      customAuditBuffers.set(slot, decodedForAudit);
      setNotice('');
      await fireSlot(slot);
    } catch {
      setNotice(`DECODE FAILED: ${file.name}`);
    }
  }

  function applySlotStatus(status: SlotStatus): void {
    const dom = slotDomMap.get(status.id);
    if (!dom) return;

    dom.statusDot.className = 'dot';
    dom.statusTag.className = 'slot-tag';

    if (status.source === 'custom') {
      dom.statusDot.classList.add('dot-custom');
      dom.statusTag.classList.add('is-custom');
      dom.statusTag.textContent = 'CUSTOM';
      dom.customName.textContent = status.fileName ?? '';
      dom.customName.title = status.fileName ?? '';
      dom.customName.hidden = false;
      dom.clearBtn.hidden = false;
    } else if (status.source === 'sample') {
      dom.statusDot.classList.add('dot-sample');
      dom.statusTag.classList.add('is-sample');
      dom.statusTag.textContent = 'SAMPLE';
      dom.customName.textContent = '';
      dom.customName.title = '';
      dom.customName.hidden = true;
      dom.clearBtn.hidden = true;
    } else {
      dom.statusDot.classList.add('dot-hollow');
      dom.statusTag.textContent = fallbackMode === 'mute' ? 'SILENT' : 'FALLBACK';
      dom.customName.textContent = '';
      dom.customName.title = '';
      dom.customName.hidden = true;
      dom.clearBtn.hidden = true;
    }
  }

  function syncAllSlotStatuses(): void {
    for (const status of engine.getSlotStatuses()) {
      applySlotStatus(status);
    }
  }

  function syncControlVisuals(): void {
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteDot.className = muted ? 'dot dot-alert' : 'dot';

    reducedBtn.setAttribute('aria-pressed', String(reducedMotion));
    reducedDot.className = reducedMotion ? 'dot dot-warm' : 'dot';
    engine.setReducedMotion(reducedMotion);

    const isSoft = fallbackMode !== 'mute';
    fallbackLabel.textContent = isSoft ? 'SOFT' : 'SILENT';
    fallbackDot.className = isSoft ? 'dot dot-sample' : 'dot dot-hollow';
  }

  function buildAuditDots(): void {
    auditDotsContainer.replaceChildren();
    for (const slot of AUDIO_SLOTS) {
      const dot = document.createElement('span');
      dot.className = 'audit-slot-dot';
      dot.title = `${slot}: IDLE`;
      auditDotsContainer.append(dot);
      auditDotMap.set(slot, dot);
    }
  }

  function renderAuditReport(report: AuditReport): void {
    auditStatusDot.className = report.passed ? 'dot dot-sample' : 'dot dot-alert';
    auditBtnDot.className = report.passed ? 'dot dot-sample' : 'dot dot-alert';
    auditStatusEl.textContent = report.passed ? 'PASS' : 'FAIL';
    auditStatusEl.className = report.passed ? 'metric-v pass' : 'metric-v fail';
    auditPeakEl.textContent = report.maxPeak.toFixed(3);
    auditStressEl.textContent = report.stressPeak.toFixed(3);
    auditClipEl.textContent = String(report.totalClipped);
    auditClipEl.className = report.totalClipped > 0 ? 'metric-v fail' : 'metric-v';

    for (const slotRes of report.slots) {
      const dot = auditDotMap.get(slotRes.slot);
      if (!dot) continue;
      dot.className = slotRes.passed ? 'audit-slot-dot pass' : 'audit-slot-dot fail';
      dot.title = `${slotRes.slot} (${slotRes.source.toUpperCase()}): peak ${slotRes.peak.toFixed(3)}, clip ${slotRes.clipped}`;
    }
  }

  function buildSlotGroups(): void {
    groupsRoot.replaceChildren();
    const statusById = new Map<AudioSlot, SlotStatus>(
      engine.getSlotStatuses().map((s) => [s.id, s]),
    );

    for (const group of SLOT_GROUPS) {
      const section = document.createElement('section');
      section.className = 'slot-group';
      section.dataset.group = group.id;

      const head = document.createElement('div');
      head.className = 'group-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'group-title-wrap';

      const heading = document.createElement('h2');
      heading.className = 'group-title';
      heading.textContent = group.title;

      const count = document.createElement('span');
      count.className = 'group-count';
      count.textContent = String(group.slots.length).padStart(2, '0');

      titleWrap.append(heading, count);
      head.append(titleWrap);

      if (group.hasChain) {
        const chainWrap = document.createElement('div');
        chainWrap.className = 'chain-control';

        const dotsWrap = document.createElement('span');
        dotsWrap.className = 'chain-dots';
        dotsWrap.setAttribute('aria-hidden', 'true');
        chainStepDots = [];
        for (let i = 0; i < CHAIN_STEPS; i++) {
          const stepDot = document.createElement('span');
          stepDot.className = 'chain-step-dot';
          dotsWrap.append(stepDot);
          chainStepDots.push(stepDot);
        }

        const chainBtn = document.createElement('button');
        chainBtn.id = 'btn-chain';
        chainBtn.type = 'button';
        chainBtn.textContent = 'CHAIN 1→5';
        chainBtn.addEventListener('click', () => {
          void runChainSequence();
        });

        chainWrap.append(dotsWrap, chainBtn);
        head.append(chainWrap);
      }

      const list = document.createElement('div');
      list.className = 'slot-list';

      for (const slotId of group.slots) {
        const status = statusById.get(slotId);
        const label = status?.label ?? slotId.toUpperCase();

        const row = document.createElement('div');
        row.className = 'slot-row';
        row.dataset.slot = slotId;

        const left = document.createElement('div');
        left.className = 'slot-left';

        const statusDot = document.createElement('span');
        statusDot.className = 'dot dot-hollow';
        statusDot.setAttribute('aria-hidden', 'true');

        const triggerBtn = document.createElement('button');
        triggerBtn.type = 'button';
        triggerBtn.className = 'slot-trigger';
        triggerBtn.setAttribute('aria-label', `Play ${label}`);

        const hitDot = document.createElement('span');
        hitDot.className = 'hit-dot';
        hitDot.setAttribute('aria-hidden', 'true');

        const nameEl = document.createElement('span');
        nameEl.className = 'slot-name';
        nameEl.textContent = label;

        const codeEl = document.createElement('span');
        codeEl.className = 'slot-code';
        codeEl.textContent = slotId;

        triggerBtn.append(hitDot, nameEl, codeEl);
        triggerBtn.addEventListener('click', () => {
          void fireSlot(slotId);
        });

        left.append(statusDot, triggerBtn);

        const right = document.createElement('div');
        right.className = 'slot-right';

        const statusTag = document.createElement('span');
        statusTag.className = 'slot-tag';
        statusTag.textContent = 'FALLBACK';

        const customName = document.createElement('span');
        customName.className = 'custom-name';
        customName.hidden = true;

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn-icon btn-clear';
        clearBtn.textContent = '×';
        clearBtn.title = `Reset ${label} custom sample`;
        clearBtn.setAttribute('aria-label', `Reset ${label} custom sample`);
        clearBtn.hidden = true;
        clearBtn.addEventListener('click', () => {
          customAuditBuffers.delete(slotId);
          engine.clearCustomSample(slotId);
        });

        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'btn-icon btn-load';
        loadBtn.textContent = '+';
        loadBtn.title = `Load .wav or .ogg for ${label}`;
        loadBtn.setAttribute('aria-label', `Load audio file for ${label}`);

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.className = 'slot-file-input';
        fileInput.accept = '.wav,.ogg,audio/wav,audio/ogg';
        fileInput.addEventListener('change', () => {
          const file = fileInput.files?.[0];
          fileInput.value = '';
          if (file) void handleCustomFile(slotId, file);
        });

        loadBtn.addEventListener('click', () => {
          fileInput.click();
        });

        // Drag-and-drop custom sample onto slot row
        row.addEventListener('dragover', (event) => {
          event.preventDefault();
          row.classList.add('drag-over');
        });
        row.addEventListener('dragleave', (event) => {
          if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return;
          row.classList.remove('drag-over');
        });
        row.addEventListener('drop', (event) => {
          event.preventDefault();
          row.classList.remove('drag-over');
          const file = event.dataTransfer?.files?.[0];
          if (file) void handleCustomFile(slotId, file);
        });

        right.append(statusTag, customName, clearBtn, loadBtn, fileInput);
        row.append(left, right);
        list.append(row);

        slotDomMap.set(slotId, {
          row,
          triggerBtn,
          statusDot,
          hitDot,
          statusTag,
          customName,
          clearBtn,
          loadBtn,
          fileInput,
        });
      }

      section.append(head, list);
      groupsRoot.append(section);
    }
  }

  // Control event listeners
  volumeInput.addEventListener('input', () => {
    const val = Number(volumeInput.value);
    volumeOutput.textContent = `${val}%`;
    engine.setVolume(val);
  });

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    engine.setMuted(muted);
    syncControlVisuals();
  });

  reducedBtn.addEventListener('click', () => {
    reducedMotion = !reducedMotion;
    syncControlVisuals();
  });

  fallbackBtn.addEventListener('click', () => {
    fallbackMode = fallbackMode === 'mute' ? 'soft' : 'mute';
    engine.setFallbackMode(fallbackMode);
    syncControlVisuals();
    syncAllSlotStatuses();
  });

  stopBtn.addEventListener('click', () => {
    clearChainSequence();
    engine.stopAll();
    setNotice('');
  });

  auditBtn.addEventListener('click', () => {
    auditBtn.disabled = true;
    auditStatusDot.className = 'dot dot-warm';
    auditBtnDot.className = 'dot dot-warm';
    auditStatusEl.textContent = 'RUNNING';
    auditStatusEl.className = 'metric-v';

    void runOfflineAudit(engine.getManifest(), customAuditBuffers)
      .then((report) => {
        renderAuditReport(report);
      })
      .catch(() => {
        auditStatusDot.className = 'dot dot-alert';
        auditBtnDot.className = 'dot dot-alert';
        auditStatusEl.textContent = 'FAIL';
        auditStatusEl.className = 'metric-v fail';
        setNotice('AUDIT FAILED');
      })
      .finally(() => {
        auditBtn.disabled = false;
      });
  });

  // Real-time circular-dot matrix visualizer (waveform + spectrum)
  const ctx2d = vizCanvas.getContext('2d');
  const analyser = engine.getAnalyser();
  const fftSize = analyser ? analyser.fftSize : 2048;
  const freqCount = analyser ? analyser.frequencyBinCount : 1024;
  const timeData = new Float32Array(new ArrayBuffer(fftSize * 4));
  const freqData = new Uint8Array(new ArrayBuffer(freqCount));

  let smoothedBars: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(128 * 4));
  let displayedPeak = 0;
  let canvasCssWidth = 0;
  let canvasCssHeight = 0;
  let lastReducedDrawMs = 0;
  let rafId = 0;

  function resizeCanvas(): void {
    const rect = vizCanvas.getBoundingClientRect();
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const nextW = Math.max(1, Math.floor(rect.width));
    const nextH = Math.max(1, Math.floor(rect.height));
    if (nextW === canvasCssWidth && nextH === canvasCssHeight) return;
    canvasCssWidth = nextW;
    canvasCssHeight = nextH;
    vizCanvas.width = Math.round(nextW * dpr);
    vizCanvas.height = Math.round(nextH * dpr);
    if (ctx2d) {
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawCircle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    alpha: number,
  ): void {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWaveformPanel(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    w: number,
    h: number,
    pitch: number,
  ): void {
    const cols = Math.max(12, Math.floor(w / pitch));
    const rows = Math.max(7, Math.floor(h / pitch));
    const padX = (w - (cols - 1) * pitch) * 0.5;
    const padY = (h - (rows - 1) * pitch) * 0.5;
    const midRow = (rows - 1) * 0.5;
    const samplesPerCol = Math.max(1, Math.floor(timeData.length / cols));

    // Base dot lattice
    ctx.globalAlpha = 1;
    ctx.fillStyle = BASE_DOT_COLOR;
    const baseR = pitch * 0.18;
    for (let r = 0; r < rows; r++) {
      const cy = oy + padY + r * pitch;
      for (let c = 0; c < cols; c++) {
        const cx = ox + padX + c * pitch;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active oscilloscope circular dots
    for (let c = 0; c < cols; c++) {
      const start = c * samplesPerCol;
      const end = Math.min(timeData.length, start + samplesPerCol);
      let minVal = 1;
      let maxVal = -1;
      let sumAbs = 0;
      for (let i = start; i < end; i++) {
        const v = timeData[i];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
        sumAbs += Math.abs(v);
      }
      const peakVal = Math.max(Math.abs(minVal), Math.abs(maxVal));
      const cx = ox + padX + c * pitch;

      if (peakVal < 0.004) {
        // Resting center line
        const cy = oy + padY + Math.round(midRow) * pitch;
        drawCircle(ctx, cx, cy, pitch * 0.24, STAR_COOL_TO_HOT[0], BRIGHTNESS_LEVELS[1]);
        continue;
      }

      const rowA = Math.round(midRow - Math.max(-1, Math.min(1, maxVal)) * midRow);
      const rowB = Math.round(midRow - Math.max(-1, Math.min(1, minVal)) * midRow);
      const rStart = Math.max(0, Math.min(rowA, rowB));
      const rEnd = Math.min(rows - 1, Math.max(rowA, rowB));
      const avgAmp = sumAbs / Math.max(1, end - start);
      const energy = Math.min(1, Math.max(peakVal, avgAmp * 1.4));

      for (let r = rStart; r <= rEnd; r++) {
        const distFromMid = Math.abs(r - midRow) / Math.max(1, midRow);
        const isEdge = r === rStart || r === rEnd;
        const level = isEdge ? Math.max(energy, distFromMid) : energy * 0.72;
        const brightness = quantizeBrightness(Math.max(0.25, level));
        const radius = pitch * dotRadiusFactor(brightness);
        const color = starColor(Math.min(1, Math.max(distFromMid, energy * 1.1)));
        const cy = oy + padY + r * pitch;
        drawCircle(ctx, cx, cy, radius, color, brightness);
      }
    }
  }

  function drawSpectrumPanel(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    w: number,
    h: number,
    pitch: number,
  ): void {
    const cols = Math.max(12, Math.floor(w / pitch));
    const rows = Math.max(7, Math.floor(h / pitch));
    const padX = (w - (cols - 1) * pitch) * 0.5;
    const padY = (h - (rows - 1) * pitch) * 0.5;

    if (smoothedBars.length < cols) {
      smoothedBars = new Float32Array(new ArrayBuffer(cols * 4));
    }

    // Base dot lattice
    ctx.globalAlpha = 1;
    ctx.fillStyle = BASE_DOT_COLOR;
    const baseR = pitch * 0.18;
    for (let r = 0; r < rows; r++) {
      const cy = oy + padY + r * pitch;
      for (let c = 0; c < cols; c++) {
        const cx = ox + padX + c * pitch;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Logarithmic bin mapping across audible spectrum
    const maxBin = Math.max(8, Math.floor(freqData.length * 0.65));
    for (let c = 0; c < cols; c++) {
      const t0 = c / cols;
      const t1 = (c + 1) / cols;
      const b0 = Math.floor(Math.pow(maxBin, t0)) - 1;
      const b1 = Math.max(b0 + 1, Math.floor(Math.pow(maxBin, t1)));
      let binMax = 0;
      for (let b = Math.max(0, b0); b < Math.min(freqData.length, b1); b++) {
        const norm = freqData[b] / 255;
        if (norm > binMax) binMax = norm;
      }

      const prev = smoothedBars[c];
      const next = reducedMotion
        ? binMax
        : binMax > prev
          ? prev + (binMax - prev) * 0.65
          : prev * 0.84;
      smoothedBars[c] = next < 0.01 ? 0 : next;

      const litRows = Math.round(smoothedBars[c] * rows);
      if (litRows <= 0) continue;

      const cx = ox + padX + c * pitch;
      for (let step = 0; step < litRows; step++) {
        const r = rows - 1 - step;
        const heightRatio = (step + 1) / rows;
        const isCap = step === litRows - 1;
        const brightness = quantizeBrightness(isCap ? Math.max(0.8, heightRatio) : 0.35 + heightRatio * 0.65);
        const radius = pitch * (isCap ? 0.44 : dotRadiusFactor(brightness) * 0.92);
        const color = starColor(heightRatio);
        const cy = oy + padY + r * pitch;
        drawCircle(ctx, cx, cy, radius, color, brightness);
      }
    }
  }

  function renderFrame(nowMs: number): void {
    rafId = window.requestAnimationFrame(renderFrame);

    if (reducedMotion && nowMs - lastReducedDrawMs < REDUCED_FRAME_MS) {
      return;
    }
    lastReducedDrawMs = nowMs;

    resizeCanvas();

    let livePeak = 0;
    if (analyser) {
      analyser.getFloatTimeDomainData(timeData);
      analyser.getByteFrequencyData(freqData);
      for (let i = 0; i < timeData.length; i++) {
        const a = Math.abs(timeData[i]);
        if (a > livePeak) livePeak = a;
      }
    } else {
      timeData.fill(0);
      freqData.fill(0);
    }

    if (reducedMotion) {
      displayedPeak = livePeak;
    } else {
      displayedPeak = livePeak > displayedPeak ? livePeak : displayedPeak * 0.9;
      if (displayedPeak < 0.0005) displayedPeak = 0;
    }

    // Live telemetry readout
    telPeak.textContent = displayedPeak.toFixed(3);
    telPeak.className = displayedPeak >= 0.9 ? 'metric-v fail' : 'metric-v';

    telVoices.textContent = `${engine.getActiveVoiceCount()}/${AUDIO.maxVoices}`;

    const duckDb = engine.getCurrentDuckDb();
    telDuck.textContent = `${duckDb.toFixed(1)} dB`;

    if (!ctx2d || canvasCssWidth <= 0 || canvasCssHeight <= 0) return;

    ctx2d.globalAlpha = 1;
    ctx2d.fillStyle = '#05060a';
    ctx2d.fillRect(0, 0, canvasCssWidth, canvasCssHeight);

    const stacked = canvasCssWidth < 680;
    const pitch = stacked ? 7 : 8;

    if (stacked) {
      const halfH = Math.floor((canvasCssHeight - 12) * 0.5);
      drawWaveformPanel(ctx2d, 0, 0, canvasCssWidth, halfH, pitch);
      ctx2d.globalAlpha = 1;
      ctx2d.fillStyle = HAIRLINE_COLOR;
      ctx2d.fillRect(0, halfH + 6, canvasCssWidth, 1);
      drawSpectrumPanel(ctx2d, 0, halfH + 12, canvasCssWidth, canvasCssHeight - (halfH + 12), pitch);
    } else {
      const gap = 16;
      const halfW = Math.floor((canvasCssWidth - gap) * 0.5);
      drawWaveformPanel(ctx2d, 0, 0, halfW, canvasCssHeight, pitch);
      ctx2d.globalAlpha = 1;
      ctx2d.fillStyle = HAIRLINE_COLOR;
      ctx2d.fillRect(halfW + Math.floor(gap * 0.5), 0, 1, canvasCssHeight);
      drawSpectrumPanel(ctx2d, halfW + gap, 0, canvasCssWidth - (halfW + gap), canvasCssHeight, pitch);
    }

    ctx2d.globalAlpha = 1;
  }

  // Initialization
  engine.setVolume(Number(volumeInput.value));
  buildAuditDots();
  buildSlotGroups();
  syncControlVisuals();
  syncAllSlotStatuses();
  engine.onStatusChange(syncAllSlotStatuses);

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => resizeCanvas());
    observer.observe(vizCanvas);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearChainSequence();
      engine.stopAll();
    }
  });

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    clearChainSequence();
    engine.dispose();
  });

  rafId = window.requestAnimationFrame(renderFrame);
}

initSoundLab();
