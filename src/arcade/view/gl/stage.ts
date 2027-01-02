// WebGL2 の舞台。板の束（星・粒）をためて 1 コマを描き、光のにじみ・光の曲がり・仕上げまで行う。
// 何を置くかは scene.ts が決める。ここは「速く・きれいに描く」だけ。
import {
  FS_BAKE_NEBULA,
  FS_BAKE_NOISE,
  FS_BAKE_PLANET,
  FS_BG,
  FS_BOSS,
  FS_CORE,
  FS_DOWN,
  FS_HOLE,
  FS_PLANET,
  FS_POST,
  FS_SPRITE,
  FS_TEX,
  FS_UP,
  VS_FULL,
  VS_PLANET,
  VS_QUAD,
  VS_SPRITE,
  VS_TEX,
} from './shaders';

export const SPRITE = {
  dot: 0,
  streak: 1,
  ring: 2,
  fire: 3,
  shard: 4,
  laser: 5,
  smoke: 6,
  turret: 7,
  glint: 8,
  arc: 9,
  dash: 10,
  cradle: 11,
  shell: 12,
  missile: 13,
  chevron: 14,
  casing: 15,
  fill: 16,
} as const;

const STRIDE = 12;

export class Batch {
  data: Float32Array;
  count = 0;
  constructor(private readonly cap: number) {
    this.data = new Float32Array(cap * STRIDE);
  }
  clear(): void {
    this.count = 0;
  }
  push(
    a: number, b: number, c: number, d: number,
    e: number, f: number, g: number, h: number,
    i: number, j: number, k: number, l: number,
  ): void {
    if (this.count >= this.cap) return;
    const o = this.count++ * STRIDE;
    const v = this.data;
    v[o] = a; v[o + 1] = b; v[o + 2] = c; v[o + 3] = d;
    v[o + 4] = e; v[o + 5] = f; v[o + 6] = g; v[o + 7] = h;
    v[o + 8] = i; v[o + 9] = j; v[o + 10] = k; v[o + 11] = l;
  }
}

export type HoleDraw = {
  x: number; y: number; r: number; pull: number;
  frenzy: number; open: number; crush: number; seed: number; gain: number;
};
export type BossDraw = {
  x: number; y: number; r: number; dmg: number; hit: number; warn: number; breaking: number; spin: number; hx: number; hy: number;
};
export type Shock = { x: number; y: number; r: number; k: number };
export type Light = { x: number; y: number; z: number; reach: number; r: number; g: number; b: number };
export type TitleDraw = { x: number; y: number; w: number; h: number; hx: number; hy: number; hr: number };

/** 1 コマ分の指示。毎コマ使い回す */
export class Frame {
  time = 0;
  /** 画面の中での核の位置（CSS px）と、1 論理 px の CSS px */
  cx = 0;
  cy = 0;
  scale = 1;
  rot = 0;
  board = 1;
  heat = 0;
  over = 0;
  slam = 0;
  act = 0;
  bgFlash = 0;
  tint: [number, number, number] = [1, 1, 1];
  swarmAngle = 0;
  swarmK = 0;
  swarmFull = 0;
  swarmWarn = 0;
  /** 曲の拍: 進み 0〜1 と強さ */
  beat = 0;
  beatK = 0;
  laserAngles: number[] = [];
  laserInner = 60;
  laserOuter = 346;
  coreShow = 1;
  coreR = 44;
  coreBeat = 0;
  exposure = 1;
  ca = 0;
  curtain = 0;
  sat = 1.08;
  bloom = 1;
  /** 大技・爆発の間だけ 1 へ近づく。ふだんは光の総量を絞る */
  peak = 0;
  flash = 0;
  flashRgb: [number, number, number] = [1, 1, 1];
  flashX = 0;
  flashY = 0;
  holes: HoleDraw[] = [];
  boss: BossDraw | null = null;
  shocks: Shock[] = [];
  lights: Light[] = [];
  title: TitleDraw | null = null;
  readonly planets = new Batch(260);
  /** 星の下 / 星の上 / ブラックホールの手前 */
  readonly under = new Batch(1900);
  readonly over_ = new Batch(4200);
  readonly top = new Batch(1600);
  clear(): void {
    this.planets.clear();
    this.under.clear();
    this.over_.clear();
    this.top.clear();
    this.holes.length = 0;
    this.shocks.length = 0;
    this.lights.length = 0;
    this.laserAngles.length = 0;
    this.boss = null;
    this.title = null;
    this.swarmK = 0;
  }
}

type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };
type Target = { w: number; h: number; tex: WebGLTexture; fbo: WebGLFramebuffer };
type TargetSet = { w: number; h: number; scene: Target; grab: Target; mips: Target[] };

export class GlStage {
  readonly gl: WebGL2RenderingContext;
  private readonly progs = new Map<string, Prog>();
  private readonly noise: WebGLTexture;
  private readonly nebula: WebGLTexture;
  private readonly surf: WebGLTexture;
  private readonly vaoP: WebGLVertexArrayObject;
  private readonly vaoS: WebGLVertexArrayObject;
  private readonly vaoN: WebGLVertexArrayObject;
  private readonly bufP: WebGLBuffer;
  private readonly bufS: WebGLBuffer;
  private main: TargetSet | null = null;
  private readonly minis = new Map<string, TargetSet>();
  private fmt: [number, number, number];
  private titleTex: WebGLTexture | null = null;
  private px = 1;
  lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('webgl2 unavailable');
    this.gl = gl;
    if (gl.getExtension('EXT_color_buffer_float')) this.fmt = [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT];
    else if (gl.getExtension('EXT_color_buffer_half_float')) this.fmt = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
    else throw new Error('float target unavailable');

    this.vaoN = gl.createVertexArray()!;
    this.noise = this.bake(256, 256, FS_BAKE_NOISE, gl.REPEAT);
    this.nebula = this.bake(1024, 1024, FS_BAKE_NEBULA, gl.MIRRORED_REPEAT);
    this.surf = this.bakeSurfaces();
    [this.vaoP, this.bufP] = this.makeInst(260);
    [this.vaoS, this.bufS] = this.makeInst(4200);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    gl.disable(gl.DEPTH_TEST);
    for (const [k, v, f] of [
      ['bg', VS_FULL, FS_BG], ['planet', VS_PLANET, FS_PLANET], ['core', VS_QUAD, FS_CORE], ['hole', VS_QUAD, FS_HOLE],
      ['boss', VS_QUAD, FS_BOSS], ['sprite', VS_SPRITE, FS_SPRITE], ['tex', VS_TEX, FS_TEX], ['down', VS_FULL, FS_DOWN],
      ['up', VS_FULL, FS_UP], ['post', VS_FULL, FS_POST],
    ] as const) {
      this.progs.set(k, this.link(v, f));
    }
  }

  private link(vs: string, fs: string): Prog {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(t)!;
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`shader: ${gl.getShaderInfoLog(sh)}`);
      }
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: (n) => {
        let l = cache.get(n);
        if (l === undefined) {
          l = gl.getUniformLocation(p, n);
          cache.set(n, l);
        }
        return l;
      },
    };
  }

  private bake(w: number, h: number, fs: string, wrap: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(w)) + 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const pr = this.link(VS_FULL, fs);
    gl.useProgram(pr.p);
    gl.bindVertexArray(this.vaoN);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(fbo);
    gl.deleteProgram(pr.p);
    return tex;
  }

  private bakeSurfaces(): WebGLTexture {
    const gl = this.gl;
    const w = 1024;
    const h = 512;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, w, h, 10);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    const pr = this.link(VS_FULL, FS_BAKE_PLANET);
    gl.useProgram(pr.p);
    gl.bindVertexArray(this.vaoN);
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    for (let i = 0; i < 10; i++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, i);
      gl.uniform1i(pr.u('uTier'), i);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.deleteFramebuffer(fbo);
    gl.deleteProgram(pr.p);
    return tex;
  }

  private makeInst(cap: number): [WebGLVertexArrayObject, WebGLBuffer] {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, cap * STRIDE * 4, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return [vao, buf];
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt[0], w, h, 0, this.fmt[1], this.fmt[2], null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { w, h, tex, fbo };
  }

  private makeSet(w: number, h: number): TargetSet {
    const mips: Target[] = [];
    let mw = w;
    let mh = h;
    for (let i = 0; i < 6; i++) {
      mw = Math.max(2, mw >> 1);
      mh = Math.max(2, mh >> 1);
      mips.push(this.target(mw, mh));
    }
    return { w, h, scene: this.target(w, h), grab: this.target(w, h), mips };
  }

  private freeSet(s: TargetSet | null): void {
    if (!s) return;
    for (const t of [s.scene, s.grab, ...s.mips]) {
      this.gl.deleteTexture(t.tex);
      this.gl.deleteFramebuffer(t.fbo);
    }
  }

  /** px = CSS 1px あたりの描画 px */
  resize(cssW: number, cssH: number, px: number): void {
    const w = Math.max(16, Math.round(cssW * px));
    const h = Math.max(16, Math.round(cssH * px));
    this.px = px;
    if (this.canvas.width === w && this.canvas.height === h && this.main) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.freeSet(this.main);
    this.main = this.makeSet(w, h);
  }

  getPx(): number {
    return this.px;
  }

  setTitleImage(src: TexImageSource): void {
    const gl = this.gl;
    if (!this.titleTex) this.titleTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.titleTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** カードの絵など、小さい別の場面を描いて 2D の板へ写す。main を描く前に呼ぶ */
  renderMini(f: Frame, w: number, h: number, out: CanvasRenderingContext2D): void {
    if (this.lost || !this.main) return;
    const mw = Math.min(w, this.canvas.width);
    const mh = Math.min(h, this.canvas.height);
    const key = `${mw}x${mh}`;
    let set = this.minis.get(key);
    if (!set) {
      // カード用と小さな絵用の 2 つだけ持つ
      if (this.minis.size >= 2) {
        const [old] = [...this.minis].filter(([k]) => k !== '128x128');
        if (old) {
          this.freeSet(old[1]);
          this.minis.delete(old[0]);
        }
      }
      set = this.makeSet(mw, mh);
      this.minis.set(key, set);
    }
    this.draw(f, set, 1);
    out.drawImage(this.canvas, 0, this.canvas.height - mh, mw, mh, 0, 0, out.canvas.width, out.canvas.height);
  }

  render(f: Frame): void {
    if (this.lost || !this.main) return;
    this.draw(f, this.main, this.px);
  }

  private cam(pr: Prog, f: Frame, t: TargetSet, px: number): void {
    const gl = this.gl;
    gl.uniform2f(pr.u('uRes'), t.w, t.h);
    gl.uniform2f(pr.u('uCenter'), f.cx * px, f.cy * px);
    gl.uniform3f(pr.u('uCam'), f.scale * px, Math.cos(f.rot), Math.sin(f.rot));
    gl.uniform1f(pr.u('uTime'), f.time);
  }

  private use(n: string): Prog {
    const pr = this.progs.get(n)!;
    this.gl.useProgram(pr.p);
    return pr;
  }

  private bind(unit: number, tex: WebGLTexture, arr = false): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(arr ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex);
  }

  private lights(pr: Prog, f: Frame): void {
    const gl = this.gl;
    const n = Math.min(6, f.lights.length);
    const a = new Float32Array(24);
    const c = new Float32Array(18);
    for (let i = 0; i < n; i++) {
      const l = f.lights[i]!;
      a.set([l.x, l.y, l.z, l.reach], i * 4);
      c.set([l.r, l.g, l.b], i * 3);
    }
    gl.uniform4fv(pr.u('uLit[0]'), a);
    gl.uniform3fv(pr.u('uLitC[0]'), c);
    gl.uniform1i(pr.u('uLitN'), n);
  }

  private sprites(b: Batch, f: Frame, t: TargetSet, px: number): void {
    if (b.count === 0) return;
    const gl = this.gl;
    const pr = this.use('sprite');
    this.cam(pr, f, t, px);
    this.bind(0, this.noise);
    gl.uniform1i(pr.u('uNoise'), 0);
    gl.bindVertexArray(this.vaoS);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufS);
    gl.bufferData(gl.ARRAY_BUFFER, 4200 * STRIDE * 4, gl.DYNAMIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.count * STRIDE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
  }

  private draw(f: Frame, t: TargetSet, px: number): void {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.scene.fbo);
    gl.viewport(0, 0, t.w, t.h);

    // 1. 背景
    let pr = this.use('bg');
    this.cam(pr, f, t, px);
    this.bind(0, this.noise);
    this.bind(1, this.nebula);
    gl.uniform1i(pr.u('uNoise'), 0);
    gl.uniform1i(pr.u('uNeb'), 1);
    gl.uniform1f(pr.u('uHeat'), f.heat);
    gl.uniform1f(pr.u('uOver'), f.over);
    gl.uniform1f(pr.u('uFlash'), f.bgFlash);
    gl.uniform1f(pr.u('uBoard'), f.board);
    gl.uniform1f(pr.u('uSlam'), f.slam);
    gl.uniform3fv(pr.u('uTint'), f.tint);
    gl.uniform4f(pr.u('uSwarm'), f.swarmAngle, f.swarmK, f.swarmFull, f.swarmWarn);
    gl.uniform2f(pr.u('uBeat'), f.beat, f.beatK);
    const la = f.laserAngles;
    gl.uniform4f(pr.u('uLaser'), la[0] ?? 0, la[1] ?? 0, la[2] ?? 0, la[3] ?? 0);
    gl.uniform1i(pr.u('uLaserN'), Math.min(4, la.length));
    gl.uniform2f(pr.u('uLaserR'), f.laserInner, f.laserOuter);
    gl.bindVertexArray(this.vaoN);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 2. 星の下の粒
    this.sprites(f.under, f, t, px);

    // 3. ボス（星の向こう側にそびえる）
    const b = f.boss;
    if (b) {
      pr = this.use('boss');
      this.cam(pr, f, t, px);
      this.bind(0, this.noise);
      this.bind(1, this.surf, true);
      gl.uniform1i(pr.u('uNoise'), 0);
      gl.uniform1i(pr.u('uSurf'), 1);
      this.lights(pr, f);
      gl.uniform4f(pr.u('uQ'), b.x, b.y, b.r, 1.35 + b.dmg * 0.5 + b.breaking * 1.9);
      gl.uniform1f(pr.u('uDmg'), b.dmg);
      gl.uniform1f(pr.u('uHit'), b.hit);
      gl.uniform1f(pr.u('uWarn'), b.warn);
      gl.uniform1f(pr.u('uBreak'), b.breaking);
      gl.uniform1f(pr.u('uSpin'), b.spin);
      gl.uniform2f(pr.u('uHitDir'), b.hx, b.hy);
      gl.bindVertexArray(this.vaoN);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 4. 核
    if (f.coreShow > 0) {
      pr = this.use('core');
      this.cam(pr, f, t, px);
      this.bind(0, this.noise);
      gl.uniform1i(pr.u('uNoise'), 0);
      gl.uniform1f(pr.u('uHeat'), f.heat);
      gl.uniform1f(pr.u('uBeat'), f.coreBeat);
      gl.uniform1f(pr.u('uSlam'), f.slam);
      gl.uniform4f(pr.u('uQ'), 0, 0, f.coreR * f.coreShow * (1 + f.coreBeat * 0.07), 3.3);
      gl.bindVertexArray(this.vaoN);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 5. 星
    if (f.planets.count > 0) {
      pr = this.use('planet');
      this.cam(pr, f, t, px);
      this.bind(0, this.noise);
      this.bind(1, this.surf, true);
      gl.uniform1i(pr.u('uNoise'), 0);
      gl.uniform1i(pr.u('uSurf'), 1);
      this.lights(pr, f);
      gl.bindVertexArray(this.vaoP);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP);
      gl.bufferData(gl.ARRAY_BUFFER, 260 * STRIDE * 4, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.planets.data, 0, f.planets.count * STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.planets.count);
    }

    // 6. 武器・粒
    this.sprites(f.over_, f, t, px);

    // 7. 題字（穴の前に置いて曲げる）
    if (f.title && this.titleTex) {
      pr = this.use('tex');
      this.cam(pr, f, t, px);
      this.bind(0, this.noise);
      this.bind(1, this.titleTex);
      gl.uniform1i(pr.u('uNoise'), 0);
      gl.uniform1i(pr.u('uTex'), 1);
      const d = f.title;
      gl.uniform4f(pr.u('uT'), d.x * px, d.y * px, d.w * px, d.h * px);
      gl.uniform3f(pr.u('uHot'), d.hx * px, d.hy * px, d.hr * px);
      gl.uniform3f(pr.u('uTc'), 0.93, 0.91, 0.86);
      gl.bindVertexArray(this.vaoN);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 8. ブラックホール。今までの絵を写し取り、曲げて貼り直す
    for (const h of f.holes) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.scene.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.grab.fbo);
      gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.scene.fbo);
      pr = this.use('hole');
      this.cam(pr, f, t, px);
      this.bind(0, this.noise);
      this.bind(1, t.grab.tex);
      gl.uniform1i(pr.u('uNoise'), 0);
      gl.uniform1i(pr.u('uGrab'), 1);
      const ext = Math.max(4.6, (h.pull / h.r) * 1.05);
      gl.uniform4f(pr.u('uQ'), h.x, h.y, h.r, ext);
      gl.uniform1f(pr.u('uPull'), ext * 0.95);
      gl.uniform1f(pr.u('uFrenzy'), h.frenzy);
      gl.uniform1f(pr.u('uOpen'), h.open);
      gl.uniform1f(pr.u('uCrush'), h.crush);
      gl.uniform1f(pr.u('uSeed'), h.seed);
      gl.uniform1f(pr.u('uGain'), h.gain);
      gl.bindVertexArray(this.vaoN);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 9. いつでも見えなければいけない物（発射台・狙い・点の粒）
    this.sprites(f.top, f, t, px);
    gl.disable(gl.BLEND);

    // 10. 光のにじみ
    gl.bindVertexArray(this.vaoN);
    pr = this.use('down');
    gl.uniform1i(pr.u('uSrc'), 0);
    let src = t.scene;
    for (let i = 0; i < t.mips.length; i++) {
      const m = t.mips[i]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo);
      gl.viewport(0, 0, m.w, m.h);
      this.bind(0, src.tex);
      gl.uniform2f(pr.u('uPx'), 1 / src.w, 1 / src.h);
      gl.uniform1f(pr.u('uFirst'), i === 0 && f.curtain < 0.01 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = m;
    }
    pr = this.use('up');
    gl.uniform1i(pr.u('uSrc'), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = t.mips.length - 1; i > 0; i--) {
      const s = t.mips[i]!;
      const d = t.mips[i - 1]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo);
      gl.viewport(0, 0, d.w, d.h);
      this.bind(0, s.tex);
      gl.uniform2f(pr.u('uPx'), 1 / s.w, 1 / s.h);
      gl.uniform1f(pr.u('uK'), 0.86);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    // 11. 仕上げ
    pr = this.use('post');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, t.w, t.h);
    this.bind(0, t.scene.tex);
    this.bind(1, t.mips[0]!.tex);
    this.bind(2, this.noise);
    this.bind(3, t.mips[2]!.tex);
    this.bind(4, t.mips[5]!.tex);
    gl.uniform1i(pr.u('uWide'), 4);
    gl.uniform1f(pr.u('uPeak'), f.peak);
    gl.uniform1i(pr.u('uScene'), 0);
    gl.uniform1i(pr.u('uBloom'), 1);
    gl.uniform1i(pr.u('uNoise'), 2);
    gl.uniform1i(pr.u('uBlur'), 3);
    gl.uniform2f(pr.u('uRes'), t.w, t.h);
    gl.uniform1f(pr.u('uTime'), f.time);
    gl.uniform1f(pr.u('uHeat'), f.board > 0 ? f.heat : 0);
    gl.uniform1f(pr.u('uExpo'), f.exposure);
    gl.uniform1f(pr.u('uCa'), f.ca);
    gl.uniform1f(pr.u('uCurtain'), f.curtain);
    gl.uniform1f(pr.u('uBloomK'), f.curtain < 0.01 ? 0.085 * f.bloom : 0);
    gl.uniform1f(pr.u('uSat'), f.sat);
    const c = Math.cos(f.rot);
    const s = Math.sin(f.rot);
    const k = f.scale * px;
    const toX = (x: number, y: number): number => (c * x - s * y) * k + f.cx * px;
    const toY = (x: number, y: number): number => (s * x + c * y) * k + f.cy * px;
    const sh = new Float32Array(16);
    const sn = Math.min(4, f.shocks.length);
    for (let i = 0; i < sn; i++) {
      const q = f.shocks[i]!;
      sh.set([toX(q.x, q.y), toY(q.x, q.y), q.r * k, q.k * k], i * 4);
    }
    const pit = new Float32Array(6);
    f.holes.slice(0, 2).forEach((h, i) => {
      if (h.open > 0.9 && h.crush < 0.05) pit.set([toX(h.x, h.y), toY(h.x, h.y), h.r * k], i * 3);
    });
    gl.uniform3fv(pr.u('uPit[0]'), pit);
    gl.uniform4fv(pr.u('uShock[0]'), sh);
    gl.uniform1i(pr.u('uShockN'), sn);
    gl.uniform4f(pr.u('uFlash'), f.flashRgb[0], f.flashRgb[1], f.flashRgb[2], f.flash);
    gl.uniform2f(pr.u('uFlashAt'), toX(f.flashX, f.flashY), toY(f.flashX, f.flashY));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.freeSet(this.main);
    for (const s of this.minis.values()) this.freeSet(s);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
