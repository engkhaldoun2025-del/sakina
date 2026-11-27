/**
 * Sakina Luxury Background Engine
 * خلفيات هادئة فقط: شفق، نجوم، شهب، فقاعات، ثلج وضباب.
 */
(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const MODES = new Set(["aurora", "meteors", "stars", "orbs", "snow", "mist"]);
  const E = {
    bg: null, ctx: null, W: 0, H: 0, dpr: 1, raf: null, mode: "aurora", t: 0,
    layers: [], blobs: [], paused: false,
    init() {
      if (this.bg) return true;
      this.bg = document.getElementById("bgCanvas");
      if (!this.bg) return false;
      this.ctx = this.bg.getContext("2d");
      this.resize = this.resize.bind(this);
      window.addEventListener("resize", this.resize);
      document.addEventListener("visibilitychange", () => {
        this.paused = document.hidden;
        if (!this.paused && !this.raf) this.loop();
      });
      this.resize(); return true;
    },
    resize() {
      if (!this.bg) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.W = innerWidth; this.H = innerHeight;
      this.bg.width = this.W * this.dpr; this.bg.height = this.H * this.dpr;
      this.bg.style.width = this.W + "px"; this.bg.style.height = this.H + "px";
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    },
    count(n) { return Math.max(8, Math.round(n * this.W * this.H / (1280 * 720))); },
    start(mode) {
      if (!this.init()) return;
      this.stop(); this.mode = MODES.has(mode) ? mode : "aurora"; this.t = 0;
      this.blobs = Array.from({length: 4}, () => ({
        x: rnd(.1, .9), y: rnd(.1, .9), r: rnd(.25, .55),
        c: pick([[212,175,55],[80,180,220],[130,90,220],[70,170,140]]),
        s: rnd(.0004, .0011), p: rnd(0, TAU), a: rnd(.04, .12)
      }));
      this.layers = this.build[this.mode].call(this); this.loop();
    },
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; this.layers = []; if (this.ctx) this.ctx.clearRect(0,0,this.W,this.H); },
    loop() {
      this.raf = null; if (this.paused) return;
      this.t++; this.ctx.clearRect(0,0,this.W,this.H); this.base();
      this.draw[this.mode].call(this, this.layers); this.raf = requestAnimationFrame(() => this.loop());
    },
    base() {
      const c = this.ctx; c.save(); c.globalCompositeOperation = "lighter";
      for (const b of this.blobs) {
        const x=(b.x+Math.sin(this.t*b.s+b.p)*b.a)*this.W, y=(b.y+Math.cos(this.t*b.s*.8+b.p)*b.a)*this.H;
        const r=b.r*Math.min(this.W,this.H), g=c.createRadialGradient(x,y,0,x,y,r), q=b.c;
        g.addColorStop(0,`rgba(${q[0]},${q[1]},${q[2]},.055)`); g.addColorStop(1,"rgba(0,0,0,0)");
        c.fillStyle=g; c.beginPath(); c.arc(x,y,r,0,TAU); c.fill();
      } c.restore();
    },
    stars(n) { return Array.from({length:n}, () => ({x:Math.random(),y:Math.random()*.85,r:rnd(.4,1.7),p:rnd(0,TAU),s:rnd(.01,.05),g:Math.random()<.25})); },
    build: {
      aurora() { return {c:Array.from({length:3},(_,i)=>({y:rnd(.18,.42),a:rnd(40,110),w:rnd(.0016,.003),s:rnd(.004,.009)*(i%2?1:-1),h:rnd(120,230),p:rnd(0,TAU),co:[[80,220,160],[60,160,230],[212,175,55],[150,90,230]][i] })),s:this.stars(this.count(70))}; },
      stars() { return {s:this.stars(this.count(150))}; },
      meteors() { return {s:this.stars(this.count(90)),m:[],next:0}; },
      orbs() { return {o:Array.from({length:this.count(11)},()=>({x:rnd(0,this.W),y:rnd(0,this.H),r:rnd(26,95),vx:rnd(-.25,.25),vy:rnd(-.35,-.08),p:rnd(0,TAU),s:rnd(.004,.011)}))}; },
      snow() { return {f:Array.from({length:this.count(120)},()=>({x:rnd(0,this.W),y:rnd(-this.H,this.H),r:rnd(1,3),v:rnd(.5,1.4),p:rnd(0,TAU)}))}; },
      mist() { return {p:Array.from({length:this.count(14)},()=>({x:rnd(-.2,1.2)*this.W,y:rnd(.1,1)*this.H,r:rnd(120,320),v:rnd(.08,.4)*(Math.random()<.5?-1:1),o:rnd(.03,.09),p:rnd(0,TAU)})),s:this.stars(this.count(40))}; }
    },
    draw: {
      aurora(L) { this.drawStars(L.s); const c=this.ctx; c.save(); c.globalCompositeOperation="lighter"; for(const q of L.c){const g=c.createLinearGradient(0,q.y*this.H-q.h/2,0,q.y*this.H+q.h); g.addColorStop(0,"rgba(0,0,0,0)"); g.addColorStop(.35,`rgba(${q.co[0]},${q.co[1]},${q.co[2]},.10)`); g.addColorStop(1,"rgba(0,0,0,0)"); c.fillStyle=g;c.beginPath();c.moveTo(0,this.H);for(let x=0;x<=this.W;x+=14)c.lineTo(x,q.y*this.H+Math.sin(x*q.w+this.t*q.s+q.p)*q.a);c.lineTo(this.W,this.H);c.fill();}c.restore(); },
      stars(L) { this.drawStars(L.s); },
      meteors(L) { this.drawStars(L.s); if(this.t>=L.next){L.next=this.t+rnd(28,110);L.m.push({x:rnd(this.W*.2,this.W*1.1),y:-30,vx:rnd(-7,-3.5),vy:rnd(2.5,5),len:rnd(60,150),o:1});}const c=this.ctx;c.save();for(let i=L.m.length-1;i>=0;i--){const m=L.m[i],g=c.createLinearGradient(m.x,m.y,m.x-m.vx*m.len/5,m.y-m.vy*m.len/5);g.addColorStop(0,`rgba(210,230,255,${m.o})`);g.addColorStop(1,"rgba(210,230,255,0)");c.strokeStyle=g;c.lineWidth=2;c.beginPath();c.moveTo(m.x,m.y);c.lineTo(m.x-m.vx*m.len/5,m.y-m.vy*m.len/5);c.stroke();m.x+=m.vx;m.y+=m.vy;m.o-=.035;if(m.o<=0||m.y>this.H)this.layers.m.splice(i,1);}c.restore(); },
      orbs(L) { const c=this.ctx;for(const o of L.o){o.x+=o.vx;o.y+=o.vy;if(o.y<-o.r*2){o.y=this.H+o.r;o.x=rnd(0,this.W);}const g=c.createRadialGradient(o.x-o.r*.3,o.y-o.r*.35,1,o.x,o.y,o.r);g.addColorStop(0,"rgba(255,255,255,.16)");g.addColorStop(1,"rgba(212,175,55,.02)");c.fillStyle=g;c.beginPath();c.arc(o.x,o.y,o.r,0,TAU);c.fill();} },
      snow(L) { const c=this.ctx;c.fillStyle="rgba(255,255,255,.7)";for(const f of L.f){c.globalAlpha=.3+f.r/5;c.beginPath();c.arc(f.x,f.y,f.r,0,TAU);c.fill();f.y+=f.v;f.x+=Math.sin(this.t*.01+f.p)*.3;if(f.y>this.H+5){f.y=-5;f.x=rnd(0,this.W);}}c.globalAlpha=1; },
      mist(L) { this.drawStars(L.s);const c=this.ctx;for(const p of L.p){const g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r);g.addColorStop(0,`rgba(190,200,225,${p.o})`);g.addColorStop(1,"rgba(190,200,225,0)");c.fillStyle=g;c.beginPath();c.arc(p.x,p.y,p.r,0,TAU);c.fill();p.x+=p.v;if(p.x<-p.r)p.x=this.W+p.r;if(p.x>this.W+p.r)p.x=-p.r;} },
    },
    drawStars(S) { const c=this.ctx;for(const s of S){const q=.35+.65*Math.abs(Math.sin(this.t*s.s+s.p));c.globalAlpha=q;c.fillStyle=s.g?"#ffd700":"#fff";c.beginPath();c.arc(s.x*this.W,s.y*this.H,s.r,0,TAU);c.fill();}c.globalAlpha=1;}
  };
  window.LuxuryBG={start:m=>E.start(m),stop:()=>E.stop()};
})();
