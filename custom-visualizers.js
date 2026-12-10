/**
 * ═══════════════════════════════════════════════════════════════
 *  Adhan App — 76 Custom Audio Visualizers
 *  Ported from the Open Source Audio Visualizers Collection
 *  Uses the main app's Web Audio context & filter chain
 * ═══════════════════════════════════════════════════════════════
 */
(function () {
  'use strict';

  let currentVizFn = null;
  let isRunning = false;
  let frameId = null;
  let anlFull = null;
  let connectedSource = null;
  let zeroFrames = 0;
  let fqF = new Uint8Array(2048);
  let tmF = new Uint8Array(2048);
  let fqL = new Uint8Array(2048);
  let fqR = new Uint8Array(2048);
  let beatH = [], lastBeat = 0, eBuf = [], beatFlash = 0;
  let connectTimer = null;

  // State storage — Proxy so each visualizer gets its own namespace
  const _ST = {};
  const ST = new Proxy(_ST, {
    get(t, p) { const k = currentVizFn || String(p); return t[k]; },
    set(t, p, v) { const k = currentVizFn || String(p); t[k] = v; return true; }
  });
  const _SB = {};
  const SB = new Proxy(_SB, {
    get(t, p) { const k = String(currentVizFn || '') + '_' + String(p); return t[k]; },
    set(t, p, v) { const k = String(currentVizFn || '') + '_' + String(p); t[k] = v; return true; }
  });

  // ── 3D Engine ────────────────────────────────────────────────
  function proj(x,y,z,W,H,fov,camZ){fov=fov||320;camZ=camZ||4;const dz=z+camZ;if(dz<0.01)return null;const f=fov/dz;return{x:x*f+W/2,y:y*f+H/2,s:Math.max(0,f)};}
  function rx(v,a){return{x:v.x,y:v.y*Math.cos(a)-v.z*Math.sin(a),z:v.y*Math.sin(a)+v.z*Math.cos(a)};}
  function ry(v,a){return{x:v.x*Math.cos(a)+v.z*Math.sin(a),y:v.y,z:-v.x*Math.sin(a)+v.z*Math.cos(a)};}
  // rz kept for completeness
  // function rz(v,a){return{x:v.x*Math.cos(a)-v.y*Math.sin(a),y:v.x*Math.sin(a)+v.y*Math.cos(a),z:v.z};}

  // ── Helpers ──────────────────────────────────────────────────
  const CV_CANVAS = 'cvCanvas';

  // ── Theme background ──────────────────────────────────────────
  // Read --bg-a CSS variable so the canvas background matches the current theme.
  // Called once at init and whenever the settings select changes.
  let _bgColor = 'rgb(6,9,19)'; // safe dark default

  function refreshBgColor() {
    try {
      const v = getComputedStyle(document.documentElement)
                  .getPropertyValue('--bg-a').trim();
      if (v) _bgColor = v;
    } catch(e) {}
  }

  // ── Canvas context ────────────────────────────────────────────
  // Resize only when dimensions or DPR actually change; clear via clearRect.
  function gc(id){
    const c=document.getElementById(id||CV_CANVAS);
    if(!c)return null;
    const w=c.offsetWidth,h=c.offsetHeight;
    if(!w||!h)return null;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    if(c._cvW!==w||c._cvH!==h||c._cvDpr!==dpr){
      c.width=Math.round(w*dpr);
      c.height=Math.round(h*dpr);
      c._cvW=w;c._cvH=h;c._cvDpr=dpr;
    }
    const x=c._cvCtx||(c._cvCtx=c.getContext('2d'));
    if(!x)return null;
    x.setTransform(dpr,0,0,dpr,0,0);
    x.clearRect(0,0,w,h);
    // Pre-fill with page background so draw functions inherit theme color
    x.fillStyle=_bgColor;
    x.fillRect(0,0,w,h);
    return{x,W:w,H:h};
  }
  function avg(a,s,e){const ee=Math.min(e,a.length);const n=ee-s;if(n<=0)return 0;let t=0;for(let i=s;i<ee;i++)t+=a[i];return t/n;}
  function hsl(h,s,l){return`hsl(${h},${s}%,${l}%)`;}
  function hsla(h,s,l,a){return`hsla(${h},${s}%,${l}%,${a})`;}
  function sbuf(id,W,H){if(!SB[id]||SB[id].width!==W||SB[id].height!==H){const c=document.createElement('canvas');c.width=W;c.height=H;SB[id]=c;}return SB[id];}
  function gS(id,k,d){if(!ST[id])ST[id]={};if(ST[id][k]===undefined)ST[id][k]=d;return ST[id][k];}
  function sS(id,k,v){if(!ST[id])ST[id]={};ST[id][k]=v;}

  // ── Beat Detection ───────────────────────────────────────────
  function detectBeat(b){
    eBuf.push(b);if(eBuf.length>43)eBuf.shift();
    const m=eBuf.reduce((a,c)=>a+c,0)/eBuf.length,now=Date.now();
    if(b>m*1.42&&now-lastBeat>270){lastBeat=now;beatFlash=1;beatH.push(now);if(beatH.length>8)beatH.shift();}
    else beatFlash=Math.max(0,beatFlash-.065);
  }

  // ── Idle Animation (no audio) ────────────────────────────────
  function updateIdleData(){
    const t=Date.now()*.001;
    for(let i=0;i<fqF.length;i++){
      const n=i/fqF.length;
      fqF[i]=Math.max(0,Math.floor(
        22 + 16*Math.sin(n*4+t*0.9) + 12*Math.sin(n*7-t*1.3)
        + 8*Math.sin(n*2.5+t*0.5) + 6*Math.sin(n*14+t*2.5)
        + (n<0.15 ? (0.15-n)*120*(0.5+0.5*Math.sin(t*1.6)) : 0)
        + (n>0.85 ? 8*Math.sin(t*3.5+i*0.4)*(n-0.85)*6.67 : 0)
      ));
    }
    for(let i=0;i<tmF.length;i++) tmF[i]=128+Math.floor(Math.sin(i*.06+t*3.5)*18+Math.sin(i*.02-t*1.8)*10);
    fqL.set(fqF);fqR.set(fqF);
  }

  // ════════════════════════════════════════════════════════════
  //  ALL 76 DRAW FUNCTIONS
  // ════════════════════════════════════════════════════════════
  const DR = {

  // ── Spectrum Bars ────────────────────────────────────────────
  bars(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const n=100,bw=W/n;for(let i=0;i<n;i++){const v=fqF[i]/255,h=v*H;x.fillStyle=hsl(i/n*260+40,90,28+v*48);x.fillRect(i*bw,H-h,bw-1,h);x.fillStyle=`rgba(255,255,255,${v*.3})`;x.fillRect(i*bw,H-h,bw-1,2);}},

  barsGrad(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const n=80,bw=W/n;for(let i=0;i<n;i++){const v=fqF[i]/255,h=v*H;const gr=x.createLinearGradient(0,H,0,H-h);gr.addColorStop(0,hsl(240,90,22));gr.addColorStop(.5,hsl(180,90,38));gr.addColorStop(1,hsl(55,100,62));x.fillStyle=gr;x.fillRect(i*bw,H-h,bw-1,h);}},

  logBars(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const n=80,bins=fqF.length;for(let i=0;i<n;i++){const fi=Math.floor(Math.pow(bins*.7,i/n));const v=fqF[Math.min(fi,bins-1)]/255,h=v*H;x.fillStyle=hsl(270-i/n*210,85,22+v*46);x.fillRect(i*W/n,H-h,W/n-1,h);}},

  mirrorBars(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const n=80,bw=W/n,cy=H/2;for(let i=0;i<n;i++){const v=fqF[i]/255,h=v*cy;x.fillStyle=hsl(200+i/n*130,80,22+v*44);x.fillRect(i*bw,cy-h,bw-1,h);x.fillRect(i*bw,cy,bw-1,h);}x.strokeStyle='rgba(255,255,255,.08)';x.beginPath();x.moveTo(0,cy);x.lineTo(W,cy);x.stroke();},

  thickBars(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,W,H);const n=48,bw=W/n;for(let i=0;i<n;i++){const v=fqF[Math.floor(i/n*80)]/255,h=v*H;const hue=i<16?0:i<32?60:120;x.fillStyle=hsl(hue,85,20+v*50);x.fillRect(i*bw+1,H-h,bw-2,h);x.fillStyle=`rgba(255,255,255,${v*.4})`;x.fillRect(i*bw+1,H-h,bw-2,3);}},

  octave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const bands=[[0,2,'31Hz'],[2,5,'63'],[5,10,'125'],[10,20,'250'],[20,40,'500'],[40,80,'1k'],[80,140,'2k'],[140,200,'4k'],[200,300,'8k'],[300,512,'16k']];const bw=W/bands.length;bands.forEach(([s,e,lb],i)=>{const v=avg(fqF,s,e)/255,h=v*H*.88;const hue=i/bands.length*240+120;const gr=x.createLinearGradient(0,H,0,H-h);gr.addColorStop(0,hsl(hue,90,16));gr.addColorStop(1,hsl(hue,90,56));x.fillStyle=gr;x.fillRect(i*bw+2,H-h,bw-4,h);x.fillStyle='rgba(255,255,255,.4)';x.fillRect(i*bw+2,H-h,bw-4,2);x.fillStyle='rgba(160,160,255,.55)';x.font='9px mono';x.textAlign='center';x.fillText(lb,i*bw+bw/2,H-2);});},

  bark(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const nb=24,bins=fqF.length;for(let i=0;i<nb;i++){const fl=600*Math.sinh(i/6),fh=600*Math.sinh((i+1)/6);const il=Math.floor(fl/22050*bins),ih=Math.min(Math.floor(fh/22050*bins),bins-1);const v=avg(fqF,Math.max(0,il),Math.max(1,ih))/255,bw=W/nb,bh=v*H*.88;const hue=240-i/nb*200;const gr=x.createLinearGradient(0,H,0,H-bh);gr.addColorStop(0,hsl(hue,90,16));gr.addColorStop(1,hsl(hue-20,90,56));x.fillStyle=gr;x.fillRect(i*bw+1,H-bh,bw-2,bh);x.fillStyle='rgba(255,255,255,.35)';x.fillRect(i*bw+1,H-bh,bw-2,2);}},

  mel(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const nm=32,bins=fqF.length,mn=1125*Math.log(1+80/700),mx=1125*Math.log(1+8000/700);for(let i=0;i<nm;i++){const mf=mn+(mx-mn)*i/nm,hz=700*(Math.exp(mf/1125)-1),fi=Math.min(Math.floor(hz/22050*bins),bins-1);const v=fqF[fi]/255,bw=W/nm,bh=v*H*.88,hue=270-i/nm*200;x.fillStyle=hsl(hue,85,20+v*46);x.fillRect(i*bw+1,H-bh,bw-2,bh);}},

  dbSpec(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);x.strokeStyle='rgba(255,255,255,.05)';x.lineWidth=.5;for(let db=0;db<=60;db+=10){const y=H-(db/60)*H;x.beginPath();x.moveTo(0,y);x.lineTo(W,y);x.stroke();}const n=120;x.strokeStyle='#60a5fa';x.lineWidth=1.5;x.shadowBlur=4;x.shadowColor='#60a5fa';x.beginPath();for(let i=0;i<n;i++){const v=fqF[i]/255,db=v>0?20*Math.log10(v+.001):-60;const y=H-((db+60)/60)*H,px=i/n*W;i===0?x.moveTo(px,y):x.lineTo(px,y);}x.stroke();x.shadowBlur=0;},

  led(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='#000';x.fillRect(0,0,W,H);const n=28,segs=16,bw=W/n,sh=H/segs;for(let i=0;i<n;i++){const v=avg(fqF,Math.floor(i/n*80),Math.floor(i/n*80)+5)/255;for(let s=0;s<segs;s++){const lit=s/segs<v,hue=s/segs<.6?120:s/segs<.82?60:0;x.fillStyle=lit?hsl(hue,90,45):`rgba(${hue===120?'0,40,0':hue===60?'40,35,0':'40,0,0'},.7)`;x.fillRect(i*bw+1,(segs-1-s)*sh+1,bw-2,sh-2);}}},

  // ── Waveforms ────────────────────────────────────────────────
  wave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);x.strokeStyle='#38bdf8';x.lineWidth=2;x.shadowBlur=8;x.shadowColor='#38bdf8';x.beginPath();for(let i=0;i<tmF.length;i++){const px=i/tmF.length*W,py=(tmF[i]/128-1)*H*.44+H/2;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();x.shadowBlur=0;},

  mirrorWave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);[[1,'#a78bfa'],[-1,'#f472b6']].forEach(([dir,col])=>{x.strokeStyle=col;x.lineWidth=1.5;x.shadowBlur=5;x.shadowColor=col;x.beginPath();for(let i=0;i<tmF.length;i++){const px=i/tmF.length*W,py=H/2+dir*(tmF[i]/128-1)*H*.38;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();x.shadowBlur=0;});},

  fillWave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const cy=H/2;x.beginPath();x.moveTo(0,cy);for(let i=0;i<tmF.length;i++)x.lineTo(i/tmF.length*W,(tmF[i]/128-1)*H*.42+cy);x.lineTo(W,cy);x.closePath();const gr=x.createLinearGradient(0,0,0,H);gr.addColorStop(0,'rgba(99,102,241,.6)');gr.addColorStop(.5,'rgba(139,92,246,.3)');gr.addColorStop(1,'rgba(236,72,153,.1)');x.fillStyle=gr;x.fill();x.strokeStyle='#818cf8';x.lineWidth=1.5;x.beginPath();for(let i=0;i<tmF.length;i++)i===0?x.moveTo(0,(tmF[0]/128-1)*H*.42+cy):x.lineTo(i/tmF.length*W,(tmF[i]/128-1)*H*.42+cy);x.stroke();},

  colorWave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const cy=H/2,segs=5;for(let s=0;s<segs;s++){const fs=Math.floor(s/segs*tmF.length),fe=Math.floor((s+1)/segs*tmF.length);x.strokeStyle=hsl(s*72+180,85,52);x.lineWidth=2;x.beginPath();for(let i=fs;i<fe;i++){const px=i/tmF.length*W,py=(tmF[i]/128-1)*H*.43+cy;i===fs?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();}},

  oscillo(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='#020810';x.fillRect(0,0,W,H);x.strokeStyle='rgba(0,255,80,.15)';x.lineWidth=.5;for(let i=0;i<4;i++){x.beginPath();x.moveTo(0,H/4*(i+1));x.lineTo(W,H/4*(i+1));x.stroke();}for(let i=0;i<8;i++){x.beginPath();x.moveTo(W/8*(i+1),0);x.lineTo(W/8*(i+1),H);x.stroke();}x.strokeStyle='rgba(0,255,80,.85)';x.lineWidth=2;x.shadowBlur=6;x.shadowColor='rgba(0,255,80,.6)';x.beginPath();for(let i=0;i<tmF.length;i++){const px=i/tmF.length*W,py=(tmF[i]/128-1)*H*.44+H/2;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();x.shadowBlur=0;},

  circWave(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const cx=W/2,cy=H/2,R=Math.min(W,H)*.35;x.strokeStyle='#a78bfa';x.lineWidth=2;x.shadowBlur=6;x.shadowColor='#a78bfa';x.beginPath();for(let i=0;i<=tmF.length;i++){const a=i/tmF.length*Math.PI*2,v=(tmF[i%tmF.length]/128-1)*R*.4;const r=R+v;i===0?x.moveTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r):x.lineTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);}x.closePath();x.stroke();x.shadowBlur=0;},

  // ── Radial / Circular ────────────────────────────────────────
  radial(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const cx=W/2,cy=H/2,R=Math.min(W,H)*.2,n=120;for(let i=0;i<n;i++){const v=fqF[i]/255,a=i/n*Math.PI*2-Math.PI/2;x.strokeStyle=hsl(i/n*360,90,28+v*48);x.lineWidth=W/n*.8;x.shadowBlur=3*v;x.shadowColor=hsl(i/n*360,90,58);x.beginPath();x.moveTo(cx+Math.cos(a)*R,cy+Math.sin(a)*R);x.lineTo(cx+Math.cos(a)*(R+v*H*.38),cy+Math.sin(a)*(R+v*H*.38));x.stroke();}x.shadowBlur=0;},

  pulse(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const cx=W/2,cy=H/2;for(let l=0;l<7;l++){const v=avg(fqF,l*17,l*17+17)/255,r=(l+1)/8*Math.min(W,H)*.44,hue=l/7*240+160;x.beginPath();x.arc(cx,cy,r+v*18,0,Math.PI*2);x.strokeStyle=hsl(hue,80,18+v*56);x.lineWidth=1.5+v*4;x.shadowBlur=v*10;x.shadowColor=hsl(hue,90,60);x.stroke();x.shadowBlur=0;}},

  spiral(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const off=gS(id,'o',0);sS(id,'o',off+.014);const cx=W/2,cy=H/2;x.beginPath();for(let i=0;i<200;i++){const t=i/200,fi=Math.floor(t*100),v=fqF[fi]/255,a=t*Math.PI*2*3.5+off;const r=t*Math.min(W,H)*.42+v*14;const px=cx+Math.cos(a)*r,py=cy+Math.sin(a)*r;x.strokeStyle=hsl(t*360,80,28+v*42);x.lineWidth=1.5;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();},

  ringStack(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const off=gS(id,'o',0);sS(id,'o',off+.012);const cx=W/2,cy=H/2;for(let ri=0;ri<10;ri++){const v=avg(fqF,ri*8,ri*8+10)/255,r=(ri+1)/10*Math.min(W,H)*.44;const hue=(ri*28+off*25)%360;x.strokeStyle=hsl(hue,80,16+v*58);x.lineWidth=1+v*3;x.beginPath();for(let si=0;si<=64;si++){const a=si/64*Math.PI*2+off*(ri%2?1:-1);const fr=fqF[ri*5+(si%20)]||0,rv=r+fr/255*18;x.lineTo(cx+Math.cos(a)*rv,cy+Math.sin(a)*rv);}x.closePath();x.stroke();}},

  solar(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.03);const cx=W/2,cy=H/2,bass=avg(fqF,0,10)/255,cr=12+bass*22;const cg=x.createRadialGradient(cx,cy,0,cx,cy,cr);cg.addColorStop(0,'rgba(255,240,100,.9)');cg.addColorStop(1,'rgba(255,80,0,0)');x.fillStyle=cg;x.beginPath();x.arc(cx,cy,cr,0,Math.PI*2);x.fill();for(let i=0;i<40;i++){const a=i/40*Math.PI*2+t,v=fqF[Math.floor(i/40*80)]/255;x.strokeStyle=`hsla(${30+v*35},100%,${32+v*48}%,${.22+v*.58})`;x.lineWidth=1.5+v*3;x.beginPath();x.moveTo(cx+Math.cos(a)*cr,cy+Math.sin(a)*cr);x.lineTo(cx+Math.cos(a)*(cr+v*H*.38),cy+Math.sin(a)*(cr+v*H*.38));x.stroke();}},

  crystal(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);const cx=W/2,cy=H/2,sp=14;for(let s=0;s<sp;s++){const a=s/sp*Math.PI*2,v=avg(fqF,s*6,s*6+6)/255,r=v*Math.min(W,H)*.43,hue=s/sp*360;x.strokeStyle=hsl(hue,90,26+v*50);x.lineWidth=1+v*2.5;x.shadowBlur=v*10;x.shadowColor=hsl(hue,90,62);x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);x.stroke();x.shadowBlur=0;}},

  arcSpec(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const cx=W/2,cy=H*.92,n=90,mR=Math.min(W,H)*.9;for(let i=0;i<n;i++){const v=fqF[i]/255,a=Math.PI+(i/n)*Math.PI,r1=mR*.3,r2=r1+v*mR*.62,hue=180+i/n*180;x.strokeStyle=hsl(hue,88,26+v*50);x.lineWidth=W/n*.82;x.shadowBlur=v*4;x.shadowColor=hsl(hue,90,58);x.beginPath();x.moveTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1);x.lineTo(cx+Math.cos(a)*r2,cy+Math.sin(a)*r2);x.stroke();}x.shadowBlur=0;},

  constellation(id){if(!ST[id])ST[id]={pts:Array.from({length:65},()=>({x:Math.random(),y:Math.random(),hue:Math.random()*360}))};const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const bass=avg(fqF,0,10)/255;ST[id].pts.forEach((p,i)=>{const v=fqF[Math.floor(i/65*80)]/255,px=p.x*W,py=p.y*H;ST[id].pts.forEach((q,j)=>{if(j<=i)return;const dist=Math.hypot(p.x*W-q.x*W,p.y*H-q.y*H);if(dist<75+bass*45){x.strokeStyle=`rgba(150,200,255,${(1-dist/120)*v*.42})`;x.lineWidth=.5;x.beginPath();x.moveTo(px,py);x.lineTo(q.x*W,q.y*H);x.stroke();}});x.beginPath();x.arc(px,py,1.5+v*4,0,Math.PI*2);x.fillStyle=hsl(p.hue,80,46+v*40);x.fill();});},

  ringFire(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.04);const cx=W/2,cy=H/2;for(let i=0;i<80;i++){const a=i/80*Math.PI*2+t,v=fqF[i]/255,r=Math.min(W,H)*.28+v*H*.22;x.strokeStyle=`hsla(${v*60+t*20%60},100%,${25+v*55}%,${.4+v*.5})`;x.lineWidth=2+v*3;x.shadowBlur=v*8;x.shadowColor=`hsl(${v*60},100%,60%)`;x.beginPath();x.moveTo(cx+Math.cos(a)*(r-.5),cy+Math.sin(a)*(r-.5));x.lineTo(cx+Math.cos(a)*(r+v*15+.5),cy+Math.sin(a)*(r+v*15+.5));x.stroke();}x.shadowBlur=0;},

  doubleSpiral(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const off=gS(id,'o',0);sS(id,'o',off+.018);const cx=W/2,cy=H/2;for(let sp=0;sp<2;sp++){x.beginPath();for(let i=0;i<180;i++){const t=i/180,fi=Math.floor(t*80),v=fqF[fi]/255,a=t*Math.PI*2*4+off+(sp*Math.PI),r=t*Math.min(W,H)*.42+v*12;x.strokeStyle=hsl((t*300+off*20+sp*180)%360,80,25+v*45);x.lineWidth=1.2;const px=cx+Math.cos(a)*r,py=cy+Math.sin(a)*r;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();}},

  // ── Analytical ───────────────────────────────────────────────
  spectrogram(id){const g=gc(id);if(!g)return;const{x,W,H}=g;const buf=sbuf(id,W,H);const bx=buf.getContext('2d');bx.drawImage(buf,-1,0);for(let i=0;i<H;i++){const fi=Math.floor(i/H*fqF.length*.7),v=fqF[fi]/255;bx.fillStyle=`hsl(${280-v*240},90%,${v*65+5}%)`;bx.fillRect(W-1,H-1-i,1,1);}x.drawImage(buf,0,0);},

  waterfall(id){const g=gc(id);if(!g)return;const{x,W,H}=g;const buf=sbuf(id,W,H);const bx=buf.getContext('2d');bx.drawImage(buf,0,2);for(let i=0;i<W;i++){const fi=Math.floor(i/W*fqF.length*.55),v=fqF[fi]/255;bx.fillStyle=`hsl(${240-v*240},85%,${v*70}%)`;bx.fillRect(i,0,1,2);}x.drawImage(buf,0,0);},

  heatmap(id){const g=gc(id);if(!g)return;const{x,W,H}=g;const buf=sbuf(id,W,H);const bx=buf.getContext('2d');bx.drawImage(buf,-2,0);for(let i=0;i<H;i++){const fi=Math.floor(i/H*fqF.length*.5),v=fqF[fi]/255;const r=Math.round(v*255),gg=Math.round(Math.max(0,v*2-1)*255),b=Math.round((1-v)*100);bx.fillStyle=`rgb(${r},${gg},${b})`;bx.fillRect(W-2,H-1-i,2,1);}x.drawImage(buf,0,0);},

  lissajous(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.18)';x.fillRect(0,0,W,H);x.strokeStyle='rgba(52,211,153,.75)';x.lineWidth=1.5;x.shadowBlur=5;x.shadowColor='#34d399';x.beginPath();const len=tmF.length;for(let i=0;i<len;i++){const px=(tmF[i]/128-1)*W*.44+W/2,py=(tmF[(i+Math.floor(len*.25))%len]/128-1)*H*.44+H/2;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();x.shadowBlur=0;},

  vector(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const cx=W/2,cy=H/2;x.strokeStyle='rgba(0,255,80,.06)';x.lineWidth=.5;for(let i=1;i<4;i++){x.beginPath();x.arc(cx,cy,i/4*Math.min(W,H)*.44,0,Math.PI*2);x.stroke();}x.beginPath();x.moveTo(0,cy);x.lineTo(W,cy);x.stroke();x.beginPath();x.moveTo(cx,0);x.lineTo(cx,H);x.stroke();for(let i=0;i<tmF.length-1;i+=2){const lv=tmF[i]/128-1,rv=tmF[(i+Math.floor(tmF.length/2))%tmF.length]/128-1;const px=(lv+rv)/2*W*.44+cx,py=(lv-rv)/2*H*.44+cy,amp=Math.abs(lv)+Math.abs(rv);x.beginPath();x.arc(px,py,1.2,0,Math.PI*2);x.fillStyle=`rgba(0,255,80,${.08+amp*.38})`;x.fill();}},

  vu(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);if(!ST[id])ST[id]={pk:Array(10).fill(0)};const n=10,cw=W/n,segs=22;for(let i=0;i<n;i++){const fi=Math.floor(i/n*90),v=avg(fqF,fi,fi+9)/255;ST[id].pk[i]=Math.max(ST[id].pk[i]*.96,v);const sh=H*.84/segs;for(let s=0;s<segs;s++){const lit=s/segs<v,hue=s/segs<.6?120:s/segs<.82?55:0;x.fillStyle=hsl(hue,lit?80:15,lit?44:10);x.fillRect(i*cw+2,H-H*.87+s*sh,cw-4,sh-1);}const ps=Math.floor(ST[id].pk[i]*segs);if(ps>0&&ps<segs){x.fillStyle=hsl(ps/segs<.6?120:ps/segs<.82?55:0,90,68);x.fillRect(i*cw+2,H-H*.87+ps*sh-1,cw-4,2);}}},

  chroma(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const notes=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],nc=[0,30,60,90,120,150,180,210,240,270,300,330],bins=fqF.length,ch=new Array(12).fill(0);for(let b=1;b<bins;b++){const freq=b/bins*22050;if(freq<27.5||freq>4186)continue;const midi=69+12*Math.log2(freq/440),pc=((Math.round(midi)%12)+12)%12;ch[pc]+=fqF[b]/255;}const mx=Math.max(...ch,.01);const bw=W/12;notes.forEach((n,i)=>{const v=ch[i]/mx,bh=v*H*.82,hue=nc[i];const gr=x.createLinearGradient(0,H,0,H-bh);gr.addColorStop(0,hsl(hue,85,16));gr.addColorStop(1,hsl(hue,90,52));x.fillStyle=gr;x.fillRect(i*bw+1,H-bh,bw-2,bh);x.fillStyle='rgba(255,255,255,.4)';x.fillRect(i*bw+1,H-bh,bw-2,2);x.fillStyle='rgba(200,200,255,.65)';x.font='9px Arial';x.textAlign='center';x.fillText(n,i*bw+bw/2,H-2);});},

  harmonics(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);for(let h=1;h<=16;h++){const fi=Math.min(Math.floor(h*h*1.5),fqF.length-1),v=fqF[fi]/255,bw=W/16,bh=v*H*.88,hue=240-(h-1)/15*180;const gr=x.createLinearGradient(0,H,0,H-bh);gr.addColorStop(0,hsl(hue,90,14));gr.addColorStop(1,hsl(hue,90,54));x.fillStyle=gr;x.fillRect((h-1)*bw+2,H-bh,bw-4,bh);x.fillStyle='rgba(160,180,255,.55)';x.font='9px mono';x.textAlign='center';x.fillText('H'+h,(h-1)*bw+bw/2,H-2);}},

  phasor(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.04);const cx=W/2,cy=H/2;x.strokeStyle='rgba(255,255,255,.04)';x.lineWidth=.5;x.beginPath();x.arc(cx,cy,Math.min(W,H)*.42,0,Math.PI*2);x.stroke();const segs=18;for(let i=0;i<segs;i++){const fi=Math.floor(i/segs*80),v=fqF[fi]/255,a=(fi*.12+t)%(Math.PI*2),r=v*Math.min(W,H)*.4,hue=i/segs*360;x.strokeStyle=hsl(hue,85,32+v*42);x.lineWidth=1+v*2;x.shadowBlur=v*7;x.shadowColor=hsl(hue,90,58);x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);x.stroke();x.beginPath();x.arc(cx+Math.cos(a)*r,cy+Math.sin(a)*r,2+v*3,0,Math.PI*2);x.fillStyle=hsl(hue,90,58);x.fill();x.shadowBlur=0;}},

  waterfall3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    if(!ST[id])ST[id]={rows:[],t:0};const st=ST[id];
    const snap=Array.from({length:64},(_,i)=>fqF[Math.floor(i/64*80)]/255);
    st.rows.unshift(snap);if(st.rows.length>30)st.rows.pop();
    x.fillStyle='#000';x.fillRect(0,0,W,H);
    const rows=st.rows.length;
    for(let r=rows-1;r>=0;r--){
      const row=st.rows[r],depth=r/rows,vanishX=W/2;
      const y0=H*.9-depth*H*.65,xScale=(1-depth*.7);
      for(let c=0;c<row.length;c++){
        const v=row[c],barW=W*xScale/row.length;
        const bx=vanishX+(c/row.length-.5)*W*xScale,by=y0-v*H*xScale*.4;
        const hue=240-v*200;
        x.fillStyle=`hsla(${hue},90%,${10+v*55}%,${.6+depth*.4})`;
        x.fillRect(bx,by,barW*.9,v*H*xScale*.4);
      }
    }
  },

  // ── 3D Visualizers ───────────────────────────────────────────
  sphere3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.015);
    const cx=W/2,cy=H/2,R=Math.min(W,H)*.34;
    const bass=avg(fqF,0,10)/255;
    const latLines=12,lonLines=16;
    for(let lat=0;lat<latLines;lat++){
      const phi=lat/latLines*Math.PI;
      const y3=Math.cos(phi)*R*(1+bass*.3);
      const rLat=Math.sin(phi)*R*(1+bass*.3);
      const fi=Math.floor(lat/latLines*80),v=fqF[fi]/255;
      x.beginPath();x.strokeStyle=hsla((lat/latLines*200+t*30)%360,80,20+v*50,.6);x.lineWidth=.9;
      for(let i=0;i<=60;i++){
        const a=i/60*Math.PI*2+t;
        let v3={x:Math.cos(a)*rLat,y:y3,z:Math.sin(a)*rLat};
        v3=rx(v3,.4);v3=ry(v3,t*.5);
        const p=proj(v3.x,v3.y,v3.z,W,H,280,3.5);
        if(!p)continue;
        i===0?x.moveTo(p.x,p.y):x.lineTo(p.x,p.y);
      }
      x.closePath();x.stroke();
    }
    for(let lon=0;lon<lonLines;lon++){
      const theta=lon/lonLines*Math.PI*2;
      const fi=Math.floor(lon/lonLines*80),v=fqF[fi]/255;
      x.beginPath();x.strokeStyle=hsla((lon/lonLines*200+160+t*25)%360,80,20+v*50,.5);x.lineWidth=.9;
      for(let i=0;i<=30;i++){
        const phi=i/30*Math.PI;
        let v3={x:Math.sin(phi)*Math.cos(theta+t)*R*(1+v*.25),y:Math.cos(phi)*R*(1+bass*.25),z:Math.sin(phi)*Math.sin(theta+t)*R*(1+v*.25)};
        v3=rx(v3,.4);
        const p=proj(v3.x,v3.y,v3.z,W,H,280,3.5);
        if(!p)continue;
        i===0?x.moveTo(p.x,p.y):x.lineTo(p.x,p.y);
      }
      x.stroke();
    }
  },

  cube3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.018);
    const bass=avg(fqF,0,10)/255;
    const S2=Math.min(W,H)*.28*(1+bass*.3);
    const verts=[
      {x:-S2,y:-S2,z:-S2},{x:S2,y:-S2,z:-S2},{x:S2,y:S2,z:-S2},{x:-S2,y:S2,z:-S2},
      {x:-S2,y:-S2,z:S2},{x:S2,y:-S2,z:S2},{x:S2,y:S2,z:S2},{x:-S2,y:S2,z:S2}
    ].map(v=>{let r=ry(v,t);r=rx(r,t*.6+.3);return proj(r.x,r.y,r.z,W,H,320,4);});
    const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    const faceColors=[[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[0,3,7,4],[1,2,6,5]];
    faceColors.forEach((face,fi)=>{
      const fv=fqF[fi*15]/255;
      const pts=face.map(i=>verts[i]).filter(Boolean);
      if(pts.length<4)return;
      x.beginPath();x.moveTo(pts[0].x,pts[0].y);
      pts.slice(1).forEach(p=>x.lineTo(p.x,p.y));x.closePath();
      x.fillStyle=hsla(fi*60+t*30%360,70,8+fv*22,.4);x.fill();
    });
    edges.forEach(([a,b],ei)=>{
      const pa=verts[a],pb=verts[b];if(!pa||!pb)return;
      const v=fqF[ei*8]/255;
      x.beginPath();x.moveTo(pa.x,pa.y);x.lineTo(pb.x,pb.y);
      x.strokeStyle=hsl((ei*25+t*40)%360,80,25+v*55);x.lineWidth=1+v*2;x.stroke();
    });
  },

  torus3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.016);
    const bass=avg(fqF,0,10)/255;
    const R=Math.min(W,H)*.22,r0=Math.min(W,H)*.1;
    const uSteps=40,vSteps=20;
    const pts=[];
    for(let ui=0;ui<uSteps;ui++)for(let vi=0;vi<vSteps;vi++){
      const u=ui/uSteps*Math.PI*2,v=vi/vSteps*Math.PI*2;
      const fi=Math.floor(ui/uSteps*80),fv=fqF[fi]/255;
      const radius=R+r0*(1+fv*.5);
      let v3={x:(radius+r0*Math.cos(v+t))*Math.cos(u+t),y:r0*Math.sin(v+t)*(1+bass*.4),z:(radius+r0*Math.cos(v+t))*Math.sin(u+t)};
      v3=rx(v3,.5);
      const p=proj(v3.x,v3.y,v3.z,W,H,300,4);
      if(p)pts.push({p,z:v3.z+4,fv,u:ui});
    }
    pts.sort((a,b)=>a.z-b.z);
    pts.forEach(({p,fv,u})=>{
      const size=Math.max(.5,p.s*.04);
      x.beginPath();x.arc(p.x,p.y,size*(1+fv*2),0,Math.PI*2);
      x.fillStyle=hsl((u/uSteps*360+t*40)%360,85,25+fv*50);x.fill();
    });
  },

  terrain3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='#000';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.04);
    const cols=30,rows=20,size=.08;
    for(let row=rows-1;row>=0;row--){
      for(let col=0;col<cols;col++){
        const u=col/cols,v=row/rows;
        const fi=Math.floor(u*80),fv=fqF[fi]/255;
        const noise=Math.sin(u*8+t)*Math.cos(v*6+t*.7)*.3+Math.sin(u*5-t*1.2)*Math.sin(v*4+t*.5)*.2;
        const height=(fv*.6+noise*.4)*1.2;
        const x3=(u-.5)*3,z3=(v-.5)*3,y3=-height*1.5;
        let v3={x:x3,y:y3,z:z3};v3=rx(v3,.6);v3=ry(v3,t*.2);
        const p=proj(v3.x,v3.y,v3.z,W,H,260,4);
        if(!p)continue;
        const hue=240-height*200,bright=10+height*55;
        x.beginPath();x.arc(p.x,p.y,Math.max(.5,p.s*size*(1+height)),0,Math.PI*2);
        x.fillStyle=hsl(hue,80,bright);x.fill();
      }
    }
  },

  cylinder3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.02);
    const R=Math.min(W,H)*.25,bands=60,layers=15;
    for(let l=layers-1;l>=0;l--){
      for(let b=0;b<bands;b++){
        const a=b/bands*Math.PI*2+t,fi=Math.floor(b/bands*60),fv=fqF[fi]/255;
        const yy=(l/layers-.5)*2,rr=R*(1+fv*.4);
        let v3={x:Math.cos(a)*rr,y:yy*Math.min(W,H)*.25,z:Math.sin(a)*rr};
        v3=rx(v3,.4);v3=ry(v3,t*.3);
        const p=proj(v3.x,v3.y,v3.z,W,H,300,4);
        if(!p)continue;
        x.beginPath();x.arc(p.x,p.y,Math.max(.5,p.s*.06*(1+fv)),0,Math.PI*2);
        x.fillStyle=hsl((b/bands*360+t*30)%360,85,18+fv*52);x.fill();
      }
    }
  },

  cone3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.02);
    const layers=20,segsPerLayer=40;
    const pts=[];
    for(let l=0;l<layers;l++){
      const tl=l/layers,fi=Math.floor(tl*60),fv=fqF[fi]/255;
      const R=tl*Math.min(W,H)*.35*(1+fv*.3),yy=(tl-.5)*2;
      for(let s=0;s<segsPerLayer;s++){
        const a=s/segsPerLayer*Math.PI*2+t+l*.1;
        let v3={x:Math.cos(a)*R,y:yy*Math.min(W,H)*.3,z:Math.sin(a)*R};
        v3=rx(v3,.4);v3=ry(v3,t*.25);
        const p=proj(v3.x,v3.y,v3.z,W,H,300,4);
        if(p)pts.push({p,z:v3.z,fv,l,s});
      }
    }
    pts.sort((a,b)=>a.z-b.z);
    pts.forEach(({p,fv,l,s})=>{
      x.beginPath();x.arc(p.x,p.y,Math.max(.5,p.s*.055*(1+fv)),0,Math.PI*2);
      x.fillStyle=hsl((l/layers*240+s/segsPerLayer*60+t*25)%360,85,18+fv*52);x.fill();
    });
  },

  globe3D(id){
    if(!ST[id])ST[id]={pts:Array.from({length:600},()=>{const phi=Math.acos(2*Math.random()-1),theta=Math.random()*Math.PI*2;return{phi,theta,hue:Math.random()*360};})};
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t2',0);sS(id,'t2',t+.014);
    const bass=avg(fqF,0,10)/255,R=Math.min(W,H)*.34*(1+bass*.25);
    const ps=ST[id].pts;
    const sorted=ps.map((p,i)=>{
      const fi=Math.floor(i/ps.length*80),fv=fqF[fi]/255;
      const r=R*(1+fv*.15);
      let v3={x:Math.sin(p.phi)*Math.cos(p.theta+t)*r,y:Math.cos(p.phi)*r,z:Math.sin(p.phi)*Math.sin(p.theta+t)*r};
      v3=rx(v3,.35);
      const pp=proj(v3.x,v3.y,v3.z,W,H,300,4);
      return pp?{pp,z:v3.z+4,fv,hue:p.hue}:null;
    }).filter(Boolean).sort((a,b)=>a.z-b.z);
    sorted.forEach(({pp,fv,hue})=>{
      const sz=Math.max(.3,pp.s*.025*(1+fv*2));
      x.beginPath();x.arc(pp.x,pp.y,sz,0,Math.PI*2);
      x.fillStyle=hsl(hue+fv*30,85,25+fv*55);x.fill();
    });
  },

  pyramid3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.016);
    const n=32;
    const apex={x:0,y:-1.1,z:0};
    const base=Array.from({length:n},(_,i)=>{
      const a=i/n*Math.PI*2+t,fi=Math.floor(i/n*80),fv=fqF[fi]/255;
      const r=1.1*(1+fv*.5);
      return{x:Math.cos(a)*r,y:0.9,z:Math.sin(a)*r,fv,i};
    });
    const fov=Math.min(W,H)*1.4;
    const apexR=rx(ry(apex,t*.3),.35);
    const apexP=proj(apexR.x,apexR.y,apexR.z,W,H,fov,4);
    base.forEach((b,i)=>{
      const next=base[(i+1)%n];
      let bP=rx(ry(b,t*.3),.35),bPp=proj(bP.x,bP.y,bP.z,W,H,fov,4);
      let nP=rx(ry(next,t*.3),.35),nPp=proj(nP.x,nP.y,nP.z,W,H,fov,4);
      if(!apexP||!bPp||!nPp)return;
      x.beginPath();x.moveTo(apexP.x,apexP.y);x.lineTo(bPp.x,bPp.y);x.lineTo(nPp.x,nPp.y);x.closePath();
      x.fillStyle=hsla((i/n*360+t*25)%360,80,12+b.fv*30,.5);x.fill();
      x.strokeStyle=hsl((i/n*360+t*25)%360,85,25+b.fv*50);x.lineWidth=.8;x.stroke();
    });
  },

  waveGrid3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='#000';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.03);
    const cols=25,rows=20,pts=[];
    for(let r=0;r<rows;r++){for(let c=0;c<cols;c++){
      const u=c/cols,v=r/rows,fi=Math.floor(u*60),fv=fqF[fi]/255;
      const wave=Math.sin(u*8+t)*Math.cos(v*6+t*.7)*.5+Math.sin(u*5-t)*Math.sin(v*4+t*.5)*.3;
      const height=(fv*.5+wave*.5)*Math.min(W,H)*.3;
      let v3={x:(u-.5)*2.5,y:-height/Math.min(W,H)*2,z:(v-.5)*2.5};
      v3=rx(v3,.55);v3=ry(v3,t*.15);
      const p=proj(v3.x,v3.y,v3.z,W,H,260,4);
      if(p)pts.push({p,z:v3.z,c,r,fv,height});
    }}
    pts.sort((a,b)=>a.z-b.z);
    for(let r=0;r<rows;r++){
      const row=pts.filter(p=>p.r===r).sort((a,b)=>a.c-b.c);
      if(row.length<2)continue;
      x.beginPath();x.moveTo(row[0].p.x,row[0].p.y);
      row.forEach(p=>x.lineTo(p.p.x,p.p.y));
      x.strokeStyle=hsla(200+r/rows*120,70,18+r/rows*40,.6);x.lineWidth=.8;x.stroke();
    }
    for(let c=0;c<cols;c++){
      const col=pts.filter(p=>p.c===c).sort((a,b)=>a.r-b.r);
      if(col.length<2)continue;
      x.beginPath();x.moveTo(col[0].p.x,col[0].p.y);
      col.forEach(p=>x.lineTo(p.p.x,p.p.y));
      x.strokeStyle=hsla(120+c/cols*120,70,18+c/cols*40,.5);x.lineWidth=.8;x.stroke();
    }
    pts.forEach(({p,fv})=>{x.beginPath();x.arc(p.x,p.y,1+fv*3,0,Math.PI*2);x.fillStyle=hsl(240-fv*200,90,30+fv*50);x.fill();});
  },

  tiles3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.02);
    const n=8,m=6,tiles=[];
    for(let ti=0;ti<n;ti++)for(let tj=0;tj<m;tj++){
      const u=(ti/n-.5)*3,v=(tj/m-.5)*2.5;
      const fi=Math.floor((ti/n+tj/m)*.5*80),fv=fqF[fi]/255;
      const zz=((ti+tj+t*2)%5-.5)*2;
      let v3={x:u,y:v-fv*.5,z:zz};v3=rx(v3,.3);v3=ry(v3,t*.2);
      const p=proj(v3.x,v3.y,v3.z,W,H,280,4);
      if(p)tiles.push({p,z:v3.z,fv,ti,tj});
    }
    tiles.sort((a,b)=>a.z-b.z);
    tiles.forEach(({p,fv,ti,tj})=>{
      const s=Math.max(1,p.s*.12*(1+fv*.5));
      x.fillStyle=hsla((ti*40+tj*30+t*25)%360,80,10+fv*40,.7);
      x.fillRect(p.x-s/2,p.y-s/2*(.5),s,s*.5);
      x.strokeStyle=hsl((ti*40+tj*30+t*25+90)%360,90,35+fv*45);
      x.lineWidth=.7;x.strokeRect(p.x-s/2,p.y-s*.25,s,s*.5);
    });
  },

  tube3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.025);
    const segments=40,rings=20;
    const pts=[];
    for(let ring=0;ring<rings;ring++){
      const tl=ring/(rings-1),fi=Math.floor(tl*60),fv=fqF[fi]/255;
      const z3=(tl-.5)*3,R=.6+fv*.5;
      for(let seg=0;seg<segments;seg++){
        const a=seg/segments*Math.PI*2+t+ring*.1;
        const wave=Math.sin(z3*3+t*2)*fv*.2;
        let v3={x:Math.cos(a)*(R+wave),y:Math.sin(a)*(R+wave),z:z3};
        v3=ry(v3,t*.3);v3=rx(v3,.45);
        const p=proj(v3.x*Math.min(W,H)*.18,v3.y*Math.min(W,H)*.18,v3.z,W,H,280,4);
        if(p)pts.push({p,z:v3.z,fv,ring,seg});
      }
    }
    pts.sort((a,b)=>a.z-b.z);
    pts.forEach(({p,fv,ring,seg})=>{
      x.beginPath();x.arc(p.x,p.y,Math.max(.4,p.s*.04*(1+fv)),0,Math.PI*2);
      x.fillStyle=hsl((seg/segments*360+ring*12+t*30)%360,85,18+fv*55);x.fill();
    });
  },

  morphSphere3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.018);
    const mid=avg(fqF,30,80)/255;
    const lat=18,lon=28,R=Math.min(W,H)*.3;
    for(let la=0;la<lat;la++){
      const phi=la/lat*Math.PI;
      const y3=Math.cos(phi);
      const rLat=Math.sin(phi);
      x.beginPath();x.lineWidth=.9;
      x.strokeStyle=hsla((la/lat*200+t*20)%360,80,18+mid*50,.5);
      for(let i=0;i<=60;i++){
        const a=i/60*Math.PI*2+t;
        const fi=Math.floor(Math.abs(Math.cos(phi))*40+Math.abs(Math.sin(a))*40),fv=fqF[fi]/255;
        const bass=avg(fqF,0,10)/255;
        const rMorph=R*(1+fv*.4+bass*.2+Math.sin(la*2.5+t*3)*.12);
        let v3={x:Math.cos(a)*rLat*rMorph,y:y3*rMorph,z:Math.sin(a)*rLat*rMorph};
        v3=rx(v3,.4);v3=ry(v3,t*.4);
        const p=proj(v3.x,v3.y,v3.z,W,H,280,3.8);
        if(!p)continue;
        i===0?x.moveTo(p.x,p.y):x.lineTo(p.x,p.y);
      }
      x.stroke();
    }
  },

  galaxy3D(id){
    if(!ST[id])ST[id]={stars:Array.from({length:500},(_,i)=>{const arm=i%3,angle=arm/3*Math.PI*2+Math.random()*.8,r=.2+Math.random()*.8,h=r*Math.random()*.3-.15;return{angle,r,h,hue:arm*120+Math.random()*40,size:Math.random()*1.5+.5};})};
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t2',0);sS(id,'t2',t+.008);
    const bass=avg(fqF,0,10)/255;
    const scale=1.6;
    const fov=Math.min(W,H)*1.4;
    const pts=ST[id].stars.map((s,i)=>{
      const fi=Math.floor(i/500*80),fv=fqF[fi]/255;
      const a=s.angle+t*(1.5-s.r)+fv*.2,r=s.r*scale*(1+bass*.2);
      let v3={x:Math.cos(a)*r,y:s.h*scale,z:Math.sin(a)*r};
      v3=rx(v3,.55);
      const p=proj(v3.x,v3.y,v3.z,W,H,fov,4.5);
      return p?{p,z:v3.z,fv,hue:s.hue,size:s.size}:null;
    }).filter(Boolean).sort((a,b)=>a.z-b.z);
    pts.forEach(({p,fv,hue,size})=>{
      x.beginPath();x.arc(p.x,p.y,size*(1+fv*2)*.5,0,Math.PI*2);
      x.fillStyle=hsl(hue+fv*20,90,45+fv*40);x.fill();
    });
  },

  tower3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.016);
    const cols=12,depth=8;
    for(let d=depth-1;d>=0;d--){for(let c=0;c<cols;c++){
      const fi=Math.floor(c/cols*80),fv=fqF[fi]/255;
      const bx=(c/cols-.5)*2.5,bz=(d/depth-.5)*2.5;
      const height=fv*1.5;
      const corners=[
        {x:bx,y:0,z:bz},{x:bx+2.2/cols,y:0,z:bz},
        {x:bx+2.2/cols,y:0,z:bz+2/depth},{x:bx,y:0,z:bz+2/depth},
        {x:bx,y:-height,z:bz},{x:bx+2.2/cols,y:-height,z:bz},
        {x:bx+2.2/cols,y:-height,z:bz+2/depth},{x:bx,y:-height,z:bz+2/depth},
      ].map(v=>{let vr=ry(v,t*.2);vr=rx(vr,.45);return proj(vr.x*Math.min(W,H)*.4,vr.y*Math.min(W,H)*.4,vr.z,W,H,280,5);});
      const hue=(c/cols*240+d*15+t*20)%360;
      [[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[0,3,7,4]].forEach((face,fi2)=>{
        const fps=face.map(i=>corners[i]).filter(Boolean);
        if(fps.length<3)return;
        x.beginPath();x.moveTo(fps[0].x,fps[0].y);fps.slice(1).forEach(p=>x.lineTo(p.x,p.y));x.closePath();
        x.fillStyle=hsla(hue,75,fi2===0?12+fv*35:8+fv*25,.75);x.fill();
        x.strokeStyle=hsl(hue,85,25+fv*40);x.lineWidth=.6;x.stroke();
      });
    }}
  },

  vortex3D(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.03);
    const rings=25,segs=36,pts=[];
    for(let r=0;r<rings;r++){
      const tl=r/rings,fi=Math.floor(tl*60),fv=fqF[fi]/255;
      const R=tl*Math.min(W,H)*.38*(1+fv*.3),yy=(tl-.5)*2.5;
      for(let s=0;s<segs;s++){
        const a=s/segs*Math.PI*2+t*(2-tl*1.5)+fv*.5;
        let v3={x:Math.cos(a)*R,y:yy*Math.min(W,H)*.18,z:Math.sin(a)*R};
        v3=rx(v3,.5);
        const p=proj(v3.x,v3.y,v3.z,W,H,300,4);
        if(p)pts.push({p,z:v3.z,fv,r,s});
      }
    }
    pts.sort((a,b)=>a.z-b.z);
    pts.forEach(({p,fv,r,s})=>{
      x.beginPath();x.arc(p.x,p.y,Math.max(.3,p.s*.04*(1+fv*1.5)),0,Math.PI*2);
      x.fillStyle=hsl((r*12+s*10+t*40)%360,88,18+fv*55);x.fill();
    });
  },

  // ── Creative ─────────────────────────────────────────────────
  particles(id){if(!ST[id])ST[id]={ps:[]};const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const bass=avg(fqF,0,8)/255;const spawn=beatFlash>.4?Math.max(2,Math.floor(bass*14)):(bass>.04?Math.max(1,Math.floor(bass*6)):0);for(let i=0;i<spawn;i++)ST[id].ps.push({x:W/2+(Math.random()-.5)*80,y:H/2+(Math.random()-.5)*80,vx:(Math.random()-.5)*7,vy:(Math.random()-.5)*7,life:1,hue:Math.random()*360,r:2+Math.random()*5});ST[id].ps=ST[id].ps.filter(p=>p.life>0);ST[id].ps.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.08;p.vx*=.97;p.life-=.022;x.beginPath();x.arc(p.x,p.y,p.r*p.life,0,Math.PI*2);x.fillStyle=`hsla(${p.hue},90%,65%,${p.life})`;x.fill();});},

  ripple(id){if(!ST[id])ST[id]={rs:[]};const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);if(beatFlash>.62)ST[id].rs.push({x:W*(.2+Math.random()*.6),y:H*(.2+Math.random()*.6),r:0,life:1,hue:180+Math.random()*60,str:avg(fqF,0,20)/255});ST[id].rs=ST[id].rs.filter(r=>r.life>0);ST[id].rs.forEach(r=>{r.r+=3+r.str*4;r.life-=.02;x.beginPath();x.arc(r.x,r.y,r.r,0,Math.PI*2);x.strokeStyle=`hsla(${r.hue},75%,55%,${r.life*.7})`;x.lineWidth=1.8*r.life;x.stroke();});x.strokeStyle='rgba(0,160,220,.22)';x.lineWidth=1;x.beginPath();for(let i=0;i<tmF.length;i+=4){const px=i/tmF.length*W,py=(tmF[i]/128-1)*H*.14+H/2;i===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();},

  stars(id){if(!ST[id])ST[id]={s:Array.from({length:200},()=>({x:Math.random()*320-160,y:Math.random()*200-100,z:Math.random()*300,b:Math.random()*Math.PI*2}))};const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,W,H);const bass=avg(fqF,0,10)/255,spd=1.5+bass*7;ST[id].s.forEach(s=>{s.z-=spd;s.b+=.04;if(s.z<=0){s.z=300;s.x=Math.random()*320-160;s.y=Math.random()*200-100;}const sz=(1-s.z/300)*4;const px2=s.x/s.z*W*.5+W/2,py2=s.y/s.z*H*.5+H/2;x.beginPath();x.arc(px2,py2,Math.max(0,sz),0,Math.PI*2);x.fillStyle=hsl(200+bass*60,80,48+Math.sin(s.b)*28+bass*30);x.fill();});},

  dna(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const off=gS(id,'o',0);sS(id,'o',off+.04);const bass=avg(fqF,0,10)/255;for(let i=0;i<55;i++){const t=i/55,px=t*W,a=t*Math.PI*4+off,sp=H*.28*(.5+avg(fqF,Math.floor(t*80),Math.floor(t*80)+8)/512);const y1=H/2+Math.sin(a)*sp,y2=H/2-Math.sin(a)*sp;const h1=(t*200+off*30)%360,h2=(h1+180)%360;if(i%2===0){x.strokeStyle='rgba(180,180,255,.25)';x.lineWidth=1;x.beginPath();x.moveTo(px,y1);x.lineTo(px,y2);x.stroke();}x.beginPath();x.arc(px,y1,3+bass*4,0,Math.PI*2);x.fillStyle=hsl(h1,90,52);x.fill();x.beginPath();x.arc(px,y2,3+bass*4,0,Math.PI*2);x.fillStyle=hsl(h2,90,52);x.fill();}},

  neonGrid(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const off=gS(id,'o',0);sS(id,'o',off+.5);const cols=16,rows=8,cw=W/cols,ch=H/rows;for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const fi=Math.floor((c/cols+r/rows*.5)*80),v=fqF[fi]/255;if(v>.08){const hue=(c*15+r*22+off)%360;x.strokeStyle=hsl(hue,100,23+v*52);x.lineWidth=.8;x.shadowBlur=v*13;x.shadowColor=hsl(hue,100,63);x.strokeRect(c*cw+1,r*ch+1,cw-2,ch-2);x.fillStyle=hsla(hue,100,48,v*.32);x.fillRect(c*cw+1,r*ch+1,cw-2,ch-2);}}x.shadowBlur=0;},

  city(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const n=36,bw=W/n;for(let i=0;i<n;i++){const v=fqF[Math.floor(i/n*90)]/255,bh=v*H*.8+4;x.fillStyle=hsl(210+i*2,32,7+v*18);x.fillRect(i*bw+1,H-bh,bw-2,bh);const fl=Math.floor(bh/9);for(let f=0;f<fl;f++){if(Math.sin(i*13.7+f*7.3)>0){x.fillStyle=`rgba(255,230,100,${.22+v*.42})`;x.fillRect(i*bw+3,H-bh+f*9+2,bw-6,4);}}}x.fillStyle='#090912';x.fillRect(0,H-2,W,2);},

  aurora(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,2,10,.4)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.015);for(let c=0;c<5;c++){const v=avg(fqF,c*16,c*16+16)/255,by=H*(.15+c*.09),hue=(c*42+t*14+v*55)%360;const gr=x.createLinearGradient(0,by,0,by+H*.38);gr.addColorStop(0,hsla(hue,100,60,0));gr.addColorStop(.3,hsla(hue,90,40,v*.55));gr.addColorStop(.8,hsla(hue+20,80,28,v*.25));gr.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=gr;x.beginPath();x.moveTo(0,H);for(let px=0;px<=W;px+=6){const noise=Math.sin(px/W*8+t+c)*28+Math.sin(px/W*5-t*.7+c)*18,py=by+noise+v*38;px===0?x.moveTo(px,py):x.lineTo(px,py);}x.lineTo(W,H);x.lineTo(0,H);x.closePath();x.fill();}},

  tunnel(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.03);const cx=W/2,cy=H/2;for(let ri=18;ri>=0;ri--){const tl=ri/18,v=fqF[Math.floor((1-tl)*80)]/255,r=tl*Math.min(W,H)*.48,hue=(ri*16+t*30)%360;const sides=6;x.strokeStyle=hsl(hue,80,10+v*55);x.lineWidth=1.2;x.beginPath();for(let s=0;s<=sides;s++){const a=s/sides*Math.PI*2+t*.25,rv=r*(1+Math.sin(a*sides+t)*v*.1),px=cx+Math.cos(a)*rv,py=cy+Math.sin(a)*rv;s===0?x.moveTo(px,py):x.lineTo(px,py);}x.closePath();x.stroke();}},

  fractal(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.014);const bass=avg(fqF,0,10)/255;function br(px,py,ang,len,depth,hue){if(depth===0||len<2)return;const v=fqF[Math.floor(depth/7*80)]/255;const nx=px+Math.cos(ang)*len,ny=py+Math.sin(ang)*len;x.strokeStyle=hsl(hue,80,16+v*55);x.lineWidth=depth*.42;x.beginPath();x.moveTo(px,py);x.lineTo(nx,ny);x.stroke();const sp=.36+v*.42;br(nx,ny,ang-sp,len*.64,depth-1,(hue+18)%360);br(nx,ny,ang+sp,len*.64,depth-1,(hue+36)%360);}br(W/2,H,-Math.PI/2,H*.22*(.8+bass*.4),7,(t*16)%360);},

  interference(id){const g=gc(id);if(!g)return;const{x,W,H}=g;const t=gS(id,'t',0);sS(id,'t',t+.032);const mid=avg(fqF,30,80)/255,hi=avg(fqF,150,300)/255;const buf=sbuf(id+'_img',W,H);const bx=buf.getContext('2d');if(!buf._img||buf._img.width!==W||buf._img.height!==H)buf._img=bx.createImageData(W,H);const img=buf._img;const d=img.data;for(let y=0;y<H;y+=2)for(let px=0;px<W;px+=2){const d1=Math.hypot(px-W*.3,y-H/2),d2=Math.hypot(px-W*.7,y-H/2);const w1=Math.sin(d1*(.07+mid*.1)-t)*.5+.5,w2=Math.sin(d2*(.08+hi*.09)+t*.7)*.5+.5;const cv=(w1+w2)/2;const r=Math.round(cv*mid*255),gg=Math.round(cv*(1-mid)*100+hi*cv*155),b=Math.round((1-cv)*200+50);const idx=(y*W+px)*4;d[idx]=r;d[idx+1]=gg;d[idx+2]=b;d[idx+3]=220;if(px+1<W){d[idx+4]=r;d[idx+5]=gg;d[idx+6]=b;d[idx+7]=220;}if(y+1<H){const j=((y+1)*W+px)*4;d[j]=r;d[j+1]=gg;d[j+2]=b;d[j+3]=220;}}bx.putImageData(img,0,0);x.drawImage(buf,0,0,W,H);},

  fluid(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.18)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.02);for(let l=0;l<9;l++){const v=avg(fqF,l*10,l*10+10)/255;x.strokeStyle=hsla(185+l*12,70,26+v*40,.62);x.lineWidth=1.8;x.beginPath();for(let px=0;px<=W;px+=4){const tt=px/W,py=H*(.12+l*.086)+Math.sin(tt*7+t+l)*v*28+Math.sin(tt*4-t*.6+l*.6)*v*18;px===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();}},

  plasma(id){const g=gc(id);if(!g)return;const{x,W,H}=g;const t=gS(id,'t',0);sS(id,'t',t+.028);const mid=avg(fqF,30,80)/255,bass=avg(fqF,0,8)/255;const buf=sbuf(id+'_img',W,H);const bx=buf.getContext('2d');if(!buf._img||buf._img.width!==W||buf._img.height!==H)buf._img=bx.createImageData(W,H);const img=buf._img;const d=img.data;for(let y=0;y<H;y+=2)for(let px=0;px<W;px+=2){const nx=px/W,ny=y/H,fv=fqF[Math.floor(nx*fqF.length*.4)]/255;const v=Math.sin(nx*8+t)*.3+Math.sin(ny*6-t*.7)*.3+Math.sin((nx+ny)*5+t*1.2)*.2*fv+Math.cos(Math.sqrt((nx-.5)**2+(ny-.5)**2)*12-t)*.2*bass;const n=(v+1)/2;const r=Math.round(n*200*mid+55),gg=Math.round(Math.sin(n*Math.PI)*180*bass+20),b=Math.round((1-n)*220+35);const idx=(y*W+px)*4;d[idx]=r;d[idx+1]=gg;d[idx+2]=b;d[idx+3]=210;if(px+1<W){d[idx+4]=r;d[idx+5]=gg;d[idx+6]=b;d[idx+7]=210;}if(y+1<H){const j=((y+1)*W+px)*4;d[j]=r;d[j+1]=gg;d[j+2]=b;d[j+3]=210;}}bx.putImageData(img,0,0);x.drawImage(buf,0,0,W,H);},

  blocks(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const cols=32,rows=16,cw=W/cols,ch=H/rows;for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const fi=Math.floor((c/cols*.8+r/rows*.2)*100),v=fqF[fi]/255;if(v>.1){const hue=c/cols*300+r*10;x.fillStyle=hsl(hue,80,18+v*44);x.fillRect(c*cw+1,r*ch+1,cw-2,ch-2);}}},

  orbits(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.024);const cx=W/2,cy=H/2,bass=avg(fqF,0,10)/255;x.beginPath();x.arc(cx,cy,8+bass*14,0,Math.PI*2);x.fillStyle='rgba(255,210,50,.9)';x.fill();[{oR:.17,sp:1.2,r:4,fi:20,hue:190},{oR:.27,sp:.75,r:6,fi:50,hue:100},{oR:.37,sp:.45,r:8,fi:80,hue:30},{oR:.46,sp:.28,r:5,fi:110,hue:310}].forEach(p=>{const rr=Math.min(W,H)*p.oR,v=fqF[p.fi]/255;x.strokeStyle='rgba(255,255,255,.05)';x.lineWidth=.6;x.beginPath();x.arc(cx,cy,rr,0,Math.PI*2);x.stroke();const a=t*p.sp,px=cx+Math.cos(a)*rr,py=cy+Math.sin(a)*rr;x.beginPath();x.arc(px,py,p.r+v*7,0,Math.PI*2);x.fillStyle=hsl(p.hue+v*30,80,32+v*38);x.fill();});},

  strings(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.048);for(let si=0;si<8;si++){const y0=H*(si+.5)/8,v=avg(fqF,si*10,si*10+10)/255,hue=(si*38+t*17)%360;x.strokeStyle=hsl(hue,85,21+v*54);x.lineWidth=1.4;x.shadowBlur=v*9;x.shadowColor=hsl(hue,90,56);x.beginPath();for(let px=0;px<=W;px+=2){let py=y0;for(let h=1;h<=si+2;h++){const fv=fqF[si*10+h*3]||0;py+=Math.sin(px/W*Math.PI*h*2+t*(h+1))*v*13*(fv/255+.3)/h;}px===0?x.moveTo(px,py):x.lineTo(px,py);}x.stroke();x.shadowBlur=0;}},

  triMorph(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.02);const cx=W/2,cy=H/2;for(let l=0;l<6;l++){const sides=3+l,v=avg(fqF,l*14,l*14+14)/255,r=Math.min(W,H)*(.1+l*.065+v*.11),hue=(l*55+t*18)%360;x.strokeStyle=hsl(hue,88,26+v*50);x.lineWidth=1.3;x.beginPath();for(let s=0;s<=sides;s++){const a=s/sides*Math.PI*2+t+l*.3,rv=r*(1+Math.sin(a*3+t)*v*.22);s===0?x.moveTo(cx+Math.cos(a)*rv,cy+Math.sin(a)*rv):x.lineTo(cx+Math.cos(a)*rv,cy+Math.sin(a)*rv);}x.stroke();}},

  solarSpiral(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.024);const cx=W/2,cy=H/2;for(let i=0;i<180;i++){const tl=i/180,a=tl*Math.PI*6+t,v=fqF[Math.floor(tl*80)]/255,r=tl*Math.min(W,H)*.44+v*12,hue=(tl*280+t*24)%360;x.fillStyle=hsl(hue,90,28+v*42);x.beginPath();x.arc(cx+Math.cos(a)*r,cy+Math.sin(a)*r,1.5+v*3,0,Math.PI*2);x.fill();}},

  molecule(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.018);if(!ST[id]||!ST[id].atoms)ST[id]={t:0,atoms:Array.from({length:12},(_,i)=>({angle:i/12*Math.PI*2,r:Math.min(W,H)*(.15+Math.floor(i/4)*.12),speed:(Math.random()-.5)*.04+.02}))};const atoms=ST[id].atoms;atoms.forEach(a=>a.angle+=a.speed);const cx=W/2,cy=H/2,bass=avg(fqF,0,10)/255;const positions=atoms.map((a,i)=>{const fi=Math.floor(i/atoms.length*80),fv=fqF[fi]/255;return{x:cx+Math.cos(a.angle)*a.r,y:cy+Math.sin(a.angle)*a.r,fv,hue:i/atoms.length*360};});positions.forEach((p,i)=>{positions.forEach((q,j)=>{if(j<=i)return;const dist=Math.hypot(p.x-q.x,p.y-q.y);if(dist<120+bass*40){x.strokeStyle=`rgba(150,200,255,${(1-dist/160)*Math.min(p.fv,q.fv)*.5})`;x.lineWidth=.8;x.beginPath();x.moveTo(p.x,p.y);x.lineTo(q.x,q.y);x.stroke();}});x.beginPath();x.arc(p.x,p.y,4+p.fv*10,0,Math.PI*2);x.fillStyle=hsl(p.hue,85,30+p.fv*45);x.fill();});},

  cymatics(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    if(!ST[id])ST[id]={particles:Array.from({length:2000},()=>({x:Math.random()*W,y:Math.random()*H,vx:0,vy:0}))};
    const ps=ST[id].particles;
    x.fillStyle='rgba(0,0,0,.4)';x.fillRect(0,0,W,H);
    const bass=avg(fqF,0,10)/255,mid=avg(fqF,30,80)/255;
    const freq1=2+Math.floor(bass*4),freq2=3+Math.floor(mid*4);
    ps.forEach(p=>{
      const nx=p.x/W*2-1,ny=p.y/H*2-1;
      const standing=Math.sin(freq1*Math.PI*nx)*Math.sin(freq2*Math.PI*ny);
      const grad_x=freq1*Math.PI*Math.cos(freq1*Math.PI*nx)*Math.sin(freq2*Math.PI*ny);
      const grad_y=freq2*Math.PI*Math.sin(freq1*Math.PI*nx)*Math.cos(freq2*Math.PI*ny);
      p.vx-=grad_x*(.002+bass*.004);p.vy-=grad_y*(.002+mid*.004);
      p.vx*=.96;p.vy*=.96;p.x+=p.vx*3;p.y+=p.vy*3;
      if(p.x<0)p.x=W;if(p.x>W)p.x=0;if(p.y<0)p.y=H;if(p.y>H)p.y=0;
      const density=Math.abs(standing);
      x.fillStyle=`rgba(${Math.round(200+density*55)},${Math.round(220+density*35)},255,${.4+density*.5})`;
      x.fillRect(p.x,p.y,1,1);
    });
  },

  flowField(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    if(!ST[id])ST[id]={particles:Array.from({length:200},()=>({x:Math.random()*W,y:Math.random()*H,life:Math.random(),hue:Math.random()*360})),t:0};
    const st=ST[id];st.t+=.012;
    x.fillStyle='rgba(0,0,0,.15)';x.fillRect(0,0,W,H);
    const bass=avg(fqF,0,10)/255,mid=avg(fqF,30,80)/255;
    st.particles.forEach(p=>{
      const nx=p.x/W,ny=p.y/H,fi=Math.floor(nx*60),fv=fqF[fi]/255;
      const angle=(Math.sin(nx*4+st.t)*Math.cos(ny*3+st.t*.7)+Math.sin(nx*6-st.t*1.2)*.5)*Math.PI*2*(1+bass);
      const speed=1+fv*3+mid*2;
      x.strokeStyle=`hsla(${p.hue+fv*40},80%,${35+fv*40}%,${.4+p.life*.5})`;x.lineWidth=1;
      x.beginPath();x.moveTo(p.x,p.y);
      p.x+=Math.cos(angle)*speed;p.y+=Math.sin(angle)*speed;
      x.lineTo(p.x,p.y);x.stroke();
      p.life-=.008;
      if(p.life<0||p.x<0||p.x>W||p.y<0||p.y>H){p.x=Math.random()*W;p.y=Math.random()*H;p.life=.8+Math.random()*.2;p.hue=Math.random()*360;}
    });
  },

  laser(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,0,W,H);
    if(!ST[id])ST[id]={beams:Array.from({length:6},(_,i)=>({x:W/2,y:H/2,vx:(Math.random()-.5)*4,vy:(Math.random()-.5)*4,hue:i*60,trail:[]}))};
    const beams=ST[id].beams;
    const bass=avg(fqF,0,10)/255;
    beams.forEach((b,bi)=>{
      const fi=Math.floor(bi/beams.length*60),fv=fqF[fi]/255;
      const speed=1+fv*3+bass*2;
      b.trail.push({x:b.x,y:b.y});if(b.trail.length>25)b.trail.shift();
      b.x+=b.vx*speed;b.y+=b.vy*speed;
      if(b.x<0||b.x>W){b.vx*=-1;b.hue=(b.hue+30)%360;}
      if(b.y<0||b.y>H){b.vy*=-1;b.hue=(b.hue+30)%360;}
      b.trail.forEach((pt,i)=>{
        x.beginPath();x.arc(pt.x,pt.y,1+fv*2,0,Math.PI*2);
        x.fillStyle=`hsla(${b.hue},100%,60%,${i/b.trail.length*.8})`;x.fill();
      });
      x.beginPath();x.arc(b.x,b.y,3+fv*4,0,Math.PI*2);
      x.fillStyle=hsl(b.hue,100,65);x.shadowBlur=8+fv*10;x.shadowColor=hsl(b.hue,100,65);x.fill();x.shadowBlur=0;
    });
  },

  snowflake(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);
    if(!ST[id])ST[id]={flakes:Array.from({length:5},(_,i)=>({x:W*(.15+i*.18),y:H/2,t:i*Math.PI/5}))};
    const bass=avg(fqF,0,10)/255;
    ST[id].flakes.forEach((fl,fi2)=>{
      fl.t+=.015+bass*.03;
      const fv=fqF[Math.floor(fi2/5*40)]/255;
      const arms=6,len=Math.min(W,H)*.08+fv*H*.12;
      x.strokeStyle=`rgba(${180+Math.round(fv*75)},${210+Math.round(fv*45)},255,${.5+fv*.5})`;
      for(let a=0;a<arms;a++){
        const angle=a/arms*Math.PI*2+fl.t;
        x.lineWidth=1+fv*1.5;
        x.beginPath();x.moveTo(fl.x,fl.y);x.lineTo(fl.x+Math.cos(angle)*len,fl.y+Math.sin(angle)*len);x.stroke();
        for(let b=1;b<=3;b++){
          const br=len*b/4,bLen=len*.25*(1-b*.2);
          [.5,-.5].forEach(side=>{
            const bangle=angle+side;x.lineWidth=.8;
            x.beginPath();x.moveTo(fl.x+Math.cos(angle)*br,fl.y+Math.sin(angle)*br);x.lineTo(fl.x+Math.cos(angle)*br+Math.cos(bangle)*bLen,fl.y+Math.sin(angle)*br+Math.sin(bangle)*bLen);x.stroke();
          });
        }
      }
    });
  },

  mandala(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    x.fillStyle='rgba(0,0,0,.2)';x.fillRect(0,0,W,H);
    const t=gS(id,'t',0);sS(id,'t',t+.015);
    const cx=W/2,cy=H/2,sym=8;
    for(let s=0;s<sym;s++){
      x.save();x.translate(cx,cy);x.rotate(s/sym*Math.PI*2+t);
      for(let l=0;l<5;l++){
        const v=avg(fqF,l*18,l*18+18)/255,r=Math.min(W,H)*(.06+l*.08+v*.06);
        const hue=(l*45+s*15+t*25)%360;
        x.strokeStyle=hsl(hue,85,22+v*52);x.lineWidth=1;
        x.beginPath();
        for(let i=0;i<=24;i++){const a=i/24*Math.PI*2,fv=fqF[l*12+i%12]/255,rv=r*(1+fv*.3+Math.sin(a*3+t)*v*.15);x.lineTo(Math.cos(a)*rv,Math.sin(a)*rv);}
        x.closePath();x.stroke();
      }
      x.restore();
    }
  },

  chladni(id){
    const g=gc(id);if(!g)return;const{x,W,H}=g;
    if(!ST[id])ST[id]={sand:Array.from({length:3000},()=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.5,vy:(Math.random()-.5)*.5})),t:0};
    const st=ST[id];st.t+=.02;
    x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,0,W,H);
    const bass=avg(fqF,0,10)/255,mid=avg(fqF,30,80)/255;
    const m=Math.round(2+bass*3),n=Math.round(2+mid*3);
    st.sand.forEach(p=>{
      const nx=p.x/W,ny=p.y/H;
      const standing=Math.sin(m*Math.PI*nx)*Math.sin(n*Math.PI*ny);
      const gx=m*Math.PI*Math.cos(m*Math.PI*nx)*Math.sin(n*Math.PI*ny);
      const gy=n*Math.PI*Math.sin(m*Math.PI*nx)*Math.cos(n*Math.PI*ny);
      p.vx-=gx*.003;p.vy-=gy*.003;p.vx*=.97;p.vy*=.97;
      p.x+=p.vx;p.y+=p.vy;
      if(p.x<1)p.x=1;if(p.x>W-1)p.x=W-1;
      if(p.y<1)p.y=1;if(p.y>H-1)p.y=H-1;
      const intensity=Math.abs(standing);
      x.fillStyle=`rgba(${230+Math.round(intensity*25)},${210+Math.round(intensity*20)},${150+Math.round(intensity*50)},${.5+intensity*.5})`;
      x.fillRect(p.x,p.y,1.2,1.2);
    });
  },

  maze(id){const g=gc(id);if(!g)return;const{x,W,H}=g;x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,0,W,H);const t=gS(id,'t',0);sS(id,'t',t+.025);const bass=avg(fqF,0,10)/255;const cols=20,rows=14,cw=W/cols,ch=H/rows;for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const fi=Math.floor((c/cols+r/rows*.4)*80),fv=fqF[fi]/255;const hue=(c*12+r*18+t*20)%360;if(fv>.15){x.strokeStyle=hsl(hue,80,18+fv*50);x.lineWidth=1+fv*2;const wall=Math.sin(c*2.7+r*3.1+t)>.2;if(wall){x.beginPath();x.moveTo(c*cw,r*ch);x.lineTo((c+1)*cw,(r+1)*ch);x.stroke();}else{x.beginPath();x.moveTo((c+1)*cw,r*ch);x.lineTo(c*cw,(r+1)*ch);x.stroke();}}}if(beatFlash>.5){x.beginPath();x.arc(W/2,H/2,20+bass*60,0,Math.PI*2);x.strokeStyle=`rgba(255,200,50,${beatFlash*.7})`;x.lineWidth=3;x.stroke();}},

  }; // end DR

  // ════════════════════════════════════════════════════════════
  //  MAIN LOOP
  // ════════════════════════════════════════════════════════════
  function mainLoop() {
    frameId = null;
    if (!isRunning || !currentVizFn || document.visibilityState === 'hidden') return;

    if (anlFull && connectedSource === (window._fNodesOutput || window._appAnalyser)) {
      // Own high-resolution analyser connected to filter chain
      anlFull.getByteFrequencyData(fqF);
      anlFull.getByteTimeDomainData(tmF);
      fqL.set(fqF); fqR.set(fqF);
    } else if (window._appAnalyser && window._appAnalyserData) {
      if (connectedSource !== (window._fNodesOutput || window._appAnalyser)) tryConnect();
      // Fallback: use the app's existing analyser (2048 bins → direct copy)
      window._appAnalyser.getByteFrequencyData(window._appAnalyserData);
      window._appAnalyser.getByteTimeDomainData(tmF);
      const srcLen = window._appAnalyserData.length;
      const copyLen = Math.min(srcLen, fqF.length);
      for (let i = 0; i < copyLen; i++) {
        fqF[i] = window._appAnalyserData[i];
      }
      fqL.set(fqF); fqR.set(fqF);
    } else {
      updateIdleData();
    }

    // If audio is paused or bypassed (e.g. Android direct mode), keep idle animation instead of flat zeros
    let hasSignal = false;
    for (let i = 0; i < 64; i++) { if (fqF[i] > 0) { hasSignal = true; break; } }
    if (hasSignal) { zeroFrames = 0; }
    else if (++zeroFrames > 20) { updateIdleData(); }

    detectBeat(avg(fqF, 0, 10) / 255);
    try { if (DR[currentVizFn]) DR[currentVizFn](CV_CANVAS); } catch(e) {}
    if (isRunning && currentVizFn && document.visibilityState !== 'hidden') {
      frameId = requestAnimationFrame(mainLoop);
    }
  }

  // ════════════════════════════════════════════════════════════
  //  AUDIO CONNECTION — taps into main app's filter output
  // ════════════════════════════════════════════════════════════
  function ensureBuffers(binCount) {
    if (fqF.length !== binCount) {
      fqF = new Uint8Array(binCount);
      tmF = new Uint8Array(binCount);
      fqL = new Uint8Array(binCount);
      fqR = new Uint8Array(binCount);
    }
  }

  function tryConnect() {
    const target = window._fNodesOutput || window._appAnalyser;
    if (anlFull && connectedSource === target) return;
    if (anlFull) {
      try { if (connectedSource) connectedSource.disconnect(anlFull); } catch(e) {}
      anlFull = null;
      connectedSource = null;
    }

    // Primary: filter chain output (set by _buildFilters in app.js)
    const fno = window._fNodesOutput;
    if (fno) {
      const ctx = fno.context;
      if (ctx && ctx.state !== 'closed') {
        try {
          anlFull = ctx.createAnalyser();
          anlFull.fftSize = 2048;
          anlFull.smoothingTimeConstant = 0.7;
          anlFull.minDecibels = -90;
          anlFull.maxDecibels = -10;
          ensureBuffers(anlFull.frequencyBinCount);
          fno.connect(anlFull);
          connectedSource = fno;
          if (connectTimer) { clearInterval(connectTimer); connectTimer = null; }
          return;
        } catch(e) { anlFull = null; connectedSource = null; }
      }
    }

    // Fallback: use app's existing analyser directly (exposed by _initAnalyser)
    if (window._appAnalyser && window._appAnalyserData) {
      const ctx = window._appAnalyser.context;
      if (ctx && ctx.state !== 'closed') {
        try {
          anlFull = ctx.createAnalyser();
          anlFull.fftSize = 2048;
          anlFull.smoothingTimeConstant = 0.7;
          anlFull.minDecibels = -90;
          anlFull.maxDecibels = -10;
          ensureBuffers(anlFull.frequencyBinCount);
          window._appAnalyser.connect(anlFull);
          connectedSource = window._appAnalyser;
          if (connectTimer) { clearInterval(connectTimer); connectTimer = null; }
        } catch(e) { anlFull = null; connectedSource = null; }
      }
    }
  }

  // ════════════════════════════════════════════════════════════
  //  UI HELPERS
  // ════════════════════════════════════════════════════════════
  const VIZ_LIST = Object.keys(DR);

  function setStageMode(active) {
    const stage = document.querySelector('.stage');
    if (!stage) return;
    if (active) stage.classList.add('cv-active');
    else stage.classList.remove('cv-active');
  }

  function showCvWrap(visible) {
    const el = document.getElementById('cv-wrap');
    if (el) el.style.display = visible ? 'block' : 'none';
  }

  function scheduleReconnectFallback() {
    if (connectTimer || anlFull || !isRunning) return;
    let attempts = 0;
    connectTimer = setInterval(() => {
      attempts++;
      tryConnect();
      if (anlFull || !isRunning || attempts >= 10) {
        clearInterval(connectTimer);
        connectTimer = null;
      }
    }, 500);
  }

  // ════════════════════════════════════════════════════════════
  //  PUBLIC API
  // ════════════════════════════════════════════════════════════
  window.CustomViz = {
    setViz(fn) {
      refreshBgColor(); // re-read theme color on each switch
      currentVizFn = fn;
      setStageMode(true);
      showCvWrap(true);
      if (!isRunning) this.start();
      else if (!frameId && document.visibilityState !== 'hidden') mainLoop();
    },
    start() {
      isRunning = true;
      if (!anlFull) tryConnect();
      if (!anlFull) scheduleReconnectFallback();
      if (!frameId && currentVizFn && document.visibilityState !== 'hidden') mainLoop();
    },
    stop() {
      isRunning = false;
      currentVizFn = null;
      if (frameId) { cancelAnimationFrame(frameId); frameId = null; }
      if (connectTimer) { clearInterval(connectTimer); connectTimer = null; }
      setStageMode(false);
      showCvWrap(false);
      const c = document.getElementById(CV_CANVAS);
      if (c) { const ctx2 = c._cvCtx || c.getContext('2d'); if (ctx2) ctx2.clearRect(0, 0, c.width, c.height); }
    },
    isCustomViz(mode) {
      return typeof mode === 'string' && mode.startsWith('cv-');
    },
    reconnect() {
      tryConnect();
    },
    getVizList() {
      return VIZ_LIST.slice();
    }
  };

  // Boot (event-driven audio connect via CustomViz.reconnect; no idle polling timer)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (frameId) { cancelAnimationFrame(frameId); frameId = null; }
    } else if (isRunning && currentVizFn && !frameId) {
      mainLoop();
    }
  });
  refreshBgColor();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      refreshBgColor();
      // Re-read color whenever theme/mode changes
      const colorSel = document.getElementById('colorTheme');
      const glassMode = document.getElementById('glassThemeMode');
      if (colorSel) colorSel.addEventListener('change', refreshBgColor);
      if (glassMode) glassMode.addEventListener('change', refreshBgColor);
    });
  } else {
    const colorSel = document.getElementById('colorTheme');
    const glassMode = document.getElementById('glassThemeMode');
    if (colorSel) colorSel.addEventListener('change', refreshBgColor);
    if (glassMode) glassMode.addEventListener('change', refreshBgColor);
  }

})();
