import type { Tier } from '../arcade/types';
import {
  MERGE_PROPOSALS,
  createArcadeSound,
  getArcadeSoundEngine,
  pentatonicStepSemitones,
  semitonesToRate,
  type ArcadeSoundSlotId,
  type MergeProposal,
} from '../arcade/sound';

const sound = createArcadeSound();
const engine = getArcadeSoundEngine(sound)!;

const btnStop = document.querySelector<HTMLButtonElement>('#btn-stop')!;
const btnMute = document.querySelector<HTMLButtonElement>('#btn-mute')!;
const volMaster = document.querySelector<HTMLInputElement>('#vol-master')!;
const nowPlayingEl = document.querySelector<HTMLElement>('#now-playing')!;
const meterFill = document.querySelector<HTMLElement>('#meter-fill')!;
const proposalList = document.querySelector<HTMLElement>('#proposal-list')!;
const climaxRoot = document.querySelector<HTMLElement>('#climax-root')!;
const otherRoot = document.querySelector<HTMLElement>('#other-root')!;

const bgmLayerBtns = [...document.querySelectorAll<HTMLButtonElement>('#bgm-layers button[data-layer]')];
const btnBgmNormal = document.querySelector<HTMLButtonElement>('#btn-bgm-normal')!;
const btnBgmBoss = document.querySelector<HTMLButtonElement>('#btn-bgm-boss')!;
const btnBgmAll = document.querySelector<HTMLButtonElement>('#btn-bgm-all')!;
const btnBgmMuffle = document.querySelector<HTMLButtonElement>('#btn-bgm-muffle')!;
const btnBgmOff = document.querySelector<HTMLButtonElement>('#btn-bgm-off')!;

const demoHole = document.querySelector<HTMLButtonElement>('#demo-hole')!;
const demoSlam = document.querySelector<HTMLButtonElement>('#demo-slam')!;
const demoSwarm = document.querySelector<HTMLButtonElement>('#demo-swarm')!;
const demoBoss = document.querySelector<HTMLButtonElement>('#demo-boss')!;

let muted = false;
let muffled = false;
let holeHumOn = false;
let holeEatStep = 0;
let bossHitStep = 0;
let grainStep = 0;
let finaleEatStep = 0;
const manualLayers: [boolean, boolean, boolean, boolean, boolean] = [false, false, false, false, false];
const activeTimers: number[] = [];

function clearTimers(): void {
  while (activeTimers.length > 0) {
    window.clearTimeout(activeTimers.pop());
  }
}

function setNowPlaying(text: string): void {
  nowPlayingEl.textContent = text;
}

async function ensureReady(): Promise<void> {
  sound.unlock();
  await engine.preloadAll();
}

function syncBgmButtons(): void {
  bgmLayerBtns.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(manualLayers[i]));
  });
  btnBgmMuffle.setAttribute('aria-pressed', String(muffled));
}

function setBgmPreset(layers: readonly [boolean, boolean, boolean, boolean, boolean], label: string): void {
  for (let i = 0; i < 5; i++) manualLayers[i] = layers[i]!;
  engine.setManualBgmLayers(manualLayers);
  syncBgmButtons();
  setNowPlaying(label);
}

// ─── 合体音 3 案（最上段に大きく並べる） ───
const proposalBlocks = new Map<MergeProposal, HTMLElement>();

function syncSelectedProposalUi(prop: MergeProposal): void {
  engine.setMergeProposal(prop);
  for (const [id, block] of proposalBlocks) {
    const active = id === prop;
    block.classList.toggle('is-selected', active);
    const badge = block.querySelector<HTMLElement>('.proposal-badge');
    if (badge) badge.textContent = active ? '選択中' : '';
    const pickBtn = block.querySelector<HTMLButtonElement>('.proposal-pick-btn');
    if (pickBtn) {
      pickBtn.setAttribute('aria-pressed', String(active));
      pickBtn.textContent = active ? '選択中' : 'この音にする';
    }
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('merge', prop);
    window.history.replaceState(null, '', url.toString());
    window.localStorage.setItem('gravity_core_arcade_merge_v1', prop);
  } catch {
    // ignore
  }
}

for (const info of MERGE_PROPOSALS) {
  const block = document.createElement('div');
  block.className = 'proposal-block';
  block.innerHTML = `
    <div class="proposal-head">
      <h2 class="proposal-title">${info.name}</h2>
      <span class="proposal-badge"></span>
    </div>
    <p class="proposal-tag">${info.tagline}</p>
    <div class="proposal-actions">
      <button type="button" data-act="single" class="btn-primary">1 発</button>
      <button type="button" data-act="chain8" class="btn-primary">8 連鎖</button>
      <button type="button" data-act="rapid">連射</button>
      <button type="button" data-act="withbgm">曲と一緒に</button>
    </div>
    <button type="button" class="proposal-pick-btn">この音にする</button>
  `;

  block.querySelector<HTMLButtonElement>('[data-act="single"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    engine.playMerge(1, 2, { proposal: info.id, bypassCooldown: true });
    setNowPlaying(`${info.shortName}・1 発`);
  });

  block.querySelector<HTMLButtonElement>('[data-act="chain8"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    setNowPlaying(`${info.shortName}・8 連鎖`);
    for (let c = 1; c <= 8; c++) {
      const id = window.setTimeout(() => {
        const tier = Math.min(8, c) as Tier;
        engine.playMerge(c, tier, { proposal: info.id, bypassCooldown: true });
      }, (c - 1) * 210);
      activeTimers.push(id);
    }
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('chain_end', { bypassCooldown: true });
      }, 8 * 210 + 40),
    );
  });

  block.querySelector<HTMLButtonElement>('[data-act="rapid"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    setNowPlaying(`${info.shortName}・連射`);
    for (let k = 0; k < 16; k++) {
      const id = window.setTimeout(() => {
        const c = (k % 4) + 1;
        const tier = (k % 5 === 4 ? 5 : 1) as Tier;
        engine.playMerge(c, tier, { proposal: info.id, bypassCooldown: true });
      }, k * 125);
      activeTimers.push(id);
    }
  });

  block.querySelector<HTMLButtonElement>('[data-act="withbgm"]')!.addEventListener('click', async () => {
    await ensureReady();
    clearTimers();
    setBgmPreset([true, true, true, false, false], `${info.shortName}・曲と一緒に`);
    // 曲の頭が鳴り始めた直後から、合体→連射→8 連鎖を乗せて聴き比べできる
    const offsets = [
      { ms: 380, c: 1, t: 1 },
      { ms: 620, c: 2, t: 2 },
      { ms: 860, c: 3, t: 3 },
      { ms: 1340, c: 1, t: 1 },
      { ms: 1470, c: 2, t: 2 },
      { ms: 1600, c: 3, t: 3 },
      { ms: 1730, c: 4, t: 4 },
      { ms: 1860, c: 5, t: 5 },
      { ms: 2010, c: 6, t: 6 },
      { ms: 2170, c: 7, t: 7 },
      { ms: 2340, c: 8, t: 8 },
    ];
    for (const step of offsets) {
      activeTimers.push(
        window.setTimeout(() => {
          engine.playMerge(step.c, step.t as Tier, { proposal: info.id, bypassCooldown: true });
        }, step.ms),
      );
    }
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('chain_end', { bypassCooldown: true });
      }, 2560),
    );
  });

  block.querySelector<HTMLButtonElement>('.proposal-pick-btn')!.addEventListener('click', async () => {
    await ensureReady();
    syncSelectedProposalUi(info.id);
    engine.playMerge(3, 4, { proposal: info.id, bypassCooldown: true });
    setNowPlaying(`${info.shortName} を選択`);
  });

  proposalBlocks.set(info.id, block);
  proposalList.appendChild(block);
}

syncSelectedProposalUi(engine.getMergeProposal());

// ─── 畳まれた山場デモ ───
demoHole.addEventListener('click', async () => {
  await ensureReady();
  clearTimers();
  setNowPlaying('穴の通し');
  engine.playSlot('hole_open', { bypassCooldown: true });
  engine.setHoleHumPreview(true, 0.45);
  for (let i = 0; i < 6; i++) {
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('hole_eat', {
          playbackRate: semitonesToRate(i * 1.9, 0, 14),
          bypassCooldown: true,
        });
      }, 420 + i * 180),
    );
  }
  for (let i = 0; i < 5; i++) {
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('hole_mash', {
          playbackRate: semitonesToRate(i * 0.9, 0, 5),
          bypassCooldown: true,
        });
      }, 520 + i * 210),
    );
  }
  activeTimers.push(
    window.setTimeout(() => {
      engine.setHoleHumPreview(false, 0);
      engine.playSlot('hole_collapse', { bypassCooldown: true });
    }, 1680),
  );
  activeTimers.push(
    window.setTimeout(() => {
      engine.playSlot('hole_burst', { bypassCooldown: true });
      for (let g = 0; g < 8; g++) {
        engine.playSlot('score_grain', {
          delay: 0.22 + g * 0.055,
          gain: 0.95,
          playbackRate: semitonesToRate(g * 1.4, 0, 12),
          bypassCooldown: true,
        });
      }
    }, 2000),
  );
});

demoSlam.addEventListener('click', async () => {
  await ensureReady();
  clearTimers();
  setNowPlaying('大技（ため → 炸裂 → 余韻）');
  engine.playSlot('slam_cast', { bypassCooldown: true });
});

demoSwarm.addEventListener('click', async () => {
  await ensureReady();
  clearTimers();
  setNowPlaying('星の大群');
  engine.playSlot('swarm_warn', { bypassCooldown: true });
  activeTimers.push(
    window.setTimeout(() => {
      engine.playSlot('swarm_start', { bypassCooldown: true });
    }, 1450),
  );
  for (let g = 0; g < 12; g++) {
    activeTimers.push(
      window.setTimeout(() => {
        engine.playSlot('score_grain', {
          playbackRate: semitonesToRate(g * 0.95, 0, 12),
          bypassCooldown: true,
        });
      }, 2150 + g * 65),
    );
  }
  activeTimers.push(
    window.setTimeout(() => {
      engine.playSlot('swarm_end', { bypassCooldown: true });
    }, 3050),
  );
});

demoBoss.addEventListener('click', async () => {
  await ensureReady();
  clearTimers();
  setNowPlaying('ボス星');
  engine.playSlot('boss_warn', { bypassCooldown: true });
  activeTimers.push(
    window.setTimeout(() => {
      engine.playSlot('boss_appear', { bypassCooldown: true });
    }, 1480),
  );
  const ratios = [0.92, 0.76, 0.58, 0.40, 0.24, 0.10];
  ratios.forEach((ratio, i) => {
    activeTimers.push(
      window.setTimeout(() => {
        const progress = 1 - ratio;
        engine.playSlot('boss_hit', {
          playbackRate: semitonesToRate(progress * 8.5, 0, 9.5),
          bypassCooldown: true,
        });
        if (ratio < 0.65) {
          engine.playSlot('boss_crack', {
            gain: Math.min(1.1, 0.45 + (0.65 - ratio) * 0.95),
            playbackRate: semitonesToRate(progress * 6.0, 0, 7.0),
            delay: 0.006,
            bypassCooldown: true,
          });
        }
      }, 2650 + i * 210),
    );
  });
  activeTimers.push(
    window.setTimeout(() => {
      engine.playSlot('boss_break', { bypassCooldown: true });
      for (let g = 0; g < 8; g++) {
        engine.playSlot('score_grain', {
          delay: 0.24 + g * 0.058,
          gain: 0.95,
          playbackRate: semitonesToRate(g * 1.4, 0, 12),
          bypassCooldown: true,
        });
      }
    }, 4050),
  );
});

// ─── 個別効果音グリッド生成ヘルパー ───
type SfxItem = { id: ArcadeSoundSlotId; label: string; custom?: (btn: HTMLButtonElement) => Promise<void> };

function mountSfxGroups(root: HTMLElement, sections: readonly { title: string; items: readonly SfxItem[] }[]): void {
  for (const sec of sections) {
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
          await item.custom(b);
        } else {
          await ensureReady();
          engine.playSlot(item.id, { bypassCooldown: true });
          setNowPlaying(item.label);
        }
      });
      grid.appendChild(b);
    }
    wrap.appendChild(grid);
    root.appendChild(wrap);
  }
}

mountSfxGroups(climaxRoot, [
  {
    title: '星の大群',
    items: [
      { id: 'swarm_warn', label: '大群・予告の地鳴り' },
      { id: 'swarm_start', label: '大群・一斉に降る' },
      { id: 'swarm_end', label: '大群・刈り取り終わり' },
    ],
  },
  {
    title: 'ボス星',
    items: [
      { id: 'boss_warn', label: 'ボス・影が差す予告' },
      { id: 'boss_appear', label: 'ボス・登場' },
      {
        id: 'boss_hit',
        label: 'ボス・削る（連打で高く割れそうに）',
        custom: async () => {
          await ensureReady();
          const ratios = [0.95, 0.80, 0.62, 0.46, 0.30, 0.16, 0.05];
          const ratio = ratios[bossHitStep % ratios.length]!;
          bossHitStep += 1;
          const progress = 1 - ratio;
          engine.playSlot('boss_hit', { playbackRate: semitonesToRate(progress * 8.5, 0, 9.5), bypassCooldown: true });
          if (ratio < 0.65) {
            engine.playSlot('boss_crack', {
              gain: Math.min(1.1, 0.45 + (0.65 - ratio) * 0.95),
              playbackRate: semitonesToRate(progress * 6.0, 0, 7.0),
              delay: 0.006,
              bypassCooldown: true,
            });
          }
          setNowPlaying('ボス・削る');
        },
      },
      { id: 'boss_break', label: 'ボス・割れて大爆発' },
      { id: 'boss_escape', label: 'ボス・逃げられた' },
    ],
  },
  {
    title: '穴・大技・超新星',
    items: [
      { id: 'hole_open', label: '穴・開く' },
      {
        id: 'hole_eat',
        label: '穴・吸う（押すほど上がる）',
        custom: async () => {
          await ensureReady();
          const st = Math.min(14, holeEatStep * 0.95);
          holeEatStep = (holeEatStep + 1) % 14;
          engine.playSlot('hole_eat', { playbackRate: semitonesToRate(st, 0, 14), bypassCooldown: true });
          setNowPlaying('穴・吸う');
        },
      },
      { id: 'hole_mash', label: '穴・連打の手応え' },
      { id: 'hole_collapse', label: '穴・ため → 無音' },
      { id: 'hole_burst', label: '穴・大爆発と点の雨' },
      {
        id: 'hole_hum',
        label: '穴・うなり（切り替え）',
        custom: async (btn) => {
          await ensureReady();
          holeHumOn = !holeHumOn;
          engine.setHoleHumPreview(holeHumOn, 0.55);
          btn.setAttribute('aria-pressed', String(holeHumOn));
          setNowPlaying(holeHumOn ? '穴・うなり' : '待機中');
        },
      },
      { id: 'slam_ready', label: '大技・満タン' },
      { id: 'slam_cast', label: '大技・発動' },
      { id: 'supernova', label: '超新星' },
      { id: 'overdrive', label: '暴走' },
    ],
  },
]);

mountSfxGroups(otherRoot, [
  {
    title: '武器・点の粒',
    items: [
      {
        id: 'score_grain',
        label: '点の粒（押すほど上がる）',
        custom: async () => {
          await ensureReady();
          const st = Math.min(12, grainStep * 0.85);
          grainStep = (grainStep + 1) % 15;
          engine.playSlot('score_grain', { playbackRate: semitonesToRate(st, 0, 12), bypassCooldown: true });
          setNowPlaying('点の粒');
        },
      },
      { id: 'shot_hand', label: '撃つ（手）' },
      { id: 'shot_auto', label: '自動発射' },
      { id: 'land', label: '着地' },
      { id: 'laser_sizzle', label: '回転光線' },
      { id: 'missile_launch', label: '追尾弾・発射' },
      { id: 'explosion', label: '追尾弾・爆発' },
      { id: 'magnet_pull', label: '重力磁石' },
      { id: 'comet_hit', label: '虹の彗星' },
      { id: 'merge_sub', label: '大きい星のドン' },
    ],
  },
  {
    title: 'カード・危険・時間・締め',
    items: [
      { id: 'gauge_ready', label: 'ゲージ満タン' },
      { id: 'card_offer', label: 'カードが出る' },
      { id: 'card_pick', label: 'カードを選ぶ' },
      { id: 'evolve', label: '進化（金のカード）' },
      { id: 'over_limit_start', label: '限界超過' },
      { id: 'over_limit_end', label: '限界回復' },
      { id: 'danger_pulse', label: '危険警告' },
      { id: 'last_ten', label: '残り 10 秒の合図' },
      { id: 'countdown_tick', label: 'カウントダウン刻み' },
      { id: 'finale_start', label: '締め・開始' },
      {
        id: 'finale_eat',
        label: '締め・1 個ずつ上がる',
        custom: async () => {
          await ensureReady();
          const st = pentatonicStepSemitones(finaleEatStep % 7);
          finaleEatStep += 1;
          engine.playSlot('finale_eat', { playbackRate: semitonesToRate(st, 0, 14), bypassCooldown: true });
          setNowPlaying('締め・上昇');
        },
      },
      { id: 'game_over', label: '結果ファンファーレ' },
      { id: 'ui_button', label: 'ボタン押下' },
      { id: 'ui_start', label: 'ゲーム開始' },
    ],
  },
]);

// ─── 曲 5 層操作 ───
bgmLayerBtns.forEach((btn) => {
  const idx = Number(btn.dataset.layer);
  btn.addEventListener('click', async () => {
    await ensureReady();
    manualLayers[idx] = !manualLayers[idx];
    engine.setManualBgmLayers(manualLayers);
    syncBgmButtons();
    setNowPlaying(manualLayers.some(Boolean) ? btn.textContent?.trim() ?? '曲' : '待機中');
  });
});

btnBgmNormal.addEventListener('click', async () => {
  await ensureReady();
  setBgmPreset([true, true, true, false, false], '曲・通常');
});

btnBgmBoss.addEventListener('click', async () => {
  await ensureReady();
  setBgmPreset([true, true, true, false, true], '曲・ボス戦');
});

btnBgmAll.addEventListener('click', async () => {
  await ensureReady();
  setBgmPreset([true, true, true, true, true], '曲・終盤クライマックス');
});

btnBgmOff.addEventListener('click', () => {
  setBgmPreset([false, false, false, false, false], '待機中');
});

btnBgmMuffle.addEventListener('click', async () => {
  await ensureReady();
  muffled = !muffled;
  engine.setBgmMuffled(muffled);
  syncBgmButtons();
});

// ─── 全体コントロール ───
volMaster.addEventListener('input', () => {
  const m = Number(volMaster.value) / 100;
  sound.setVolume(m, 0.62);
});

btnMute.addEventListener('click', () => {
  muted = !muted;
  sound.setMuted(muted);
  btnMute.setAttribute('aria-pressed', String(muted));
  btnMute.textContent = muted ? '消音中' : '消音';
});

btnStop.addEventListener('click', () => {
  clearTimers();
  holeHumOn = false;
  for (let i = 0; i < 5; i++) manualLayers[i] = false;
  engine.stopAllPreview();
  syncBgmButtons();
  setNowPlaying('待機中');
});

// ─── 実音量レベルメーター（鳴っている音に連動する自然な動き） ───
const meterBuf = new Uint8Array(256);
function updateMeter(): void {
  const analyser = engine.getAnalyser();
  if (analyser) {
    analyser.getByteTimeDomainData(meterBuf);
    let peak = 0;
    for (let i = 0; i < meterBuf.length; i++) {
      const v = Math.abs((meterBuf[i]! - 128) / 128);
      if (v > peak) peak = v;
    }
    const pct = Math.min(100, Math.round(peak * 140));
    meterFill.style.width = `${pct}%`;
  } else {
    meterFill.style.width = '0%';
  }
  window.requestAnimationFrame(updateMeter);
}

engine.prefetchAllRaw();
window.requestAnimationFrame(updateMeter);
