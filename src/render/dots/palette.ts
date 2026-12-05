// 点の盤面の色（docs/DESIGN.md）。背景は黒に近い紺、絵は点だけで描く。
export const BACKGROUND = '#05060a';
export const DUST = '#c8d2eb';
export const INK = '#eeede8';
export const LABEL = '#a8a79f';
/** 恒星の温度の順（赤い小さな物 → 青白い大きな物）。Tier の色 */
export const STELLAR = ['#ff5a3c', '#ff8a45', '#ffb35c', '#ffd88a', '#fff1d0', '#f2f4ff', '#cfdcff', '#a9c2ff', '#8fb0ff'] as const;
/** 虹の彗星だけが使う色。ほかの物には使わない（虹は彗星の印） */
export const RAINBOW = ['#ff5a5a', '#ffa23c', '#ffe45c', '#6cf08a', '#5cc8ff', '#8a7dff', '#e07dff'] as const;
/** 背景の格子の間隔（論理 px）。盤面 960 に 80 列 */
export const FIELD_PITCH = 12;
export const TAU = Math.PI * 2;
