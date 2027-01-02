// WebGL2 の描き方（GLSL）。外部ライブラリなし。
// 約束: 光は「核・恒星・爆発・武器」からだけ来る。飾りの発光は置かない。
// 座標は types.ts と同じ論理 px（核が原点、y は下向き）。色は HDR（1 を越えた所だけがにじむ）。

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
#define TAU 6.28318530718
#define PI 3.14159265359
`;

/** 画面全体を覆う三角形 */
export const VS_FULL = `${HEAD}
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const CAM = `
uniform vec2 uRes;
uniform vec2 uCenter;
uniform vec3 uCam; // 1 論理 px の画素数, cos, sin
vec4 worldToClip(vec2 w){
  vec2 p = mat2(uCam.y, uCam.z, -uCam.z, uCam.y) * w * uCam.x + uCenter;
  vec2 n = p / uRes * 2.0 - 1.0;
  return vec4(n.x, -n.y, 0.0, 1.0);
}
vec2 pxToWorld(vec2 px){
  vec2 q = (px - uCenter) / uCam.x;
  return mat2(uCam.y, -uCam.z, uCam.z, uCam.y) * q;
}
`;
const FRAG = `
vec2 fragPx(){ return vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y); }
`;

// ───────── 起動時に 1 回だけ焼く模様 ─────────

const HASH = `
float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm3(vec3 p, int o){ float a=.5, s=0.; for(int i=0;i<o;i++){ s+=a*vn3(p); p=p*2.03+17.1; a*=.5; } return s; }
vec2 voro3(vec3 p){
  vec3 i=floor(p), f=fract(p); float d1=9., d2=9.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
    vec3 g=vec3(x,y,z); vec3 o=h33(i+g); float d=length(g+o-f);
    if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;
  }
  return vec2(d1,d2-d1);
}
`;

/** くり返せる雑音。R: 雲 G: 別の雲 B: 筋（ひだ） A: 細かい粒 */
export const FS_BAKE_NOISE = `${HEAD}${HASH}
in vec2 vUv; out vec4 o;
float vt(vec2 p, float per){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  #define H(a) h21(mod(i+a, per) + per*3.7)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);
}
float ft(vec2 uv, float per){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vt(uv*per,per); per*=2.; a*=.5; } return s; }
float rt(vec2 uv, float per){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*(1.-abs(vt(uv*per,per)*2.-1.)); per*=2.; a*=.5; } return s; }
void main(){ vec2 u=vUv; o=vec4(ft(u,4.), ft(u+.37,8.), pow(rt(u+.11,6.),2.), h21(floor(u*256.))); }`;

/** 星の表面（正距円筒）。rgb = 地の色、a = 自分で光る所・ひび */
export const FS_BAKE_PLANET = `${HEAD}${HASH}
in vec2 vUv; out vec4 o; uniform int uTier;
void main(){
  float lon=vUv.x*TAU, lat=(vUv.y-.5)*PI;
  vec3 d=vec3(cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon));
  vec3 c=vec3(0.); float e=0.;
  if(uTier==0){ // 溶けた岩: 黒い殻の割れ目から赤い光
    vec2 v=voro3(d*3.1+2.); float n=fbm3(d*6.,4);
    c=mix(vec3(.26,.045,.03),vec3(.86,.17,.10),smoothstep(.3,.72,n));
    e=smoothstep(.16,.02,v.y+(n-.5)*.14);
    c*=.75+.4*smoothstep(.0,.5,v.x);
  } else if(uTier==1){ // 硫黄の月: 黄に焦げた噴火口
    float n=fbm3(d*4.+5.,5); vec2 v=voro3(d*3.4+9.);
    c=mix(vec3(.99,.83,.18),vec3(1.,.93,.60),smoothstep(.45,.7,n));
    float crat=smoothstep(.30,.20,v.x); float rim=smoothstep(.40,.31,v.x)-crat;
    c=mix(c,vec3(.52,.22,.04),crat*.85); c+=rim*vec3(.10,.07,.02);
    c=mix(c,vec3(.93,.52,.08),smoothstep(.52,.38,n)*.6);
  } else if(uTier==2){ // 緑の星: 陸・海・白い雲
    float n=fbm3(d*2.6+1.3,6); float cl=fbm3(vec3(d.x*3.,d.y*6.,d.z*3.)+fbm3(d*3.,3)*1.6+8.,5);
    c=mix(vec3(.01,.26,.24),vec3(.10,.72,.28),smoothstep(.47,.52,n));
    c=mix(c,vec3(.42,.86,.34),smoothstep(.56,.68,n));
    c=mix(c,vec3(.93,1.,.95),smoothstep(.54,.68,cl)*.88);
  } else if(uTier==3){ // 氷の海: 青に白いひび
    float n=fbm3(d*3.+4.,5); vec2 v=voro3(d*2.6+n*1.2);
    c=mix(vec3(.01,.26,.72),vec3(.10,.62,.98),smoothstep(.3,.66,n));
    c=mix(c,vec3(.80,.96,1.),smoothstep(.10,.015,v.y)*.85);
    c=mix(c,vec3(.90,.98,1.),smoothstep(.74,.84,abs(d.y)+(n-.5)*.3));
  } else if(uTier==4){ // 桃色のガスの星: 流れる帯
    float w=fbm3(d*vec3(3.,5.,3.)+3.,5); float b=d.y*6.5+(w-.5)*2.6; float s=.5+.5*sin(b*1.9);
    c=mix(vec3(.86,.18,.47),vec3(1.,.62,.80),s);
    c=mix(c,vec3(1.,.90,.90),smoothstep(.82,.99,s)*.8);
    c=mix(c,vec3(.52,.07,.36),smoothstep(.16,.0,s)*.75);
  } else if(uTier==5){ // 大きな縞の星: 嵐の目
    vec3 q=d; float w=fbm3(q*vec3(3.,9.,3.)+7.,6);
    vec3 sp=normalize(vec3(.9,-.36,.2)); float ds=length((d-sp)*vec3(1.,1.9,1.));
    float sw=smoothstep(.42,.0,ds);
    float b=d.y*9.+(w-.5)*(2.+sw*9.); float s=.5+.5*sin(b*1.7+sin(d.y*23.)*.6);
    c=mix(vec3(.68,.24,.05),vec3(1.,.62,.20),s);
    c=mix(c,vec3(1.,.88,.66),smoothstep(.78,1.,s)*.85);
    c=mix(c,vec3(.95,.22,.06),smoothstep(.30,.18,ds)); c=mix(c,vec3(1.,.80,.62),smoothstep(.37,.32,ds)*smoothstep(.27,.32,ds));
  } else if(uTier==6){ // 紫の恒星: 暗い球の中を走る稲妻の網
    float n=fbm3(d*3.+2.,6); vec3 wp=vec3(fbm3(d*4.+1.,4),fbm3(d*4.+5.,4),fbm3(d*4.+9.,4))-.5; vec2 v=voro3(d*2.1+wp*1.5); vec2 v2=voro3(d*5.2+wp*2.2);
    float g=pow(1.-smoothstep(0.,.20,v.y),2.2)+.42*pow(1.-smoothstep(0.,.15,v2.y),2.); c=vec3(clamp(g,0.,1.),n,0.); e=1.;
  } else if(uTier<9){ // 恒星: 湧き上がる粒と筋（明るさだけ）
    float f=uTier==6?7.:uTier==7?8.5:10.; vec2 v=voro3(d*f+fbm3(d*4.,3)*1.3); float n=fbm3(d*3.+float(uTier)*4.,6);
    float g=smoothstep(.02,.34,v.y)*.55+n*.75; float spot=smoothstep(.36,.25,fbm3(d*2.2+float(uTier)*9.,4));
    c=vec3(g,n,spot); e=1.;
  } else { // ボス: 割れる殻。a = ひびまでの近さ
    float n=fbm3(d*3.2,6); vec2 v=voro3(d*2.3+(n-.5)*1.5); vec2 v2=voro3(d*6.5+n*2.);
    c=mix(vec3(.055,.05,.062),vec3(.30,.235,.21),smoothstep(.3,.72,n));
    c*=.55+.7*smoothstep(0.,.22,v2.y); c*=.6+.55*smoothstep(.0,.3,v.y);
    e=max(1.-smoothstep(0.,.42,v.y), (1.-smoothstep(0.,.20,v2.y))*.55);
  }
  o=vec4(c,e);
}`;

/** 遠くの宇宙: 天の川の帯と暗い塵 */
export const FS_BAKE_NEBULA = `${HEAD}${HASH}
in vec2 vUv; out vec4 o;
void main(){
  vec2 p=(vUv-.5)*2.; float a=-.55; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  vec3 s=vec3(q*1.7,3.); vec3 wv=vec3(fbm3(s+1.,5),fbm3(s+9.,5),fbm3(s+4.,4))-.5;
  float band=exp(-pow((q.y+wv.x*.9)*1.9,2.));
  float gas=fbm3(vec3(q*2.6+wv.xy*1.9,7.),7); float dust=fbm3(vec3(q*4.2+wv.yz*2.3,1.),7);
  vec3 c=vec3(.006,.008,.016);
  c+=vec3(.040,.060,.110)*pow(gas,1.6)*1.1;
  c+=band*vec3(.32,.20,.115)*pow(gas,2.)*1.6;
  c+=band*band*vec3(.42,.34,.26)*pow(gas,4.)*3.;
  c+=vec3(.05,.13,.15)*pow(fbm3(vec3(q*1.5-wv.zx*1.6,12.),6),3.)*2.6*(1.-band*.6);
  c*=mix(1.,.16,band*smoothstep(.44,.62,dust));
  float st=pow(h21(floor(vUv*1024.)),900.)*band; c+=st*.5;
  o=vec4(sqrt(max(c,0.)),1.);
}`;

// ───────── 背景（遠い宇宙・塵の円盤・限界の輪） ─────────

export const FS_BG = `${HEAD}${CAM}${FRAG}${HASH}
in vec2 vUv; out vec4 o;
uniform sampler2D uNeb, uNoise;
uniform float uTime, uHeat, uOver, uFlash, uBoard, uAct, uSlam;
uniform vec4 uSwarm; // 向き, 強さ, 全周か, 予告 1 → 来ている 0
uniform vec2 uBeat; // 曲の拍（進み 0〜1, 強さ）
uniform vec4 uLaser; uniform int uLaserN; uniform vec2 uLaserR;
uniform vec3 uTint;
float stars(vec2 p, float cell, float th, float sz){
  vec2 i=floor(p/cell); vec2 r=h22(i+cell); float on=step(th,h21(i*1.7+cell));
  vec2 d=(fract(p/cell)-(.2+.6*r))*cell; float tw=.75+.25*sin(uTime*(1.+r.x*3.)+r.y*40.);
  return on*tw*exp(-dot(d,d)/(sz*sz))*(.3+r.y*r.y*2.2);
}
void main(){
  vec2 px=fragPx(); vec2 w=pxToWorld(px);
  float mx=max(uRes.x,uRes.y); vec2 n=(px-uRes*.5)/mx; float a=uTime*.006; n=mat2(cos(a),sin(a),-sin(a),cos(a))*n;
  vec3 neb=texture(uNeb,n*.72+.5).rgb; { float nl=dot(pow(neb,vec3(3.)),vec3(.34)); float hu=texture(uNoise,n*1.1+.13).r; float hv=texture(uNoise,n*.63+.57).g;
    neb=nl*mix(vec3(.05,.25,.50),mix(vec3(.50,.13,.14),vec3(.62,.33,.15),smoothstep(.42,.62,hv)),smoothstep(.42,.60,hu))*.85; }
  float scl=uRes.y/900.; vec2 sp=(n*mx)/scl;
  vec3 c=neb*(1.25+uFlash*2.5)*uTint;
  c+=vec3(.80,.88,1.)*stars(sp,34.,.55,.72)*.5+vec3(1.,.90,.78)*stars(sp*1.02+91.,86.,.45,1.15)*1.1;
  float r=length(w), ang=atan(w.y,w.x);
  if(uBoard>0. && r<520.){
    // 星が生まれる塵の円盤。限界の輪までが「積んでよい場所」
    float u=ang/TAU;
    float s1=texture(uNoise,vec2(u*2.-uTime*.012-r*.0011, r*.0062)).r;
    float s2=texture(uNoise,vec2(u*3.-uTime*.021+r*.0016, r*.021)).b;
    float gap=texture(uNoise,vec2(.31, r*.0043+.2)).g;
    float in1=smoothstep(324.,312.,r), out1=smoothstep(455.,330.,r)*(1.-in1);
    float dens=(s1*.9+s2*.5)*smoothstep(.34,.62,gap+.14)*1.1+.06;
    vec3 cool=vec3(.014,.019,.030), hot=vec3(.20,.026,.006);
    vec3 dc=mix(cool,hot,smoothstep(.25,1.,uHeat));
    float core=exp(-max(r-40.,0.)/95.);
    vec3 lc=mix(vec3(.10,.15,.27),vec3(.85,.20,.04),smoothstep(.15,.9,uHeat));
    c=mix(c,c*.30,in1*uBoard);
    c+=uBoard*(dens*(in1*1.2+out1*.35)*(dc+lc*core*1.3));
    c+=uBoard*uSlam*in1*vec3(.16,.62,1.05)*pow(texture(uNoise,vec2(u*16.+r*.0016,r*.0011+uTime*.9)).r,3.)*1.7*smoothstep(30.,300.,r);
    // 限界の輪。熱がたまると上から時計回りに赤く埋まり、一周で暴走
    float px1=1./uCam.x; float d=abs(r-320.);
    float top=fract((ang+PI*.5)/TAU+1.); float fill=step(top,uHeat)*step(.005,uHeat);
    float pulse=uOver>0.?.75+.35*sin(uTime*11.):1.;
    float line=smoothstep(1.3+px1,1.3-px1*.3,d);
    c+=uBoard*line*vec3(.95,.62,.40)*.52*(1.-fill);
    float thick=smoothstep(4.2+px1,4.2-px1,d);
    c+=uBoard*fill*thick*vec3(2.5,.42,.07)*pulse*(.8+uHeat*.6);
    float fl=texture(uNoise,vec2(u*9.,(r-320.)*.006-uTime*.55)).r; float fh=(r-320.)/mix(18.,62.,uHeat);
    c+=uBoard*fill*step(320.,r)*smoothstep(.0,.25,fl-.28-fh*.45)*exp(-fh*1.8)*vec3(1.7,.30,.04)*(.4+uHeat*1.1);
    c+=uBoard*uOver*exp(-d*.045)*vec3(.55,.05,.01)*pulse;
    // 撃つ軌道
    float tick=smoothstep(.55,.45,abs(fract(u*120.)-.5)*2.);
    c+=uBoard*smoothstep(.9+px1,.9-px1*.3,abs(r-425.))*tick*vec3(.55,.62,.75)*.42;
    { float br=44.+uBeat.x*300.; float bw=exp(-pow((r-br)/26.,2.)); c+=uBoard*in1*uBeat.y*bw*(1.-uBeat.x)*(dens*.9+.12)*(lc*1.1+vec3(.02,.03,.05)); c+=uBoard*uBeat.y*line*exp(-uBeat.x*5.)*vec3(.9,.62,.42)*.55; }
    // 光線の焼け跡
    for(int i=0;i<uLaserN;i++){
      float b=mod(uLaser[i]-ang,TAU); float k=exp(-b*4.2)*smoothstep(uLaserR.x,uLaserR.x+30.,r)*smoothstep(uLaserR.y+14.,uLaserR.y-20.,r);
      float em=texture(uNoise,w*.0065).b; c+=uBoard*k*(vec3(.10,.30,.46)+vec3(1.9,.52,.08)*pow(em,2.2)*(.3+exp(-b*1.5)));
    }
  }
  if(uSwarm.y>0.){
    float da=abs(atan(sin(ang-uSwarm.x),cos(ang-uSwarm.x))); float m=max(uSwarm.z,smoothstep(.62,.50,da));
    // 遠くから押し寄せる赤い塵の波と、内向きのやじり
    float lan=ang-uSwarm.x; float cell=uSwarm.z>.5?TAU/12.:.235; float lc=(fract(lan/cell+.5)-.5)*cell*r; float row=r/118.+uTime*1.5; float ry=(fract(row)-.5)*118.;
    float ch=abs(ry-abs(lc)*.72+9.)-9.; float chev=smoothstep(1.5,-1.5,ch)*smoothstep(25.,22.,abs(lc))*uSwarm.w; float soft=uSwarm.z>.5?1.:exp(-da*da*9.);
    float rad=smoothstep(mix(470.,335.,uSwarm.w),mix(980.,500.,uSwarm.w),r); float nn=texture(uNoise,vec2(ang/TAU*4.,r*.0024+uTime*.42)).b; float nn2=texture(uNoise,vec2(ang/TAU*9.,r*.006+uTime*.8)).r;
    c+=soft*rad*uSwarm.y*(vec3(.95,.055,.006)*(pow(nn,1.6)*1.5+nn2*nn2*.5)+vec3(2.6,.42,.08)*chev*m);
  }
  o=vec4(c,1.);
}`;

// ───────── 星（実体つき、たくさん） ─────────

export const VS_PLANET = `${HEAD}${CAM}
layout(location=0) in vec4 aA; // x y 半径 段
layout(location=1) in vec4 aB; // 回り 白熱 限界越え 種
layout(location=2) in vec4 aC; // 伸びの向き 伸び 明るさ 予備
out vec2 q; out vec2 vW; flat out vec4 fA; flat out vec4 fB; flat out vec4 fC; flat out float fExt;
void main(){
  vec2 c=vec2((gl_VertexID&1)*2-1, (gl_VertexID>>1)*2-1);
  int t=int(aA.w+.5);
  float ext=t<5?1.34:t==5?1.66:t==6?1.75:t==7?2.05:2.35; ext=max(ext,1.34+aB.y*.9);
  q=c*ext; fA=aA; fB=aB; fC=aC; fExt=ext;
  float sx=1.+aC.y*1.9, sy=1./(1.+aC.y*1.15); float ca=cos(aC.x), sa=sin(aC.x);
  vec2 l=vec2(dot(q,vec2(ca,sa))*sx, dot(q,vec2(-sa,ca))*sy);
  vW=aA.xy+(vec2(ca,sa)*l.x+vec2(-sa,ca)*l.y)*aA.z;
  gl_Position=worldToClip(vW);
}`;

const LIGHTS = `
uniform vec4 uLit[6]; // x y 高さ 届く距離
uniform vec3 uLitC[6]; uniform int uLitN;
`;

export const FS_PLANET = `${HEAD}${CAM}${LIGHTS}
in vec2 q; in vec2 vW; flat in vec4 fA; flat in vec4 fB; flat in vec4 fC; flat in float fExt; out vec4 o;
uniform sampler2DArray uSurf; uniform sampler2D uNoise; uniform float uTime;
vec2 sph(vec3 n, float spin, float tilt){
  float c=cos(tilt), s=sin(tilt); vec3 m=vec3(n.x*c-n.y*s, n.x*s+n.y*c, n.z);
  return vec2(atan(m.x,m.z)/TAU+spin, asin(clamp(m.y,-1.,1.))/PI+.5);
}
void main(){
  int t=int(fA.w+.5); float R=fA.z; float r=length(q); float aa=1.3/(R*uCam.x);
  float disc=smoothstep(1.+aa,1.-aa,r);
  vec3 col=vec3(0.); float al=0.;
  float lod=max(0.,log2(150./(R*uCam.x))); float tilt=.35+fract(fB.w*.731)*.5*(t==5?-1.:1.);
  float white=fB.y;
  if(t<6){
    // まわりの星から切り離す暗いふち
    al=.62*smoothstep(1.16,1.,r);
    vec3 atm=t==0?vec3(1.3,.28,.10):t==1?vec3(1.,.78,.22):t==2?vec3(.22,1.,.50):t==3?vec3(.16,.66,1.15):t==4?vec3(1.1,.36,.70):vec3(1.2,.55,.16);
    vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
    vec3 lit=vec3(0.); float rimL=0.;
    for(int i=0;i<uLitN;i++){
      vec2 dl=uLit[i].xy-vW; float dist=length(dl); float fo=1./(1.+dist*dist/(uLit[i].w*uLit[i].w));
      vec3 L=normalize(vec3(dl/max(dist,1.)*1.0,uLit[i].z)); float nl=dot(n,L);
      lit+=uLitC[i]*fo*max(0.,nl*.86+.14); rimL+=fo*max(0.,nl+.35);
    }
    lit=lit/(1.+max(lit.r,max(lit.g,lit.b))*.55)*1.5; rimL=min(rimL,1.2);
    if(r<1.+aa){
      vec4 s=textureLod(uSurf,vec3(sph(n,fB.x,tilt),float(t)),lod); vec3 alb=pow(s.rgb,vec3(2.1))*1.12;
      float fres=pow(1.-n.z,2.6);
      vec3 b=alb*(lit+.12)+atm*fres*(.28+rimL*.50);
      if(t==0) b+=s.a*vec3(3.0,.62,.10)*(.62+.38*sin(uTime*2.3+fB.w*7.));
      if(t==3||t==2){ vec3 h=normalize(vec3(normalize(-vW+.01)*.8,1.2)); b+=pow(max(0.,dot(n,h)),38.)*.55*(1.-s.r); }
      b=mix(b,alb*1.9+atm*(.55+.5*n.z),white);
      b+=fB.z*vec3(1.9,.18,.03)*pow(1.-n.z,1.5)*(.72+.5*sin(uTime*12.));
      col=mix(col,b,disc); al=max(al,disc);
    }
    if(t==5){ // 輪。手前だけが星の上を通る
      float ca=cos(tilt*.9+.2), sa=sin(tilt*.9+.2); vec2 p=vec2(q.x*ca-q.y*sa,q.x*sa+q.y*ca); float rho=length(vec2(p.x,p.y/.25));
      float band=smoothstep(1.16,1.22,rho)*smoothstep(1.60,1.54,rho)*(.45+.75*texture(uNoise,vec2(rho*1.9,.3)).r); float gap=1.-.8*smoothstep(.03,.0,abs(rho-1.42));
      float vis=p.y>0.?1.:1.-disc; float k=band*gap*vis; col=mix(col,vec3(1.2,.80,.45)*(.35+dot(lit,vec3(.4))),k*.9); al=max(al,k*.9);
    }
    float halo=exp(-max(r-1.,0.)*13.)*(1.-disc); col+=atm*halo*(.16+rimL*.34)+fB.z*halo*vec3(2.,.16,.02);
    col+=white*exp(-max(r-1.,0.)*6.)*(1.-disc)*atm*1.1*smoothstep(fExt,fExt*.7,r);
  } else {
    // 恒星。自分で光り、まわりを照らす
    vec3 hi=t==6?vec3(1.15,.42,2.05):t==7?vec3(.34,1.75,1.72):vec3(2.5,1.02,.10);
    vec3 lo=t==6?vec3(.10,.012,.30):t==7?vec3(.002,.13,.22):vec3(.72,.040,.003);
    vec3 cr=t==6?vec3(.62,.13,1.35):t==7?vec3(.05,.72,.92):vec3(1.8,.36,.03);
    float pw=t==6?.55:t==7?.85:1.15;
    al=.55*smoothstep(1.16,1.,r);
    if(r<1.+aa){
      vec3 n=vec3(q,sqrt(max(0.,1.-r*r))); vec2 uv=sph(n,fB.x,tilt);
      vec3 s=textureLod(uSurf,vec3(uv,float(t)),lod).rgb; vec2 fw=texture(uNoise,uv*vec2(4.,2.)+vec2(uTime*.02,-uTime*.013)).rg-.5;
      vec3 s2=textureLod(uSurf,vec3(uv+fw*.05+vec2(-uTime*.006,0.),float(t)),lod).rgb;
      float g=t==6?max(s.r,s2.r)*(.75+.45*sin(uTime*2.+s.g*16.+fB.w)):pow(clamp(s.r*.5+s2.r*.62,0.,1.3),t==8?2.1:1.5); float limb=pow(n.z,.8);
      vec3 b;
      if(t==6) b=lo*(.35+1.5*s.g*limb)+hi*g*(.35+.9*limb)*1.25;
      else { b=mix(lo,hi,clamp(g*(.16+limb*1.0),0.,1.)); b+=(t==7?vec3(.42,.75,.72):vec3(3.0,2.1,.55))*pow(limb,2.2)*g*.9; b=mix(b,lo*.5,s2.b*.8*limb); }
      b+=cr*pow(1.-n.z,2.2)*.9; b=mix(b,hi*1.25+cr*.4,white*.7); b+=fB.z*vec3(2.2,.2,.03)*pow(1.-n.z,1.5);
      col=mix(col,b,disc); al=max(al,disc);
    }
    float e=max(r-1.,0.); float an=atan(q.y,q.x)/TAU;
    float f=texture(uNoise,vec2(an*3.+fB.w*.13,e*.42-uTime*.06)).r*.9+texture(uNoise,vec2(an*7.-uTime*.008,e*.8-uTime*.11)).b*.55;
    float k=exp(-e*(t==8?3.1:t==7?3.9:5.2))*(.35+f*1.15); float promi=smoothstep(.52,.86,f)*exp(-e*6.)*1.6;
    float sil=0.;
    if(t==6){ float w=texture(uNoise,vec2(an*5.+fB.w*.2,uTime*.05)).b; float w2=texture(uNoise,vec2(an*13.,e*.9-uTime*.5)).b; sil=pow(w,2.)*exp(-e*3.2)*smoothstep(.35,.75,w2)*3.2; }
    else if(t==7){ float a=fB.w+uTime*.10; for(int i=0;i<2;i++){ vec2 d=vec2(cos(a+float(i)*1.5708),sin(a+float(i)*1.5708)); float al2=abs(dot(q,d)), pr=abs(dot(q,vec2(-d.y,d.x))); sil+=exp(-pr*pr/(.0009+.008*pow(max(0.,1.-al2/fExt),2.)))*pow(max(0.,1.-al2/fExt),1.3)*1.7; } }
    col+=(1.-disc)*cr*sil*(t==6?1.9:1.6)*smoothstep(fExt,fExt*.85,r);
    col+=(1.-disc)*cr*(k*pw+promi*pw*(t==8?1.5:.8))*smoothstep(fExt,fExt*.62,r)*(1.+white*.9);
    col+=fB.z*(1.-disc)*exp(-e*9.)*vec3(2.,.16,.02);
  }
  o=vec4(col*fC.z,al);
}`;

// ───────── 核 ─────────

export const VS_QUAD = `${HEAD}${CAM}
uniform vec4 uQ; // x y 半径 広がり
out vec2 q; out vec2 vW;
void main(){ vec2 c=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1); q=c*uQ.w; vW=uQ.xy+q*uQ.z; gl_Position=worldToClip(vW); }`;

export const FS_CORE = `${HEAD}${CAM}
in vec2 q; in vec2 vW; out vec4 o; uniform sampler2D uNoise; uniform float uTime,uHeat,uBeat,uSlam;
vec3 ramp(float h,float v){
  vec3 a=mix(vec3(.05,.16,.55),vec3(.55,1.05,2.2),v), b=mix(vec3(.75,.16,.02),vec3(2.5,1.35,.40),v), c=mix(vec3(1.5,.05,.01),vec3(4.2,1.9,.75),v);
  return h<.45?mix(a,b,smoothstep(.06,.45,h)):mix(b,c,smoothstep(.45,.9,h));
}
void main(){
  float r=length(q); float aa=1.3/(44.*uCam.x); float disc=smoothstep(1.+aa,1.-aa,r); float z=sqrt(max(0.,1.-r*r));
  vec3 col=vec3(0.); float al=.7*smoothstep(1.2,1.,r); float sp=.05+uHeat*.20;
  if(r<1.+aa){
    // 黒い炉の奥へ光が流れこむ「瞳」。恒星と見間違えない、この遊びの主役の形
    float an=atan(q.y,q.x)/TAU; float lr=log(max(r,.06)); float tw=an+lr*.10;
    float f1=texture(uNoise,vec2(tw*5.,lr*.30+uTime*(.16+uHeat*.5))).b; float f2=texture(uNoise,vec2(tw*11.+.3,lr*.55+uTime*(.25+uHeat*.8))).r;
    float fib=pow(clamp(f1*1.05+f2*.45-.18,0.,1.3),2.)*smoothstep(1.,.74,r)*smoothstep(.20,.42,r);
    float pup=smoothstep(.33+uBeat*.05,.22,r); float lip=exp(-pow((r-.90)/.055,2.)); float shell=smoothstep(.80,.86,r);
    vec3 b=vec3(.006,.008,.014)+ramp(uHeat,.95)*fib*(1.15+uBeat*.7); b+=ramp(uHeat,1.)*exp(-pow((r-.30)/.07,2.))*.7;
    b=mix(b,vec3(.030,.033,.042)*(1.2+z),shell); b+=ramp(uHeat,.8)*lip*(.28+uHeat*.5+uBeat*.3);
    b=mix(b,ramp(uHeat,1.)*1.25+vec3(.9,.85,.8),pup*(.75+.25*uBeat)); col=mix(col,b,disc); al=max(al,disc);
  }
  float e=max(r-1.,0.), an=atan(q.y,q.x)/TAU; float f=texture(uNoise,vec2(an*4.,e*.35+uTime*(uHeat>.45?-.10-uHeat*.55:.14))).r+.5*texture(uNoise,vec2(an*9.,e*.6-uTime*(.2+uHeat*.7))).b;
  float reach=mix(4.6,1.35,uHeat); float k=exp(-e*reach)*(.22+.9*f*mix(.45,1.2,uHeat));
  col+=(1.-disc)*ramp(uHeat,.75)*k*(.55+uBeat*.5+uHeat*.5)*smoothstep(3.3,2.,r);
  col+=uSlam*vec3(.5,1.6,2.4)*exp(-abs(r-1.25)*6.);
  o=vec4(col,al);
}`;

// ───────── ブラックホール（光を曲げ、円盤が回る） ─────────

export const FS_HOLE = `${HEAD}${CAM}
in vec2 q; in vec2 vW; out vec4 o; uniform sampler2D uGrab,uNoise; uniform vec4 uQ;
uniform float uTime,uFrenzy,uOpen,uCrush,uPull,uSeed,uGain;
void main(){
  float r=length(q); float R=uQ.z; float ext=uQ.w; float edge=smoothstep(ext,ext*.72,r);
  // 光の曲がり（アインシュタインの輪）
  float E=(2.0+uFrenzy*.7)*uOpen; vec2 src=q*(1.-E*edge/(r*r+.12)); float tw=(1.1+uFrenzy*1.3)*uOpen*edge/(r*r*.55+.5);
  src=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*src; vec2 wp=uQ.xy+src*R;
  vec2 c=mat2(uCam.y,uCam.z,-uCam.z,uCam.y)*wp*uCam.x+uCenter; c/=uRes; c.y=1.-c.y;
  float ca=1.+.0*r; vec3 bg=vec3(texture(uGrab,c+vec2(.0016*edge,0.)).r,texture(uGrab,c).g,texture(uGrab,c-vec2(.0016*edge,0.)).b);
  float aa=1.4/(R*uCam.x); bg*=mix(1.,smoothstep(.95,2.4,r)*.85+.15,uOpen*edge);
  vec3 col=bg;
  float an=atan(q.y,q.x), lr=log(max(r,.2));
  // 吸い込まれていく塵の渦
  float u=an/TAU; float sw=texture(uNoise,vec2(u*2.+lr*.55+uTime*.33,lr*.42+uTime*.50+uSeed)).b; float sw2=texture(uNoise,vec2(u*5.+lr*.9+uTime*.52,lr*.9+uTime*.85)).r;
  float fall=smoothstep(uPull,uPull*.35,r)*smoothstep(1.,1.7,r); float dst=pow(sw,1.5)*1.3*(.4+sw2);
  col+=uOpen*fall*dst*mix(vec3(.55,.13,.03),vec3(1.3,.60,.20),smoothstep(uPull*.7,1.5,r))*(.36+uFrenzy*.62)*uGain;
  // 影
  float shadow=smoothstep(1.+aa*1.5,1.-aa,r); col=mix(col,vec3(0.),shadow*uOpen);
  // 降着円盤
  float ta=-.34+sin(uTime*.7+uSeed)*.05+uFrenzy*.10*sin(uTime*23.); vec2 p=mat2(cos(ta),sin(ta),-sin(ta),cos(ta))*q; float K=.235;
  float rho=length(vec2(p.x,p.y/K)), ph=atan(p.y/K,p.x)/TAU; float spd=.55+uFrenzy*.7;
  float n1=texture(uNoise,vec2(ph*3.-uTime*spd+rho*.16,rho*.33)).r, n2=texture(uNoise,vec2(ph*6.-uTime*spd*1.7+rho*.22,rho*.72+.4)).b;
  float dens=smoothstep(1.28,1.62,rho)*smoothstep(4.3,1.9,rho)*(.22+1.5*n1*n1+.9*n2*n2); float dop=clamp(1.-.62*p.x/max(rho,.1),.25,1.9);
  vec3 dc=mix(vec3(4.2,3.1,1.9),vec3(1.9,.52,.08),smoothstep(1.35,3.,rho))*dop; float front=p.y>0.?1.:1.-shadow;
  float heat=(.66+uFrenzy*.55)*uGain;
  // 円盤の裏側が重力で持ち上がって見える弧
  float h=r-1.; float pa=atan(p.y,p.x)/TAU; float up=p.y<0.?1.:.42; float arcN=texture(uNoise,vec2(pa*4.-uTime*spd*.8,h*.7)).r;
  float arc=smoothstep(.02,.13,h)*exp(-h*(p.y<0.?3.1:7.))*up*(.35+1.5*arcN*arcN*1.6)*clamp(1.-.5*p.x/max(r,.1),.35,1.7);
  col+=uOpen*heat*arc*vec3(3.2,1.55,.50);
  col+=uOpen*heat*exp(-pow((r-1.05)/.032,2.))*vec3(3.4,2.7,1.9);
  float dk=clamp(dens*front,0.,1.); col=mix(col,col*.35,dk*uOpen*.8); col+=uOpen*heat*dens*front*dc;
  // 連打で吹き出す柱
  float jx=abs(p.x), jy=abs(p.y); float jw=.16+jy*.07; float jet=uFrenzy*smoothstep(.35,1.,uFrenzy)*exp(-jx*jx/(jw*jw))*smoothstep(.7,1.5,jy)*exp(-jy*.34)*edge*edge*(.25+1.5*texture(uNoise,vec2(p.x*.45,jy*.16-uTime*2.4)).b);
  col+=jet*vec3(1.5,2.6,4.2)*uOpen;
  // つぶれる瞬間の点
  col=mix(col,col*.05,uCrush*edge*.9); col+=uCrush*(vec3(60.,46.,30.)*exp(-r*r*26.)+vec3(3.,1.4,.5)*exp(-r*2.6));
  o=vec4(col,1.); o.rgb=mix(bg,o.rgb,edge>0.?1.:0.);
}`;

// ───────── ボス星 ─────────

export const FS_BOSS = `${HEAD}${CAM}${LIGHTS}
in vec2 q; in vec2 vW; out vec4 o; uniform sampler2DArray uSurf; uniform sampler2D uNoise; uniform vec4 uQ;
uniform float uTime,uDmg,uHit,uWarn,uBreak,uSpin; uniform vec2 uHitDir;
void main(){
  float r=length(q); float aa=1.3/(uQ.z*uCam.x); float disc=smoothstep(1.+aa,1.-aa,r); vec3 col=vec3(0.); float al=.85*smoothstep(1.13,1.,r);
  vec3 glow=mix(vec3(1.9,.17,.015),vec3(4.4,1.55,.26),clamp(uDmg*uDmg*.9+uBreak,0.,1.));
  if(r<1.+aa){
    vec3 n=vec3(q,sqrt(max(0.,1.-r*r))); float c=cos(.4),s=sin(.4); vec3 m=vec3(n.x*c-n.y*s,n.x*s+n.y*c,n.z);
    vec2 uv=vec2(atan(m.x,m.z)/TAU+uSpin,asin(clamp(m.y,-1.,1.))/PI+.5); vec4 t=textureLod(uSurf,vec3(uv,9.),0.); t.rgb=pow(t.rgb,vec3(1.5))*1.3;
    float d1=pow(textureLod(uSurf,vec3(uv+vec2(.004,0.),9.),0.).r,1.5)*1.3-t.r, d2=pow(textureLod(uSurf,vec3(uv+vec2(0.,.008),9.),0.).r,1.5)*1.3-t.r; vec3 nn=normalize(n-vec3(d1,d2,0.)*3.2);
    vec3 lit=vec3(0.); for(int i=0;i<uLitN;i++){ vec2 dl=uLit[i].xy-vW; float ds=length(dl); vec3 L=normalize(vec3(dl/max(ds,1.),uLit[i].z*.55)); lit+=uLitC[i]/(1.+ds*ds/(uLit[i].w*uLit[i].w*2.2))*max(0.,dot(nn,L)); }
    float w=mix(.88,.44,clamp(uDmg,0.,1.))-uBreak*.40; float fl=.75+.5*texture(uNoise,uv*3.+uTime*.07).r; float crack=smoothstep(w,min(1.,w+.20),t.a); float seam=smoothstep(w-.16,w+.05,t.a);
    vec3 b=t.rgb*(.62+.75*texture(uNoise,uv*vec2(9.,5.)).b+.35*texture(uNoise,uv*vec2(23.,12.)).r)*(lit*2.6+.16); b*=1.-uDmg*.55; b=mix(b,b*.25,seam*.6); vec3 lava=mix(vec3(1.5,.10,.008),vec3(5.2,2.9,.95),smoothstep(w+.06,min(1.02,w+.46+.25*fl),t.a)*(.35+.65*uDmg+uBreak)); b+=lava*crack*fl*(.9+uDmg*.7+uBreak*1.6)+glow*seam*.20*(.3+uDmg);
    b+=vec3(1.5,.22,.04)*pow(1.-n.z,3.2)*(.5+.5*uDmg)*(1.+.3*sin(uTime*3.)); float hd=max(0.,dot(n,normalize(vec3(uHitDir,.5)))); b+=uHit*(vec3(2.4,1.7,1.)*pow(hd,5.)+t.rgb*1.2);
    b*=mix(1.,.35+crack*1.4,uBreak); col=mix(col,b*(1.-uWarn*.93),disc); al=max(al,disc);
    col+=disc*uWarn*vec3(1.4,.10,.02)*pow(1.-n.z,4.);
  }
  float e=max(r-1.,0.), an=atan(q.y,q.x)/TAU; float f=texture(uNoise,vec2(an*5.,e*.4-uTime*.16)).r; col+=(1.-disc)*glow*exp(-e*mix(11.,3.,max(uDmg*.7,uBreak)))*(.16+uDmg*.38+uBreak*.35)*(.4+f*1.2)*smoothstep(uQ.w,uQ.w*.6,r);
  float ray=pow(texture(uNoise,vec2(an*7.+uTime*.01,.17)).r,4.)*5.; col+=uBreak*ray*exp(-e*1.1)*vec3(2.,1.1,.45)*smoothstep(uQ.w,uQ.w*.6,r);
  o=vec4(col,al);
}`;

// ───────── 粒・光線・破片・煙・砲台（1 つの板の使い回し） ─────────
// 種類: 0 光の粒 1 筋 2 輪 3 火の玉 4 岩の破片 5 光線 6 煙 7 砲台 8 四つ星の光 9 弧 10 点線 11 発射台 12 爆発の殻 13 ミサイル 14 やじり 15 薬莢

export const VS_SPRITE = `${HEAD}${CAM}
layout(location=0) in vec4 aA; // x y 半幅 半高
layout(location=1) in vec4 aB; // 向き 種類 p0 p1
layout(location=2) in vec4 aC; // 色 rgb（HDR）・不透明
out vec2 q; flat out vec4 fA; flat out vec4 fB; flat out vec4 fC;
void main(){
  vec2 c=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1); q=c; fA=aA; fB=aB; fC=aC;
  float ca=cos(aB.x), sa=sin(aB.x); vec2 l=c*aA.zw; gl_Position=worldToClip(aA.xy+vec2(ca*l.x-sa*l.y,sa*l.x+ca*l.y));
}`;

export const FS_SPRITE = `${HEAD}${CAM}
in vec2 q; flat in vec4 fA; flat in vec4 fB; flat in vec4 fC; out vec4 o; uniform sampler2D uNoise; uniform float uTime;
float box(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
void main(){
  int k=int(fB.y+.5); vec3 c=fC.rgb; float a=fC.a; float r=length(q);
  if(k==0){ float g=max(0.,1.-r); g=g*g*g+.6*smoothstep(.22,.0,r); o=vec4(c*g,0.); }
  else if(k==1){ // 筋: 右が頭
    float t=q.x*.5+.5; float w=mix(.15,1.,pow(t,fB.z>0.?1.4:.0)); if(fB.z<0.) w=mix(.03,1.,pow(1.-abs(q.x),2.)); float y=abs(q.y)/max(w,.01); float g=exp(-y*y*4.)*smoothstep(1.,.90,abs(q.x))*mix(1.,t*t,max(fB.z,0.)); o=vec4(c*g,a*g); }
  else if(k==2){ float th=fB.z; float d=abs(r-(1.-th))/th; float g=exp(-d*d*3.)*step(r,1.); g*=.7+.6*texture(uNoise,vec2(atan(q.y,q.x)/TAU*4.,fB.w)).r; o=vec4(c*g,0.); }
  else if(k==3){ // 火の玉: 熱い芯から冷えて煙になる
    float t=fB.z; if(r>1.) discard; vec2 u=q*.34+fB.w; vec2 wv=texture(uNoise,u*.8).rg-.5; float n=texture(uNoise,u*1.3*(1.-t*.35)+wv*.35).r*1.1+texture(uNoise,u*3.1+wv).b*.35;
    float z=sqrt(1.-r*r); float bt=max(.50,t*.92); float body=smoothstep(bt,bt+.24,n*(.35+z*.9)); float heat=clamp((n-.58)*3.0+z*.55+.22-t*1.25,0.,1.3);
    vec3 f=mix(vec3(.50,.05,.01),vec3(3.2,1.05,.18),smoothstep(.05,.45,heat)); f=mix(f,vec3(4.4,2.7,1.05),smoothstep(.55,1.15,heat)); f=mix(vec3(.05,.045,.05),f,smoothstep(.0,.16,heat));
    o=vec4(f*c*body,body*a*(1.-t*t)); o.rgb*=1.-t*t*.6; }
  else if(k==4){ // 岩の破片: 切り口が熱い
    float d=-1.; for(int i=0;i<6;i++){ float g=(float(i)+.7*fract(sin(fB.w*91.7+float(i)*12.9)*437.5))*1.0472; d=max(d,dot(q,vec2(cos(g),sin(g)))-(.36+.5*fract(sin(fB.w*57.1+float(i)*7.7)*917.3))); } if(d>.04) discard; float sh=.35+.65*clamp(dot(normalize(q+vec2(.01)),normalize(vec2(sin(fB.w*40.),cos(fB.w*31.))))*.5+.5,0.,1.);
    vec3 b=c*sh*(.7+.6*texture(uNoise,q*.2+fB.w).r)+smoothstep(-.28,0.,d)*fB.z*vec3(3.,.85,.16); o=vec4(b,1.)*smoothstep(.04,-.04,d)*a; }
  else if(k==5){ // 光線: 白い芯・揺れる炎・散る粒
    float L=fA.z*2.; float x=(q.x*.5+.5); float n=texture(uNoise,vec2(x*L*.004-uTime*2.6,q.y*.12+fB.w)).r; float n2=texture(uNoise,vec2(x*L*.011-uTime*4.1,q.y*.4+fB.w)).b;
    float y=abs(q.y); float end=smoothstep(0.,.03,x)*smoothstep(1.,.965,x); float core=exp(-pow(y/(.105+.05*n2),2.)*1.2); float body=exp(-pow(y/(.26+.20*(n-.4)),2.)); float halo=exp(-y*3.4)*(1.-y);
    vec3 f=core*(vec3(1.5)+c*1.1)+body*c*(.75+n2)+halo*c*.16*(.5+n); o=vec4(f*end*a,core*end*.5); }
  else if(k==6){ float n=texture(uNoise,q*.22+fB.w).r; float g=smoothstep(1.,.1,r+(.5-n)*.9); o=vec4(c*g*a*(.4+n),g*a*.72); }
  else if(k==7){ // 砲台: 砲身が右を向く。p0 = 反動 p1 = たまり具合
    vec2 p=q*vec2(1.5,1.); p.x-=.28; float rc=fB.z*.26; float d=box(p-vec2(.34-rc,0.),vec2(.58,.135))-.02; float mz=box(p-vec2(.88-rc,0.),vec2(.12,.20))-.02; float bd=box(p+vec2(.36,0.),vec2(.34,.44))-.14; float wg=box(vec2(p.x+.42,abs(p.y)-.74),vec2(.22,.15))-.04;
    float aa=.03; float m=min(min(d,mz),min(bd,wg)); float al=smoothstep(aa,-aa,m); if(smoothstep(.10,-.02,m)<=0.) discard; float ny=p.y; vec3 b=mix(vec3(.10,.11,.13),vec3(.66,.69,.74),clamp(.62-ny*.9+(d<bd?.1:0.),0.,1.));
    b*=.55+.45*smoothstep(-.02,-.10,m); float win=smoothstep(.16,.10,length(p+vec2(.38,0.))); b=mix(b,c*(.5+2.6*fB.w),win); b+=c*fB.z*smoothstep(.5,.9,p.x)*2.2; float st=step(.5,fract((p.x+p.y)*4.))*step(.34,abs(p.y))*step(bd,-.06); b=mix(b,c*.55,st*.75);
    o=vec4(b*al,max(al,.6*smoothstep(.10,0.,m))); }
  else if(k==8){ vec2 p=abs(q); float g=exp(-p.x*p.y*60.)*max(0.,1.-max(p.x,p.y)); g=g*g+smoothstep(.34,.0,p.x+p.y)*1.4; o=vec4(c*g,0.); }
  else if(k==9){ float w=fC.a; float d=abs(r-(1.-w))-w; float aa=1.3/(fA.z*uCam.x); float an=fract((atan(q.y,q.x)-fB.z)/TAU+1.); float g=smoothstep(aa,-aa,d)*step(an,fB.w); o=vec4(c*g,g); }
  else if(k==10){ float x=(q.x*.5+.5)*fA.z*2.; float g=smoothstep(.34,.26,abs(fract((x+uTime*120.)/17.)-.5))*smoothstep(1.,.5,abs(q.y)); g*=smoothstep(0.,.1,q.x*.5+.5); o=vec4(c*g,a*g); }
  else if(k==11){ // 発射台: 次の星を抱える爪。右 = 核の向き
    float aa=1.5/(fA.z*uCam.x); float an=atan(q.y,q.x); float ring=abs(r-.80)-.085; float op=step(.62,abs(an)); float d=max(ring,.62-abs(an)); float back=box(q+vec2(.95,0.),vec2(.10,.34)); float g=max(smoothstep(aa,-aa,ring)*op,smoothstep(aa,-aa,back)); float s=max(smoothstep(.10,0.,ring)*op,smoothstep(.1,0.,back))*.6; o=vec4(c*g,max(g,s)); }
  else if(k==12){ // 爆発の殻: 糸のように裂けて広がる（超新星の残骸）
    float t=fB.z; if(r>1.) discard; vec2 u=q*.5+fB.w; vec2 wv=texture(uNoise,u*.6).rg-.5; float n=texture(uNoise,u*1.1+wv*.6).b; float n2=texture(uNoise,u*2.7+wv*.8).b; float sh=exp(-pow((r-.80+(n-.3)*.22)/mix(.07,.19,t),2.)); float in1=smoothstep(.9,.2,r)*.5;
    float f=(sh*1.5+in1)*pow(n*.9+n2*.55,2.1)*2.3; float ed=smoothstep(1.,.88,r); o=vec4(mix(c,vec3(4.,3.4,2.6)*max(c.r,max(c.g,c.b))*.4,clamp(1.-t*3.,0.,1.))*f*ed*(1.-t)*(1.-t),0.); }
  else if(k==13){ vec2 p=q*vec2(1.5,1.); float bd=box(p-vec2(-.1,0.),vec2(.72,.26))-.16; float ns=length(vec2((p.x-.7)*.62,p.y))-.40; float fn=box(vec2(p.x+.86,abs(p.y)-.50),vec2(.22,.20)); float m=min(min(bd,ns),fn); float al=smoothstep(.05,-.05,m); vec3 b=mix(vec3(.22),vec3(1.05,1.02,.98),clamp(.6-p.y,0.,1.)); b=mix(b,c,step(.52,p.x)+step(p.x,-.66)); o=vec4(b*al,max(al,.5*smoothstep(.2,0.,m))); }
  else if(k==14){ float d=abs(q.x*.55-.25+abs(q.y)*.75)-.17; float aa=2./(fA.w*uCam.x); float g=smoothstep(aa,-aa,d)*smoothstep(1.,.96,abs(q.y)); o=vec4(c*g,g*a); }
  else if(k==16){ float t=q.x*.5+.5; o=vec4(c*t*t*(.75+.5*texture(uNoise,vec2(fA.x*.004,t*.6-uTime*.05)).r),0.); }
  else { float d=box(q,vec2(.7,.42)); float g=smoothstep(.12,-.1,d); o=vec4(c*(.45+.8*smoothstep(.5,-.4,q.y))*g*a,g*a); }
}`;

/** 題字など、絵をそのまま置く板（ブラックホールの前に置けば曲がる） */
export const VS_TEX = `${HEAD}${CAM}
uniform vec4 uT; out vec2 vUv; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=c; vec2 p=uT.xy+c*uT.zw; gl_Position=vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0.,1.); }`;
export const FS_TEX = `${HEAD}${CAM}${FRAG}
in vec2 vUv; out vec4 o; uniform sampler2D uTex,uNoise; uniform vec3 uHot; uniform vec3 uTc; uniform float uTime;
void main(){
  float a=texture(uTex,vUv).a; if(a<.004) discard; vec2 px=fragPx(); float d=distance(px,uHot.xy)/uHot.z; // 穴に近い字ほど熱く焼ける
  float n=texture(uNoise,px/uHot.z*.16+vec2(uTime*.02,-uTime*.05)).b; float h=exp(-d*.40); vec3 c=mix(uTc*(.86+.16*(1.-vUv.y)),mix(vec3(2.1,.50,.06),vec3(3.4,2.3,1.1),n),smoothstep(.16,.62,h+n*.16));
  o=vec4(c*a,a);
}`;

// ───────── 仕上げ ─────────

export const FS_DOWN = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ return texture(uSrc,vUv+d*uPx).rgb; }
void main(){
  vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 b=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)); vec3 c=a*.19+b*.045+s(vec2(0))*.06;
  if(uFirst>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.72,1.7,l); c=min(c,vec3(9.)); }
  o=vec4(c,1.);
}`;
export const FS_UP = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uK;
vec3 s(vec2 d){ return texture(uSrc,vUv+d*uPx).rgb; }
void main(){ vec3 c=s(vec2(0))*4.+(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*2.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); o=vec4(c/16.*uK,1.); }`;

export const FS_POST = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uScene,uBloom,uBlur,uNoise; uniform vec2 uRes;
uniform float uTime,uHeat,uExpo,uCa,uCurtain,uBloomK,uSat; uniform vec4 uShock[4]; uniform int uShockN; uniform vec4 uFlash; uniform vec2 uFlashAt; uniform vec3 uPit[2]; uniform sampler2D uWide; uniform float uPeak;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 px=vec2(vUv.x*uRes.x,(1.-vUv.y)*uRes.y); vec2 off=vec2(0.); float ridge=0.;
  for(int i=0;i<uShockN;i++){ vec2 d=px-uShock[i].xy; float l=length(d)+.001; float w=uRes.y*.055; float k=(l-uShock[i].z)/w; float g=exp(-k*k*2.2); off-=d/l*g*k*uShock[i].w; ridge+=g*abs(uShock[i].w)/uRes.y; }
  vec2 uv=vUv+vec2(off.x,-off.y)/uRes; vec2 ce=(vUv-.5); vec2 ca=ce*uCa; vec3 c;
  c=vec3(texture(uScene,uv+ca).r,texture(uScene,uv).g,texture(uScene,uv-ca).b); float pit=1.; for(int i=0;i<2;i++) if(uPit[i].z>0.) pit*=mix(.05,1.,smoothstep(uPit[i].z*.90,uPit[i].z*1.02,distance(px,uPit[i].xy))); vec3 bl0=texture(uBloom,uv).rgb*uBloomK*pit; bl0/=1.+max(bl0.r,max(bl0.g,bl0.b))*mix(1.9,.35,uPeak); c+=bl0; c*=1.+ridge*9.;
  // まわりが明るいほど目を絞る
  if(uCurtain<.01){ vec3 wd=texture(uWide,uv).rgb; float g=max(wd.r,max(wd.g,wd.b)); c/=1.+max(0.,g-.30)*mix(2.6,.45,uPeak); }
  if(uCurtain>0.) { vec3 bl=texture(uBlur,vUv).rgb*.17; c=mix(c,bl/(1.+bl*1.6),uCurtain); }
  c*=uExpo; float fd=distance(px,uFlashAt)/uRes.y; c+=(1.-uCurtain)*uFlash.rgb*pow(vec3(min(uFlash.a,1.6)),vec3(1.1,1.55,2.1))*(.10+1.5*exp(-fd*2.6));
  // 危ない時は画面のふちまで熱が来る
  float asp=uRes.x/uRes.y; vec2 e=abs(ce)*2.; float ed=max(pow(e.x,asp>1.?7.:4.),pow(e.y,asp>1.?4.:8.)); float hz=smoothstep(.45,1.,uHeat); if(hz>0.){ float n=texture(uNoise,vec2(ce.x*asp*.9,ce.y*.9)+vec2(0.,uTime*.13)).r; float n2=texture(uNoise,vec2(ce.x*asp*2.1,ce.y*2.1)+vec2(uTime*.03,uTime*.31)).b; float f=smoothstep(.86,1.5,ed*(.80+hz*.42)+n*.42+n2*.25); c+=(1.-uCurtain)*hz*f*mix(vec3(.55,.022,.002),vec3(1.9,.36,.03),smoothstep(.35,1.,f)); }
  c*=1.-.34*dot(ce,ce)*1.6; c*=.86; { float m=max(c.r,max(c.g,c.b)); vec3 keep=c*(aces(vec3(m)).x/max(m,1e-4)); c=mix(keep,aces(c),mix(.78,1.,uPeak)); } float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat); c=pow(c,vec3(1./2.2));
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/190.; o=vec4(c,1.);
}`;
