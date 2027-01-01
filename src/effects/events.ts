import type { GameEvent, SpecialKind, Tier } from '../contracts/game';
import { BLACK_HOLE_COOL_COUNT, BLACK_HOLE_RANGE, BOARD_SIZE, CORE_RADIUS, LIMIT_RADIUS, TIER_RADIUS } from '../game/constants';
import { drawBody } from '../render/bodies';
import { RAINBOW, STELLAR } from '../render/dots/palette';
import { EFFECT_TEXT, impactStrength, mergeProfile, signedNumber, VISUAL } from './appearance';
import { fade, lifeProgress, REDUCED_RING_SECONDS, safeDelta } from './motion';
import { RING_CAP, type EffectPool } from './pool';
import type { EffectTheme } from './theme';

type Fusion = {
  active: boolean; age: number; emitted: boolean; x: number; y: number;
  source: Tier; result: Tier; score: number | undefined; heat: number | undefined;
  chain: number; nova: boolean; special: SpecialKind | undefined;
};

type FlashVeil = {
  active: boolean; age: number; lifetime: number;
  x: number; y: number; radius: number; color: string; peakAlpha: number;
};

const FLASH_CAP = 6;
const NOVA_COLORS = [STELLAR[8], STELLAR[7], STELLAR[5], STELLAR[3]] as const;
const PULSAR_COLORS = [STELLAR[8], STELLAR[7], STELLAR[6], STELLAR[5]] as const;
const BLACK_HOLE_COLORS = [STELLAR[8], STELLAR[7], STELLAR[6]] as const;
const CORE_PULSE_INWARD_COLORS = [STELLAR[3], STELLAR[4], STELLAR[2], STELLAR[5]] as const;
const CORE_RESONANCE_COLORS = [STELLAR[3], STELLAR[4], STELLAR[7], STELLAR[8]] as const;

export function createEventEffects(pool: EffectPool, theme: EffectTheme) {
  const fusions: Fusion[] = Array.from({ length: RING_CAP }, () => ({
    active: false, age: 0, emitted: false, x: 0, y: 0, source: 0, result: 0,
    score: undefined, heat: undefined, chain: 1, nova: false, special: undefined,
  }));
  const flashes: FlashVeil[] = Array.from({ length: FLASH_CAP }, () => ({
    active: false, age: 0, lifetime: 0, x: 0, y: 0, radius: 0, color: '', peakAlpha: 0,
  }));
  // 穴は開いた位置から動かない。吸収の判定・個数はゲーム側の通知だけを使う。
  const holes = new Map<number, { x: number; y: number; count: number }>();
  let reduced = false;
  let limitAge = Infinity;
  let recovering = false;

  function triggerFlash(x: number, y: number, radius: number, color: string, lifetime: number, peakAlpha: number): void {
    if (reduced) return;
    let slot = flashes.find((f) => !f.active);
    if (!slot) {
      slot = flashes[0];
      for (const candidate of flashes) {
        if (candidate.age > slot.age) slot = candidate;
      }
    }
    slot.active = true;
    slot.age = 0;
    slot.lifetime = lifetime;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.color = color;
    slot.peakAlpha = peakAlpha;
  }

  function ring(x: number, y: number, start: number, end: number, width: number, color: string, seconds: number): void {
    pool.ring(x, y, start, end, width, color, reduced ? REDUCED_RING_SECONDS : seconds, reduced);
  }

  function sparks(
    x: number,
    y: number,
    count: number,
    speed: number,
    palette: readonly string[],
    seconds: number,
  ): void {
    if (reduced) return;
    const len = palette.length;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * VISUAL.turn;
      const velocity = speed * (0.35 + Math.random() * 0.65);
      const color = palette[i % len] ?? STELLAR[4];
      if (!pool.particle(x, y, Math.cos(angle) * velocity, Math.sin(angle) * velocity,
        VISUAL.particleSize + Math.random() * VISUAL.particleSizeSpread, color,
        seconds * (0.7 + Math.random() * 0.3))) break;
    }
  }

  function inwardSparks(
    cx: number,
    cy: number,
    ringRadius: number,
    ringSpread: number,
    count: number,
    speed: number,
    swirlRatio: number,
    palette: readonly string[],
    seconds: number,
  ): void {
    if (reduced) return;
    const len = palette.length;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * VISUAL.turn + (Math.random() - 0.5) * (VISUAL.turn / count);
      const r = ringRadius + (Math.random() - 0.5) * ringSpread;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      const v = speed * (0.72 + Math.random() * 0.38);
      const dirX = -Math.cos(angle);
      const dirY = -Math.sin(angle);
      const tanX = -dirY;
      const tanY = dirX;
      const vx = (dirX + tanX * swirlRatio) * v;
      const vy = (dirY + tanY * swirlRatio) * v;
      const color = palette[i % len] ?? STELLAR[7];
      if (!pool.particle(px, py, vx, vy,
        VISUAL.particleSize + Math.random() * (VISUAL.particleSizeSpread * 0.8), color,
        seconds * (0.75 + Math.random() * 0.35))) break;
    }
  }

  function burst(fusion: Fusion): void {
    const p = mergeProfile(fusion.result, fusion.chain, fusion.nova);
    const isComet = fusion.special === 'comet';
    const baseColor = STELLAR[fusion.result];
    const hotAccent = STELLAR[Math.min(8, fusion.result + (fusion.chain >= 4 ? 2 : 1))];

    for (let i = 0; i < p.rings; i++) {
      const ringColor = isComet
        ? RAINBOW[i % RAINBOW.length]
        : fusion.nova
          ? (i === 0 ? theme.text : NOVA_COLORS[i % NOVA_COLORS.length])
          : i === 0
            ? theme.text
            : fusion.chain > 1 && i % 2 === 1
              ? hotAccent
              : baseColor;
      ring(fusion.x, fusion.y, TIER_RADIUS[fusion.result] * 0.7,
        p.radius * (1 - i * 0.14), p.width / (1 + i),
        ringColor, p.seconds * (1 - i * 0.1));
    }

    const sparkPalette: readonly string[] = isComet
      ? RAINBOW
      : fusion.nova
        ? NOVA_COLORS
        : fusion.chain > 1
          ? [baseColor, hotAccent, STELLAR[Math.min(8, fusion.result + 2)]]
          : [baseColor, STELLAR[Math.min(8, fusion.result + 1)]];
    sparks(fusion.x, fusion.y, p.particles, p.speed, sparkPalette, p.particleSeconds);

    if (fusion.nova) {
      triggerFlash(fusion.x, fusion.y, BOARD_SIZE * 0.62, STELLAR[8], 0.4, 0.34);
    } else if (isComet) {
      triggerFlash(fusion.x, fusion.y, 320, RAINBOW[4], 0.28, 0.24);
    } else if (fusion.chain >= 4) {
      triggerFlash(fusion.x, fusion.y, 260 + fusion.chain * 35, hotAccent, 0.24, 0.2);
    }

    if (fusion.score !== undefined) {
      const label = `${fusion.nova ? `${EFFECT_TEXT.nova} ` : ''}${signedNumber(fusion.score)}`;
      pool.text(fusion.x, fusion.y - TIER_RADIUS[fusion.result] - VISUAL.textGap,
        label, theme.text, fusion.nova ? VISUAL.novaTextSize : VISUAL.textSize);
    }
    // 同じ位置で同一の「×n CHAIN」が重複表示されないよう抑止する
    const chainLabel = `×${fusion.chain} ${EFFECT_TEXT.chain}`;
    const shown = pool.texts.some((t) => t.active && t.text === chainLabel && Math.hypot(t.x - fusion.x, t.y - fusion.y) < LIMIT_RADIUS);
    if (fusion.chain > 1 && !fusion.nova && !shown) {
      pool.text(fusion.x, fusion.y - TIER_RADIUS[fusion.result] - VISUAL.textGap * 2,
        chainLabel, theme.chain, VISUAL.chainTextSize);
    }
    // 連鎖の 2 段目からは核が冷える（docs/RULES.md）。冷えた量を天体の下に出し、得点の文字（上）と重ねない
    if (fusion.heat !== undefined && (fusion.nova || fusion.heat < 0)) {
      const below = fusion.nova ? VISUAL.textGap : TIER_RADIUS[fusion.result] + VISUAL.textGap;
      heatText(fusion.x, fusion.y + below, fusion.heat);
    }
  }

  function heatText(x: number, y: number, heat: number): void {
    pool.text(x, y, `${EFFECT_TEXT.heat} ${signedNumber(heat)}`, theme.cool, VISUAL.textSize);
  }

  return {
    handle(event: GameEvent): void {
      if (event.kind === 'overLimitStart' || event.kind === 'overLimitEnd') {
        limitAge = 0;
        recovering = event.kind === 'overLimitEnd';
        return;
      }
      if (event.kind === 'corePulse') {
        const cx = event.x ?? 0;
        const cy = event.y ?? 0;
        switch (event.corePulsePhase) {
          case 'ready':
            ring(0, 0, CORE_RADIUS * 0.9, CORE_RADIUS + 68, 4, STELLAR[3], 0.48);
            ring(0, 0, CORE_RADIUS * 0.8, CORE_RADIUS + 38, 2.5, STELLAR[4], 0.36);
            break;
          case 'activate':
            // 核へ吸い込む黄金・白熱ドット流（半径 380 → 核）＋ 爆発ドット輪
            inwardSparks(0, 0, 380, 60, 72, 1350, 0.14, CORE_PULSE_INWARD_COLORS, 0.52);
            ring(0, 0, 380, CORE_RADIUS, 6.5, STELLAR[3], 0.36);
            ring(0, 0, CORE_RADIUS, 445, 10, STELLAR[4], 0.72);
            ring(0, 0, CORE_RADIUS * 0.8, 340, 7, STELLAR[3], 0.58);
            ring(0, 0, CORE_RADIUS * 0.6, 230, 4.5, STELLAR[8], 0.46);
            triggerFlash(0, 0, BOARD_SIZE * 0.62, STELLAR[3], 0.45, 0.34);
            // コアパルス発動ラベルを核の上側に表示し、冷却量は下側へ分けて表示する
            pool.text(0, -(CORE_RADIUS + VISUAL.textGap), EFFECT_TEXT.corePulse, STELLAR[4], VISUAL.chainTextSize);
            if (event.heatDelta !== undefined && event.heatDelta < 0) {
              heatText(0, CORE_RADIUS + VISUAL.textGap, event.heatDelta);
            }
            break;
          case 'resonance':
            ring(cx, cy, 16, 165, 6, STELLAR[3], 0.42);
            ring(cx, cy, 10, 115, 4, STELLAR[8], 0.32);
            sparks(cx, cy, 32, 760, CORE_RESONANCE_COLORS, 0.58);
            break;
        }
        return;
      }

      if (event.x === undefined || event.y === undefined) return;
      const { x, y } = event;
      const source = event.sourceTier ?? 0;
      const color = STELLAR[source];
      switch (event.kind) {
        case 'launch':
          ring(x, y, TIER_RADIUS[source], TIER_RADIUS[source] + VISUAL.launchSpread, 5, color, VISUAL.launchSeconds);
          break;
        case 'land': {
          const strength = impactStrength(event.impactSpeed ?? 0);
          ring(x, y, 4, 18 + strength * 34, 2 + strength * 3, color, 0.18 + strength * 0.08);
          sparks(x, y, Math.round(5 + strength * 15), 150 + strength * 350, [color], 0.25);
          break;
        }
        case 'merge':
        case 'supernova': {
          const slot = fusions.find((f) => !f.active);
          if (!slot) break;
          slot.active = true; slot.age = 0; slot.emitted = false;
          slot.x = x; slot.y = y; slot.source = source;
          slot.result = event.resultTier ?? source;
          slot.score = event.scoreDelta; slot.heat = event.heatDelta;
          slot.chain = event.chain ?? 1; slot.nova = event.kind === 'supernova';
          slot.special = event.special;
          if (reduced) { burst(slot); slot.active = false; }
          break;
        }
        case 'special':
          if (event.special === 'blackHole') {
            const id = event.bodyIds?.[0];
            const hole = id === undefined ? undefined : holes.get(id);
            switch (event.specialPhase) {
              case 'open':
                if (id !== undefined) holes.set(id, { x, y, count: 0 });
                triggerFlash(x, y, BLACK_HOLE_RANGE * 1.1, STELLAR[8], 0.28, 0.24);
                ring(x, y, BLACK_HOLE_RANGE, TIER_RADIUS[2] * 0.7, 6.5, STELLAR[7], 0.34);
                ring(x, y, 18, 76, 4, STELLAR[8], 0.24);
                inwardSparks(x, y, BLACK_HOLE_RANGE, 48, 42, 920, 0.22, BLACK_HOLE_COLORS, 0.45);
                break;
              case 'swallow':
                if (hole && event.swallowed !== undefined) {
                  hole.count = event.swallowed;
                  if (hole.count === BLACK_HOLE_COOL_COUNT) {
                    ring(hole.x, hole.y, 110, 28, 6, theme.cool, 0.26);
                  }
                }
                ring(x, y, 64, 8, 4, STELLAR[7], 0.18);
                inwardSparks(x, y, 54, 24, 16, 460, 0.18, BLACK_HOLE_COLORS, 0.25);
                break;
              case 'close':
                if (id !== undefined) holes.delete(id);
                if (event.heatDelta !== undefined && event.heatDelta < 0) {
                  heatText(x, y + VISUAL.textGap, event.heatDelta);
                  ring(x, y, 24, BLACK_HOLE_RANGE, 7, theme.cool, 0.46);
                }
                ring(x, y, 16, 185, 6.5, STELLAR[8], 0.42);
                ring(x, y, 10, 130, 3.5, STELLAR[6], 0.32);
                sparks(x, y, 36, 720, BLACK_HOLE_COLORS, 0.55);
                break;
            }
          } else if (event.special === 'pulsar') {
            switch (event.specialPhase) {
              case 'ignite':
                ring(x, y, 130, TIER_RADIUS[1] * 0.9, 5, STELLAR[7], 0.34);
                ring(x, y, 85, TIER_RADIUS[1] * 0.6, 3, STELLAR[8], 0.28);
                break;
              case 'pulse':
                ring(x, y, TIER_RADIUS[1], 340, 9, theme.text, 0.62);
                ring(x, y, TIER_RADIUS[1] * 0.85, 270, 6.5, STELLAR[8], 0.52);
                ring(x, y, TIER_RADIUS[1] * 0.7, 195, 4.5, STELLAR[7], 0.42);
                sparks(x, y, 70, 1020, PULSAR_COLORS, 0.72);
                triggerFlash(x, y, 420, STELLAR[7], 0.32, 0.28);
                // パルサーの脈で核が冷えた量も、合体と同じ所に同じ形で出す
                if (event.heatDelta !== undefined && event.heatDelta < 0) {
                  heatText(x, y + VISUAL.textGap, event.heatDelta);
                }
                break;
            }
          } else if (event.specialPhase === 'pulse' && event.heatDelta !== undefined && event.heatDelta < 0) {
            heatText(x, y + VISUAL.textGap, event.heatDelta);
          }
          break;
      }
    },
    update(seconds: number): void {
      const dt = safeDelta(seconds);
      limitAge += dt;
      for (const fusion of fusions) {
        if (!fusion.active) continue;
        fusion.age += dt;
        const delay = fusion.nova ? VISUAL.novaShrinkSeconds : VISUAL.shrinkSeconds;
        if (!fusion.emitted && fusion.age >= delay) {
          burst(fusion);
          fusion.emitted = true;
        }
        if (fusion.age >= delay + VISUAL.flashSeconds) fusion.active = false;
      }
      for (const flash of flashes) {
        if (!flash.active) continue;
        flash.age += dt;
        if (flash.age >= flash.lifetime) flash.active = false;
      }
    },
    drawCharges(ctx: CanvasRenderingContext2D): void {
      if (!holes.size) return;
      ctx.save();
      for (const hole of holes.values()) {
        // 核から離れた側に並べ、色を見分けにくくても中抜きと塗りで区別する。
        const angle = Math.atan2(hole.y, hole.x);
        for (let i = 0; i < BLACK_HOLE_COOL_COUNT; i++) {
          const a = angle + (i - (BLACK_HOLE_COOL_COUNT - 1) / 2) * 0.47;
          const x = hole.x + Math.cos(a) * 58;
          const y = hole.y + Math.sin(a) * 58;
          ctx.fillStyle = theme.bg;
          ctx.beginPath();
          ctx.arc(x, y, 12, 0, VISUAL.turn);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, VISUAL.turn);
          ctx.lineWidth = 3;
          ctx.strokeStyle = theme.text;
          if (i < hole.count) {
            ctx.fillStyle = hole.count >= BLACK_HOLE_COOL_COUNT ? theme.cool : theme.text;
            ctx.fill();
          } else ctx.stroke();
        }
      }
      ctx.restore();
    },
    drawFlashVeil(ctx: CanvasRenderingContext2D): void {
      if (reduced) return;
      let anyActive = false;
      for (const flash of flashes) {
        if (flash.active) { anyActive = true; break; }
      }
      if (!anyActive) return;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const flash of flashes) {
        if (!flash.active) continue;
        const alpha = flash.peakAlpha * fade(flash.age, flash.lifetime);
        if (alpha <= 0.004) continue;
        const glow = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, flash.radius);
        glow.addColorStop(0, theme.text);
        glow.addColorStop(0.35, flash.color);
        glow.addColorStop(1, 'transparent');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(flash.x, flash.y, flash.radius, 0, VISUAL.turn);
        ctx.fill();
      }
      ctx.restore();
    },
    draw(ctx: CanvasRenderingContext2D): void {
      const seconds = reduced ? REDUCED_RING_SECONDS : recovering ? VISUAL.recoverySeconds : VISUAL.warningSeconds;
      if (limitAge < seconds) {
        ctx.save();
        ctx.globalAlpha = fade(limitAge, seconds);
        ctx.strokeStyle = recovering ? theme.cool : theme.danger;
        const angle = reduced ? 0 : limitAge * 8;
        ctx.lineWidth = recovering ? 3 : 9;
        ctx.beginPath();
        ctx.arc(0, 0, LIMIT_RADIUS, angle, angle + Math.PI * (recovering || reduced ? 2 : 0.8));
        ctx.stroke();
        if (!recovering && !reduced) {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, LIMIT_RADIUS, angle + Math.PI, angle + Math.PI * 1.45);
          ctx.stroke();
        }
        ctx.restore();
      }
      for (const fusion of fusions) {
        if (!fusion.active) continue;
        const delay = fusion.nova ? VISUAL.novaShrinkSeconds : VISUAL.shrinkSeconds;
        const sourceRadius = TIER_RADIUS[fusion.source];
        const accent = fusion.special === 'comet' ? RAINBOW[4] : STELLAR[fusion.result];
        ctx.save();
        if (fusion.age < delay) {
          const remaining = 1 - lifeProgress(fusion.age, delay);
          ctx.globalAlpha = remaining;
          drawBody(ctx, fusion.source, fusion.x - sourceRadius * remaining, fusion.y - sourceRadius * remaining * 0.3, sourceRadius * remaining);
          drawBody(ctx, fusion.source, fusion.x + sourceRadius * remaining, fusion.y + sourceRadius * remaining * 0.3, sourceRadius * remaining);
        } else {
          const p = lifeProgress(fusion.age - delay, VISUAL.flashSeconds);
          const radius = TIER_RADIUS[fusion.result] * (fusion.nova ? 1.6 : 0.6 + p * 0.4);
          // 合体した場所のまわりを明るくにじませる（小さい天体の合体でも目に入るように）
          const glowRadius = Math.max(VISUAL.minGlowRadius, TIER_RADIUS[fusion.result] * VISUAL.glowScale);
          const glow = ctx.createRadialGradient(fusion.x, fusion.y, 0, fusion.x, fusion.y, glowRadius);
          glow.addColorStop(0, theme.text);
          glow.addColorStop(0.35, accent);
          glow.addColorStop(1, 'transparent');
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - p) * 0.7;
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(fusion.x, fusion.y, glowRadius, 0, VISUAL.turn);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          if (!fusion.nova) drawBody(ctx, fusion.result, fusion.x, fusion.y, radius);
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.fillStyle = theme.text;
          ctx.beginPath();
          ctx.arc(fusion.x, fusion.y, radius, 0, VISUAL.turn);
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 12 * (1 - p);
          ctx.beginPath();
          ctx.arc(fusion.x, fusion.y, radius * 1.15, 0, VISUAL.turn);
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    setReduced(on: boolean): void {
      reduced = on;
      if (!on) return;
      for (const flash of flashes) flash.active = false;
      for (const fusion of fusions) {
        if (!fusion.active) continue;
        if (!fusion.emitted) burst(fusion);
        fusion.active = false;
      }
    },
    clear(): void {
      holes.clear();
      for (const fusion of fusions) fusion.active = false;
      for (const flash of flashes) flash.active = false;
      limitAge = Infinity;
    },
  };
}
