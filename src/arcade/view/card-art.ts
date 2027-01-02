// カード用の「その場で動く」ギミックイラスト（全 12 種＋相方・所持ミニアイコン）。
// 文字を読まなくても 1 秒で何の武器か分かる太線・1 色＋白芯のアニメーション描画。
import type { AnyCardId } from './catalog';
import { CARD_CATALOG } from './catalog';
import { ARCADE_COLORS, TAU, TIER_COLORS } from './palette';

/** カード中央に大きく描く動くイラスト（幅 w × 高さ h のローカル座標で描画） */
export function drawCardArt(
  ctx: CanvasRenderingContext2D,
  id: AnyCardId,
  w: number,
  h: number,
  t: number,
): void {
  const meta = CARD_CATALOG[id];
  const accent = meta.accent;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // 背景（深宇宙黒＋控えめな計器十字線）
  ctx.fillStyle = '#070911';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const u = Math.min(w, h) * 0.44;

  ctx.strokeStyle = 'rgba(200, 214, 240, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - u * 1.15, cy);
  ctx.lineTo(cx + u * 1.15, cy);
  ctx.moveTo(cx, cy - u * 1.05);
  ctx.lineTo(cx, cy + u * 1.05);
  ctx.arc(cx, cy, u * 0.86, 0, TAU);
  ctx.stroke();

  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (id) {
    case 'rapid': {
      // 連射砲: 左から右へ高速で連なって飛ぶ弾列と発射口フラッシュ
      ctx.fillStyle = '#151b2b';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.fillRect(-u * 1.02, -u * 0.24, u * 0.42, u * 0.48);
      ctx.strokeRect(-u * 1.02, -u * 0.24, u * 0.42, u * 0.48);
      const fireBeat = (t * 6) % 1;
      // 発射口閃光
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 1 - fireBeat;
      ctx.beginPath();
      ctx.arc(-u * 0.56, 0, u * (0.14 + fireBeat * 0.14), 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      // 5 発の連射弾
      for (let i = 0; i < 5; i++) {
        const p = (t * 1.9 + i / 5) % 1;
        const bx = -u * 0.52 + p * u * 1.58;
        const by = Math.sin(i * 2.1) * u * 0.06;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(bx - u * 0.26, by);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, u * 0.13, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      break;
    }

    case 'turret': {
      // 自動砲台: 外周リングを回る 3 基の砲台が中央の星を狙い撃つ
      ctx.strokeStyle = 'rgba(200, 214, 240, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.8, 0, TAU);
      ctx.stroke();

      // 中央の星
      ctx.fillStyle = TIER_COLORS[2]!;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.22, 0, TAU);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const a = t * 0.9 + (i * TAU) / 3;
        const tx = Math.cos(a) * u * 0.8;
        const ty = Math.sin(a) * u * 0.8;
        const shotP = (t * 1.4 + i * 0.33) % 1;

        // 弾丸
        const sx = tx * (1 - shotP * 0.72);
        const sy = ty * (1 - shotP * 0.72);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, u * 0.08, 0, TAU);
        ctx.fill();

        // 砲台本体
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a + Math.PI);
        ctx.fillStyle = '#121622';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.6;
        ctx.fillRect(0, -u * 0.09, u * 0.28, u * 0.18);
        ctx.strokeRect(0, -u * 0.09, u * 0.28, u * 0.18);
        ctx.beginPath();
        ctx.arc(0, 0, u * 0.16, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'multi': {
      // 三方弾: 扇状に 5 方向へ弾が弾け飛ぶ
      const p = (t * 1.35) % 1;
      const originY = u * 0.72;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, originY, u * 0.15, 0, TAU);
      ctx.fill();

      const angles = [-0.62, -0.31, 0, 0.31, 0.62];
      for (let i = 0; i < angles.length; i++) {
        const a = -Math.PI / 2 + angles[i]!;
        const r0 = u * 0.18;
        const r1 = u * (0.35 + p * 1.15);
        const ex = Math.cos(a) * r1;
        const ey = originY + Math.sin(a) * r1;
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.45 + 0.55 * (1 - p);
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, originY + Math.sin(a) * r0);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = i % 2 === 0 ? accent : '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, u * 0.12, 0, TAU);
        ctx.fill();
      }
      break;
    }

    case 'rain': {
      // 星の雨: 上から降り注ぐ光粒と着弾の閃き
      for (let i = 0; i < 7; i++) {
        const p = (t * 1.45 + i * 0.19) % 1;
        const x = ((i - 3) / 3.2) * u * 0.95;
        const y = -u * 0.9 + p * u * 1.65;
        const col = TIER_COLORS[i % 4]!;
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(x, y - u * 0.28);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, u * 0.11, 0, TAU);
        ctx.fill();
        if (p > 0.85) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.globalAlpha = (1 - p) * 6;
          ctx.beginPath();
          ctx.arc(x, u * 0.74, u * (0.12 + (p - 0.85) * 1.4), 0, TAU);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'laser': {
      // 回転光線: 太い光の棒 2 本が回転し、外周の小星を切る
      const ang = t * 1.85;
      for (let i = 0; i < 5; i++) {
        const sa = (i / 5) * TAU + 0.4;
        const sx = Math.cos(sa) * u * 0.68;
        const sy = Math.sin(sa) * u * 0.68;
        const diff = Math.abs(Math.atan2(Math.sin(sa - ang), Math.cos(sa - ang)));
        const hit = diff < 0.28 || Math.abs(diff - Math.PI) < 0.28;
        ctx.fillStyle = hit ? '#ffffff' : TIER_COLORS[i % 3]!;
        ctx.beginPath();
        ctx.arc(sx, sy, u * (hit ? 0.16 : 0.11), 0, TAU);
        ctx.fill();
      }
      for (const side of [0, Math.PI]) {
        const a = ang + side;
        const x0 = Math.cos(a) * u * 0.22;
        const y0 = Math.sin(a) * u * 0.22;
        const x1 = Math.cos(a) * u * 0.96;
        const y1 = Math.sin(a) * u * 0.96;
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.fillStyle = '#090c14';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'missile': {
      // 追尾弾: 弧を描いて煙の尾を引きながら目標を爆破
      const p = (t * 1.15) % 1;
      const targetX = u * 0.58;
      const targetY = -u * 0.36;

      // 目標の星
      ctx.fillStyle = TIER_COLORS[0]!;
      ctx.beginPath();
      ctx.arc(targetX, targetY, u * 0.17, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(targetX, targetY, u * 0.27, 0, TAU);
      ctx.stroke();

      if (p < 0.78) {
        const f = p / 0.78;
        // 2 次ベジェ曲線で追尾軌道
        const sx = -u * 0.72;
        const sy = u * 0.52;
        const cx1 = -u * 0.4;
        const cy1 = -u * 0.75;
        for (let k = 0; k < 10; k++) {
          const tf = Math.max(0, f - k * 0.055);
          const inv = 1 - tf;
          const px = inv * inv * sx + 2 * inv * tf * cx1 + tf * tf * targetX;
          const py = inv * inv * sy + 2 * inv * tf * cy1 + tf * tf * targetY;
          ctx.fillStyle = k < 3 ? accent : '#cfd8ea';
          ctx.globalAlpha = (1 - k / 10) * 0.55;
          ctx.beginPath();
          ctx.arc(px, py, u * (0.06 + k * 0.01), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        const inv = 1 - f;
        const mx = inv * inv * sx + 2 * inv * f * cx1 + f * f * targetX;
        const my = inv * inv * sy + 2 * inv * f * cy1 + f * f * targetY;
        const dx = 2 * inv * (cx1 - sx) + 2 * f * (targetX - cx1);
        const dy = 2 * inv * (cy1 - sy) + 2 * f * (targetY - cy1);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.fillStyle = accent;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(u * 0.22, 0);
        ctx.lineTo(-u * 0.14, -u * 0.12);
        ctx.lineTo(-u * 0.08, 0);
        ctx.lineTo(-u * 0.14, u * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // 爆発リング
        const bf = (p - 0.78) / 0.22;
        ctx.strokeStyle = ARCADE_COLORS.warn;
        ctx.lineWidth = 5 * (1 - bf * 0.6);
        ctx.globalAlpha = 1 - bf;
        ctx.beginPath();
        ctx.arc(targetX, targetY, u * (0.18 + bf * 0.58), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      break;
    }

    case 'magnet': {
      // 重力磁石: 2 つの同じ星が電磁アークで引き寄せられ合体する
      const p = (t * 1.1) % 1;
      const pull = p < 0.72 ? p / 0.72 : 1;
      const sep = u * (0.72 - pull * 0.56);

      // 引き線
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.moveTo(-sep, 0);
      ctx.lineTo(sep, 0);
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-sep, 0);
      ctx.lineTo(sep, 0);
      ctx.stroke();

      // 中央の U 字磁石シルエット（上部）
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -u * 0.34, u * 0.32, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-u * 0.32, -u * 0.34);
      ctx.lineTo(-u * 0.32, -u * 0.16);
      ctx.moveTo(u * 0.32, -u * 0.34);
      ctx.lineTo(u * 0.32, -u * 0.16);
      ctx.stroke();

      if (p < 0.72) {
        ctx.fillStyle = TIER_COLORS[3]!;
        ctx.beginPath();
        ctx.arc(-sep, u * 0.22, u * 0.2, 0, TAU);
        ctx.arc(sep, u * 0.22, u * 0.2, 0, TAU);
        ctx.fill();
      } else {
        const bf = (p - 0.72) / 0.28;
        ctx.fillStyle = TIER_COLORS[4]!;
        ctx.beginPath();
        ctx.arc(0, u * 0.22, u * (0.28 + Math.sin(bf * Math.PI) * 0.1), 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 1 - bf;
        ctx.beginPath();
        ctx.arc(0, u * 0.22, u * (0.28 + bf * 0.45), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      break;
    }

    case 'hole': {
      // 吸込穴: 真っ黒な大きな渦と吸い込まれる星々＋跳ねる数字
      const pulse = 1 + 0.08 * Math.sin(t * 9);
      const r = u * 0.38 * pulse;
      for (let arm = 0; arm < 5; arm++) {
        const a0 = t * 2.6 + (arm / 5) * TAU;
        ctx.strokeStyle = arm % 2 === 0 ? ARCADE_COLORS.warn : accent;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
          const rr = r + (u * 0.92 - r) * (1 - f);
          const a = a0 + f * 2.4;
          const px = Math.cos(a) * rr;
          const py = Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      // 吸い込まれる星
      const sp = (t * 1.6) % 1;
      const sr = u * (0.9 - sp * 0.56);
      const sa = sp * 4.2;
      ctx.fillStyle = TIER_COLORS[1]!;
      ctx.beginPath();
      ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, u * 0.11 * (1 - sp * 0.4), 0, TAU);
      ctx.fill();
      break;
    }

    case 'gatling': {
      // 進化: 重力機関砲（金の超連射が磁石カーブで同じ星へ次々吸着）
      for (let i = 0; i < 6; i++) {
        const p = (t * 2.2 + i / 6) % 1;
        const x = -u * 0.85 + p * u * 1.45;
        const y = Math.sin(p * Math.PI) * (i % 2 === 0 ? -u * 0.35 : u * 0.35);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x - u * 0.22, y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, u * 0.1, 0, TAU);
        ctx.fill();
      }
      // 吸着先の輝く大星
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(u * 0.62, 0, u * (0.28 + 0.08 * Math.sin(t * 12)), 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(u * 0.62, 0, u * 0.18, 0, TAU);
      ctx.fill();
      break;
    }

    case 'fortress': {
      // 進化: 衛星要塞（6 基の金砲台が輪を回り追尾弾も飛ぶ）
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.78, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        const a = t * 1.2 + (i * TAU) / 6;
        const tx = Math.cos(a) * u * 0.78;
        const ty = Math.sin(a) * u * 0.78;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a + Math.PI);
        ctx.fillStyle = accent;
        ctx.fillRect(0, -u * 0.07, u * 0.24, u * 0.14);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, u * 0.12, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // 中心の爆閃
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      const p = (t * 2) % 1;
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.arc(0, 0, u * (0.14 + p * 0.36), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }

    case 'devour': {
      // 進化: 暴食の穴（金の縁の巨大ブラックホールへ星の雨が降り注ぐ）
      for (let i = 0; i < 6; i++) {
        const p = (t * 1.8 + i / 6) % 1;
        const a = (i / 6) * TAU + t * 0.7;
        const r = u * (0.98 - p * 0.6);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r + u * 0.2), Math.sin(a) * (r + u * 0.2));
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
        ctx.fillStyle = TIER_COLORS[i % 4]!;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, u * 0.09, 0, TAU);
        ctx.fill();
      }
      const hr = u * (0.42 + 0.06 * Math.sin(t * 10));
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, hr + 3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(0, 0, hr, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, hr, 0, TAU);
      ctx.stroke();
      break;
    }

    case 'starfan': {
      // 進化: 星光の扇（5 方向扇弾のあと極太の金光線が一直線に走る）
      const p = (t * 1.4) % 1;
      const oy = u * 0.72;
      const angles = [-0.56, -0.28, 0, 0.28, 0.56];
      for (const off of angles) {
        const a = -Math.PI / 2 + off;
        const len = u * (0.4 + p * 1.15);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(0, oy);
        ctx.lineTo(Math.cos(a) * len, oy + Math.sin(a) * len);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, oy);
        ctx.lineTo(Math.cos(a) * len, oy + Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
  }

  ctx.restore();
}

/** 所持カード一覧・進化相方バッジ用の簡易静的アイコン（32×32 など） */
export function drawCardMiniIcon(ctx: CanvasRenderingContext2D, id: AnyCardId, size: number): void {
  drawCardArt(ctx, id, size, size, 0.42);
}
