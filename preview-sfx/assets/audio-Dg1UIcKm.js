import{k as e,n as t}from"./constants-Dk9EXLI0.js";var n={maxVoices:12,landWindow:e,landCount:4,attack:.005,floor:1e-4,master:t,smoothing:.015,novaSilence:.15,criticalHz:70,criticalSeconds:.12,criticalInterval:1e3};function r(e){return(Number.isFinite(e)?Math.min(100,Math.max(0,e)):0)/100*n.master}function i(e){return 523*2**(-e/6)}function a(e){return .2+.05*e}function o(e,t){return i(e)*2*2**(Math.max(0,t-1)/6)}var s=[{id:`planA_marimba`,label:`A: マリンバ×水晶`,desc:`本物マリンバ＋カリンバ＋グロッケン（爽快ポップ）`},{id:`planB_piano_harp`,label:`B: ピアノ×ハープ`,desc:`スタインウェイB＋コンサートハープ＋チャイム（透明和音）`},{id:`planC_vibe_bell`,label:`C: ビブラフォン×ベル`,desc:`ビブラフォン＋スリットドラム＋チャイム（共鳴と芯）`}],c=[1,2,3,4,5],l=.72;function u(e){let t=e.createGain();t.gain.value=.7*l;let n=e.createDynamicsCompressor();n.threshold.value=-4,n.knee.value=6,n.ratio.value=10,n.attack.value=.002,n.release.value=.12,t.connect(n),n.connect(e.destination);let r={planA_marimba:{},planB_piano_harp:{},planC_vibe_bell:{}},i={planA_marimba:null,planB_piano_harp:null,planC_vibe_bell:null},a=new Set,o=-1;function s(e,t){return new URL(`./audio/merge_real/${e}/chain${t}.ogg`,window.location.href).href}async function u(t){if(i[t])return i[t];let n=Promise.all(c.map(async n=>{if(!r[t][n])try{let i=await fetch(s(t,n));if(!i.ok)return;let a=await i.arrayBuffer();r[t][n]=await e.decodeAudioData(a.slice(0))}catch{}})).then(()=>void 0);return i[t]=n,n}function d(n){let r=e.currentTime;t.gain.setTargetAtTime(Math.max(0,Math.min(1,n))*l,r,.015)}function f(n,i,o){let s=Math.max(1,Math.min(5,Math.round(i))),c=r[n][s];if(!c)return u(n),!1;let l=e.currentTime+Math.max(0,o?.delay??0),d=e.createBufferSource();d.buffer=c;let f=e.createGain();return f.gain.value=o?.gain??1,d.connect(f),f.connect(t),a.add(d),d.onended=()=>{a.delete(d),d.disconnect(),f.disconnect()},d.start(l),!0}function p(e){[0,.4,.75,1.04,1.3].forEach((t,n)=>{f(e,n+1,{delay:t,gain:.95})})}function m(t,n){if(n.kind===`merge`){let r=e.currentTime;if(r-o<.035)return!0;o=r;let i=Math.max(1,n.chain??1),a=+((n.sourceTier??0)>=5);return f(t,Math.min(5,i+a),{gain:.95})}return n.kind!==`supernova`||f(t,5,{gain:1.05})}function h(){for(let e of a)try{e.stop()}catch{}a.clear()}return{preload:u,setVolume:d,playChain:f,playChainSequence:p,playEvent:m,stopAll:h}}function d(e){if(typeof document>`u`||document.getElementById(`gc-sfx-bar`))return;let t=document.createElement(`style`);t.textContent=`
    #gc-sfx-bar {
      position: fixed;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 9999;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      pointer-events: none;
    }
    .gc-sfx-row {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      background: rgba(5, 6, 10, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.18);
      backdrop-filter: blur(8px);
      color: #e6ebf5;
      font-size: 11px;
      letter-spacing: 0.03em;
    }
    .gc-sfx-tag {
      color: rgba(230, 235, 245, 0.55);
      padding: 0 6px 0 4px;
      user-select: none;
      white-space: nowrap;
    }
    .gc-sfx-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.15);
      background: transparent;
      color: rgba(230, 235, 245, 0.80);
      padding: 4px 9px;
      font: inherit;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s, color 0.12s, border-color 0.12s;
    }
    .gc-sfx-btn:hover {
      border-color: rgba(255, 255, 255, 0.45);
      color: #ffffff;
    }
    .gc-sfx-btn[data-active="true"] {
      background: #f5f7fb;
      color: #05060a;
      border-color: #f5f7fb;
      font-weight: 700;
    }
    .gc-sfx-drawer {
      pointer-events: auto;
      display: none;
      flex-wrap: wrap;
      justify-content: center;
      gap: 4px;
      max-width: min(92vw, 640px);
      padding: 6px 8px;
      background: rgba(5, 6, 10, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.18);
    }
    .gc-sfx-drawer[data-open="true"] {
      display: flex;
    }
    .gc-sfx-desc {
      width: 100%;
      text-align: center;
      font-size: 10px;
      color: rgba(230, 235, 245, 0.65);
      margin-bottom: 2px;
    }
    @media (max-width: 600px) {
      #gc-sfx-bar { top: 4px; width: 96vw; }
      .gc-sfx-row { flex-wrap: wrap; justify-content: center; }
      .gc-sfx-tag { display: none; }
      .gc-sfx-btn { padding: 4px 6px; font-size: 10px; }
    }
  `,document.head.appendChild(t);let n=document.createElement(`div`);n.id=`gc-sfx-bar`;let r=document.createElement(`div`);r.className=`gc-sfx-row`;let i=document.createElement(`span`);i.className=`gc-sfx-tag`,i.textContent=`合体音(生楽器)`,r.appendChild(i);let a=new Map;for(let t of s){let n=document.createElement(`button`);n.type=`button`,n.className=`gc-sfx-btn`,n.textContent=t.label,n.title=t.desc,n.addEventListener(`click`,()=>{e.setPlan(t.id),d()}),a.set(t.id,n),r.appendChild(n)}let o=document.createElement(`button`);o.type=`button`,o.className=`gc-sfx-btn`,o.textContent=`5連鎖デモ ▶`,o.addEventListener(`click`,()=>e.playSequence()),r.appendChild(o);let c=document.createElement(`button`);c.type=`button`,c.className=`gc-sfx-btn`,c.textContent=`単発 ▼`,r.appendChild(c);let l=document.createElement(`div`);l.className=`gc-sfx-drawer`,l.dataset.open=`false`;let u=document.createElement(`div`);u.className=`gc-sfx-desc`,l.appendChild(u);for(let t=1;t<=5;t++){let n=document.createElement(`button`);n.type=`button`,n.className=`gc-sfx-btn`,n.textContent=`${t}連鎖`,n.addEventListener(`click`,()=>e.playChain(t)),l.appendChild(n)}c.addEventListener(`click`,()=>{let e=l.dataset.open!==`true`;l.dataset.open=e?`true`:`false`,c.textContent=e?`単発 ▲`:`単発 ▼`});function d(){let t=e.getPlan();for(let[e,n]of a)n.dataset.active=e===t?`true`:`false`;let n=s.find(e=>e.id===t);u.textContent=n?`選択中: ${n.label} — ${n.desc}（合体音のみ鳴動・プレイ中切替可）`:``}d(),n.appendChild(r),n.appendChild(l),document.body.appendChild(n)}var f=new WeakMap;function p(e){return f.get(e)?.()??{state:`locked`,voices:0,volume:0,sfx:!1,plan:`planA_marimba`}}function m(){if(typeof window>`u`)return`planA_marimba`;let e=new URLSearchParams(window.location.search).get(`plan`);return e===`planA_marimba`||e===`planB_piano_harp`||e===`planC_vibe_bell`?e:`planA_marimba`}function h(){let e=null,t=null,n=m(),i=!0,a=70,o=!1;function s(){if(!e){if(typeof globalThis.AudioContext!=`function`)return!1;try{e=new AudioContext,t=u(e),t.setVolume(i?r(a):0),t.preload(`planA_marimba`),t.preload(`planB_piano_harp`),t.preload(`planC_vibe_bell`)}catch{return e=null,t=null,!1}}return!0}function c(){return!!e&&!!t&&!o&&i&&r(a)>0&&e.state===`running`}function l(t){if(s()&&e){if(e.state!==`running`){e.resume().then(t).catch(()=>{});return}t()}}if(typeof window<`u`&&typeof document<`u`){let e=()=>d({getPlan:()=>n,setPlan:e=>{n=e,s()&&t?.preload(e)},playChain:e=>l(()=>t?.playChain(n,e,{gain:.95})),playSequence:()=>l(()=>t?.playChainSequence(n))});document.readyState===`loading`?document.addEventListener(`DOMContentLoaded`,e,{once:!0}):e()}let p={unlock(){s()&&e&&(o||e.resume().catch(()=>{}))},setSettings(e){i=e.sfx,a=e.volume;let n=i?r(a):0;t?.setVolume(n),(!i||n===0)&&t?.stopAll()},handleEvents(e,r){if(c()&&t)for(let r of e)t.playEvent(n,r)},setCritical(){},play(){},suspend(){o=!0,t?.stopAll(),e&&e.suspend().catch(()=>{})},resume(){o=!1,e&&e.resume().catch(()=>{})}};return f.set(p,()=>({state:e?.state??`locked`,voices:0,volume:i?r(a):0,sfx:i,plan:n})),p}export{r as a,o as i,p as n,a as o,n as r,i as s,h as t};