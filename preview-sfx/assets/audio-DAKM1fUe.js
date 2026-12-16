import{Z as e,k as t,n}from"./constants-Dk9EXLI0.js";import{r}from"./appearance-VmSB-hso.js";var i={maxVoices:12,landWindow:t,landCount:4,attack:.005,floor:1e-4,master:n,smoothing:.015,novaSilence:.15,criticalHz:70,criticalSeconds:.12,criticalInterval:1e3};function a(e){return(Number.isFinite(e)?Math.min(100,Math.max(0,e)):0)/100*i.master}function o(e){return 523*2**(-e/6)}function s(e){return .2+.05*e}function c(e,t){return o(e)*2*2**(Math.max(0,t-1)/6)}function l(e,t){let n=new Float64Array(e).fill(-1/0),r=0;return{accept(i){return i-n[r]<t?!1:(n[r]=i,r=(r+1)%e,!0)},reset(){n.fill(-1/0),r=0}}}function u(e){let t=e|0;return t=Math.imul(t^t>>>16,73244475),t=Math.imul(t^t>>>16,73244475),((t^t>>>16)>>>0)/4294967296}function d(t,n){let r=u(n),i=720*(e[0]/e[t])**.32*(.98+r*.04),a=(.16+t*.008)*(.96+r*.08);return[1,1.483,2.137].map((e,t)=>({frequency:i*e,endFrequency:i*e*(.42+t*.025),wave:`sine`,gain:[.08,.035,.02][t]*(.94+r*.12),seconds:a/(1+t*.35),delay:0,attackSeconds:.01+r*.002,tailGroup:`launch`}))}function f(e){let t=e.sourceTier??0;switch(e.kind){case`launch`:return d(t,e.sequence);case`land`:{let t=r(e.impactSpeed??0);return[{frequency:100+t*70,endFrequency:55,wave:`triangle`,gain:.012+t*.028,seconds:.07+t*.07,delay:0}]}case`merge`:{let n=o(t),r=s(t),i=[{frequency:n,wave:`triangle`,gain:.036,seconds:r,delay:0},{frequency:n*1.5,wave:`triangle`,gain:.022,seconds:r,delay:.09}];return(e.chain??1)>1&&i.push({frequency:c(t,e.chain),wave:`sine`,gain:.018,seconds:r,delay:0}),i}case`supernova`:return[131,196,262,330].map(e=>({frequency:e,wave:`sine`,gain:.032,seconds:1.2,delay:i.novaSilence}));case`overLimitStart`:return[{frequency:95,endFrequency:70,wave:`sine`,gain:.035,seconds:.24,delay:0}];case`overLimitEnd`:return[{frequency:300,endFrequency:130,wave:`sine`,gain:.025,seconds:.32,delay:0}];case`special`:switch(e.specialPhase){case`open`:case`ignite`:return[{frequency:95,endFrequency:70,wave:`sine`,gain:.035,seconds:.24,delay:0}];case`close`:return[{frequency:300,endFrequency:130,wave:`sine`,gain:.025,seconds:.32,delay:0}];case`swallow`:return[{frequency:100,endFrequency:55,wave:`triangle`,gain:.02,seconds:.1,delay:0}];case`pulse`:{let e=o(4),t=s(4);return[{frequency:e,wave:`triangle`,gain:.036,seconds:t,delay:0},{frequency:e*1.5,wave:`triangle`,gain:.022,seconds:t,delay:.09}]}default:return[]}default:return[]}}var p=.65,m=.2;function h(e){let t=Math.abs(e);return t<=p?e:Math.sign(e)*(p+m*Math.tanh((t-p)/m))}function g(){return Float32Array.from({length:32769},(e,t)=>h(t/16384-1))}var _=.012,v=.7;function y(e){let t=e.createGain(),n=e.createWaveShaper();n.curve=g(),n.oversample=`none`,t.gain.value=0,t.connect(n),n.connect(e.destination);let r=new Set,a=!1,o=0;function s(e){r.delete(e)&&(e.oscillator.disconnect(),e.envelope.disconnect())}return{get count(){return r.size},get trimmedTails(){return o},setVolume(n){t.gain.cancelScheduledValues(e.currentTime),a?t.gain.setTargetAtTime(n,e.currentTime,i.smoothing):t.gain.setValueAtTime(n,e.currentTime),a=!0},play(n){let a=new Set(n.map(e=>e.tailGroup).filter(Boolean)),c=new Set;for(let t of r)t.tailGroup&&!t.fading&&a.has(t.tailGroup)&&(c.add(t.tailGroup),t.envelope.gain.cancelAndHoldAtTime(e.currentTime),t.envelope.gain.exponentialRampToValueAtTime(i.floor,e.currentTime+_),t.oscillator.stop(e.currentTime+_),t.fading=!0,o++);let l=0;for(let a of n){if(r.size>=i.maxVoices)break;let n=e.currentTime+a.delay,o=n+a.seconds,u=e.createOscillator(),d=e.createGain();u.type=a.wave,u.frequency.setValueAtTime(a.frequency,n),a.endFrequency!==void 0&&u.frequency.exponentialRampToValueAtTime(a.endFrequency,o),d.gain.setValueAtTime(0,n),d.gain.linearRampToValueAtTime(a.gain*(c.has(a.tailGroup)?v:1),n+(a.attackSeconds??i.attack)),d.gain.exponentialRampToValueAtTime(i.floor,o),u.connect(d),d.connect(t);let f={oscillator:u,envelope:d,tailGroup:a.tailGroup,fading:!1};r.add(f),u.onended=()=>s(f),u.start(n),u.stop(o),l++}return l},stop(){for(let t of r){try{t.oscillator.stop(e.currentTime)}catch{}s(t)}}}}var b=[{slot:`01_launch`,label:`1. 射出`,short:`射出`},{slot:`02_land`,label:`2. 着地`,short:`着地`},{slot:`03_merge_light`,label:`3. 合体・軽`,short:`合体軽`},{slot:`04_merge_heavy`,label:`4. 合体・重/連鎖`,short:`合体重`},{slot:`05_supernova`,label:`5. 超新星`,short:`超新星`},{slot:`06_blackhole`,label:`6. ブラックホール`,short:`BH`},{slot:`07_comet`,label:`7. 虹の彗星`,short:`彗星`},{slot:`08_pulsar_core`,label:`8. パルサー/コア`,short:`コア`}],x=[0,2,4,7,9,12],S=.45;function C(e){return 2**(Math.max(-4,Math.min(6,e))/12)}function w(e=.03){return 1+(Math.random()*2-1)*e}function T(e){let t=e.createGain();t.gain.value=.7*S;let n=e.createGain();n.gain.value=1;let i=e.createGain();i.gain.value=1;let a=e.createDynamicsCompressor();a.threshold.value=-6,a.knee.value=8,a.ratio.value=10,a.attack.value=.003,a.release.value=.14,n.connect(t),i.connect(t),t.connect(a),a.connect(e.destination);let o={crisp:{},tactile:{}},s={crisp:null,tactile:null},c=new Set,l={};function u(e,t){return new URL(`./audio/${e}/${t}.ogg`,window.location.href).href}async function d(t){if(s[t])return s[t];let n=Promise.all(b.map(async({slot:n})=>{if(!o[t][n])try{let r=await fetch(u(t,n));if(!r.ok)return;let i=await r.arrayBuffer(),a=await e.decodeAudioData(i.slice(0));o[t][n]=a}catch{}})).then(()=>void 0);return s[t]=n,n}function f(e){return Object.keys(o[e]).length>=b.length}function p(n){let r=e.currentTime,i=Math.max(0,Math.min(1,n))*S;t.gain.setTargetAtTime(i,r,.015)}function m(t=.7){let r=e.currentTime;n.gain.cancelScheduledValues(r),n.gain.setValueAtTime(n.gain.value,r),n.gain.linearRampToValueAtTime(.45,r+.02),n.gain.linearRampToValueAtTime(1,r+t)}function h(t,r,a){let s=o[t][r];if(!s)return d(t),!1;let u=e.currentTime,f=r===`02_land`?.065:r===`01_launch`?.055:.025;if(u-(l[r]??-1)<f)return!0;l[r]=u;let p=e.createBufferSource();p.buffer=s,p.playbackRate.value=Math.max(.6,Math.min(1.8,a?.rate??1));let h=e.createGain();return h.gain.value=a?.gain??1,p.connect(h),h.connect(a?.duckOthers?i:n),a?.duckOthers&&m(.8),c.add(p),p.onended=()=>{c.delete(p),p.disconnect(),h.disconnect()},p.start(u),!0}function g(e,t){if(t.special===`comet`&&(t.kind===`launch`||t.kind===`merge`))return h(e,`07_comet`,{rate:t.kind===`merge`?1.08:.98,gain:t.kind===`merge`?.9:.78});switch(t.kind){case`launch`:return h(e,`01_launch`,{rate:w(.03),gain:.72});case`land`:{let n=r(t.impactSpeed??0);return h(e,`02_land`,{rate:(.94+n*.1)*w(.03),gain:.42+n*.35})}case`merge`:{let n=t.sourceTier??0,r=Math.max(1,t.chain??1),i=x[Math.min(x.length-1,r-1)]??0,a=n>=4||r>=3,o=C((a?(n-5)*.7:(n-1)*.85)+i*.5);return h(e,a?`04_merge_heavy`:`03_merge_light`,{rate:o,gain:a?.92:.82})}case`supernova`:return h(e,`05_supernova`,{rate:1,gain:1,duckOthers:!0});case`special`:return t.special===`blackHole`?t.specialPhase===`swallow`?h(e,`06_blackhole`,{rate:1.25,gain:.6}):t.specialPhase===`close`?h(e,`06_blackhole`,{rate:1.12,gain:.72}):h(e,`06_blackhole`,{rate:1,gain:.9,duckOthers:!0}):t.special===`pulsar`&&h(e,`08_pulsar_core`,{rate:t.specialPhase===`pulse`?1.06:.96,gain:.88,duckOthers:t.specialPhase===`pulse`});case`corePulse`:return t.corePulsePhase===`ready`?h(e,`08_pulsar_core`,{rate:1.14,gain:.58}):t.corePulsePhase===`activate`?h(e,`08_pulsar_core`,{rate:1,gain:1,duckOthers:!0}):t.corePulsePhase===`resonance`&&h(e,`04_merge_heavy`,{rate:1.12,gain:.85});default:return!1}}function _(){for(let e of c)try{e.stop()}catch{}c.clear()}return{preload:d,isReady:f,setVolume:p,playSlot:h,playEvent:g,stopAll:_}}var E=[{id:`crisp`,label:`爽快ポップ (CC0)`,desc:`Kenney CC0プロ録音：軽快で澄んだパズル手応え`},{id:`tactile`,label:`物理・響き (CC0)`,desc:`Kenney CC0プロ録音：ガラス・木・ベルの重みある響き`},{id:`synth`,label:`旧・合成`,desc:`比較用の従来WebAudio合成音`}];function D(e){if(typeof document>`u`||document.getElementById(`gc-sfx-bar`))return;let t=document.createElement(`style`);t.textContent=`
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
      background: rgba(5, 6, 10, 0.90);
      border: 1px solid rgba(255, 255, 255, 0.18);
      backdrop-filter: blur(8px);
      color: #e6ebf5;
      font-size: 11px;
      letter-spacing: 0.04em;
    }
    .gc-sfx-tag {
      color: rgba(230, 235, 245, 0.55);
      padding: 0 6px 0 4px;
      user-select: none;
      white-space: nowrap;
    }
    .gc-sfx-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: transparent;
      color: rgba(230, 235, 245, 0.78);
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
      color: rgba(230, 235, 245, 0.62);
      margin-bottom: 2px;
    }
    @media (max-width: 540px) {
      #gc-sfx-bar { top: 4px; width: 96vw; }
      .gc-sfx-row { flex-wrap: wrap; justify-content: center; }
      .gc-sfx-tag { display: none; }
      .gc-sfx-btn { padding: 4px 6px; font-size: 10px; }
    }
  `,document.head.appendChild(t);let n=document.createElement(`div`);n.id=`gc-sfx-bar`;let r=document.createElement(`div`);r.className=`gc-sfx-row`;let i=document.createElement(`span`);i.className=`gc-sfx-tag`,i.textContent=`SFX`,r.appendChild(i);let a=new Map;for(let t of E){let n=document.createElement(`button`);n.type=`button`,n.className=`gc-sfx-btn`,n.textContent=t.label,n.title=t.desc,n.addEventListener(`click`,()=>{e.setPack(t.id),l()}),a.set(t.id,n),r.appendChild(n)}let o=document.createElement(`button`);o.type=`button`,o.className=`gc-sfx-btn`,o.textContent=`単体試聴 ▼`,r.appendChild(o);let s=document.createElement(`div`);s.className=`gc-sfx-drawer`,s.dataset.open=`false`;let c=document.createElement(`div`);c.className=`gc-sfx-desc`,s.appendChild(c);for(let t of b){let n=document.createElement(`button`);n.type=`button`,n.className=`gc-sfx-btn`,n.textContent=t.label,n.addEventListener(`click`,()=>{e.previewSlot(t.slot)}),s.appendChild(n)}o.addEventListener(`click`,()=>{let e=s.dataset.open!==`true`;s.dataset.open=e?`true`:`false`,o.textContent=e?`単体試聴 ▲`:`単体試聴 ▼`});function l(){let t=e.getPack();for(let[e,n]of a)n.dataset.active=e===t?`true`:`false`;let n=E.find(e=>e.id===t);c.textContent=n?`選択中: ${n.label} — ${n.desc}（プレイ中いつでも切替可）`:``}l(),n.appendChild(r),n.appendChild(s),document.body.appendChild(n)}var O=new WeakMap;function k(e){return O.get(e)?.()??{state:`locked`,voices:0,volume:0,sfx:!1,pack:`crisp`}}function A(){if(typeof window>`u`)return`crisp`;let e=new URLSearchParams(window.location.search).get(`sfx`);return e===`crisp`||e===`tactile`||e===`synth`?e:`crisp`}function j(){let e=null,t=null,n=null,r=A(),o=!0,s=70,c=!1,u=0,d=l(i.landCount,i.landWindow);function p(){if(!e){if(typeof globalThis.AudioContext!=`function`)return!1;try{e=new AudioContext,t=y(e),n=T(e);let r=o?a(s):0;t.setVolume(r),n.setVolume(r),n.preload(`crisp`),n.preload(`tactile`)}catch{return e=null,t=null,n=null,!1}}return!0}function m(){return!!e&&!!t&&!c&&o&&a(s)>0&&e.state===`running`}function h(i){if(p()&&e){if(e.state!==`running`){e.resume().then(()=>h(i)).catch(()=>{});return}if(r===`synth`){({"01_launch":()=>t?.play(f({sequence:1,tick:1,kind:`launch`,sourceTier:1})),"02_land":()=>t?.play(f({sequence:1,tick:1,kind:`land`,impactSpeed:320})),"03_merge_light":()=>t?.play(f({sequence:1,tick:1,kind:`merge`,sourceTier:1,chain:1})),"04_merge_heavy":()=>t?.play(f({sequence:1,tick:1,kind:`merge`,sourceTier:5,chain:3})),"05_supernova":()=>t?.play(f({sequence:1,tick:1,kind:`supernova`,sourceTier:8})),"06_blackhole":()=>t?.play(f({sequence:1,tick:1,kind:`special`,special:`blackHole`,specialPhase:`open`})),"07_comet":()=>t?.play(f({sequence:1,tick:1,kind:`merge`,sourceTier:4,special:`comet`})),"08_pulsar_core":()=>t?.play(f({sequence:1,tick:1,kind:`special`,special:`pulsar`,specialPhase:`pulse`}))})[i]();return}n?.playSlot(r,i,{gain:.9})}}if(typeof window<`u`&&typeof document<`u`){let e=()=>D({getPack:()=>r,setPack:e=>{r=e,e!==`synth`&&p()&&n?.preload(e)},previewSlot:h});document.readyState===`loading`?document.addEventListener(`DOMContentLoaded`,e,{once:!0}):e()}let g={unlock(){p()&&e&&(c||e.resume().catch(()=>{}))},setSettings(e){o=e.sfx,s=e.volume;let r=o?a(s):0;t?.setVolume(r),n?.setVolume(r),(!o||r===0)&&(t?.stop(),n?.stopAll())},handleEvents(a,o){if(m()&&e&&t)for(let o of a)e.currentTime<u&&o.kind!==`supernova`||(o.kind!==`land`||d.accept(e.currentTime))&&(o.kind===`supernova`&&(t.stop(),u=e.currentTime+i.novaSilence),!(r!==`synth`&&n&&n.playEvent(r,o))&&t.play(f(o)))},setCritical(){},play(e){m()&&n&&r!==`synth`&&e===`bestScore`&&n.playSlot(r,`07_comet`,{rate:1.05,gain:.85})},suspend(){c=!0,t?.stop(),n?.stopAll(),d.reset(),e&&e.suspend().catch(()=>{})},resume(){c=!1,e&&e.resume().catch(()=>{})}};return O.set(g,()=>({state:e?.state??`locked`,voices:t?.count??0,volume:o?a(s):0,sfx:o,pack:r})),g}export{i as a,f as i,k as n,a as o,y as r,j as t};