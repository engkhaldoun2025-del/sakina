/**
 * ═══════════════════════════════════════════════════════════════
 *  Adhan App - Professional Visual Effects System
 *  Based on GitHub open-source libraries:
 *  - tsParticles (matteobruni/tsparticles) - Interactive Particles
 *  - canvas-confetti (catdad/canvas-confetti) - Confetti Effects
 *  - fireworks-js (crashmax-dev/fireworks-js) - Fireworks Effects
 * ═══════════════════════════════════════════════════════════════
 */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  // ═══════════════════════════════════════════════════════════════
  //  1. PARTICLE BACKGROUND ENGINE (tsParticles)
  // ═══════════════════════════════════════════════════════════════
  const ParticleBackground = {
    container: null,
    instance: null,
    ready: false,

    PRESETS: {
      // Islamic geometric particles
      islamic: {
        particles: {
          number: { value: 60, density: { enable: true, area: 800 } },
          color: { value: ["#d4af37", "#ffd700", "#f59e0b", "#b8860b"] },
          shape: { type: "circle" },
          opacity: { value: 0.4, random: true, anim: { enable: true, speed: 0.3, opacity_min: 0.1 } },
          size: { value: 3, random: true, anim: { enable: true, speed: 1, size_min: 0.5 } },
          links: { enable: true, distance: 120, color: "#d4af37", opacity: 0.15, width: 0.5 },
          move: { enable: true, speed: 0.5, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: true, mode: "grab" },
            onclick: { enable: true, mode: "push" }
          },
          modes: {
            grab: { distance: 140, line_linked: { opacity: 0.3 } },
            push: { particles_nb: 4 }
          }
        }
      },

      // Floating stars
      stars: {
        particles: {
          number: { value: 100, density: { enable: true, area: 1000 } },
          color: { value: ["#ffffff", "#ffd700", "#d4af37"] },
          shape: { type: "circle" },
          opacity: { value: 0.6, random: true, anim: { enable: true, speed: 0.5, opacity_min: 0.1 } },
          size: { value: 2, random: true, anim: { enable: true, speed: 0.8, size_min: 0.3 } },
          move: { enable: true, speed: 0.2, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: true, mode: "repulse" },
            onclick: { enable: true, mode: "push" }
          },
          modes: {
            repulse: { distance: 80, duration: 0.4 },
            push: { particles_nb: 5 }
          }
        }
      },

      // Aurora waves
      aurora: {
        particles: {
          number: { value: 40, density: { enable: true, area: 600 } },
          color: { value: ["#a855f7", "#2dd4bf", "#3b82f6", "#ec4899"] },
          shape: { type: "circle" },
          opacity: { value: 0.3, random: true, anim: { enable: true, speed: 0.2, opacity_min: 0.05 } },
          size: { value: 8, random: true, anim: { enable: true, speed: 0.5, size_min: 2 } },
          move: { enable: true, speed: 0.3, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: true, mode: "connect" }
          },
          modes: {
            connect: { distance: 150, line_linked: { opacity: 0.2 } }
          }
        }
      },

      // Snow falling
      snow: {
        particles: {
          number: { value: 80, density: { enable: true, area: 800 } },
          color: { value: "#ffffff" },
          shape: { type: "circle" },
          opacity: { value: 0.7, random: true, anim: { enable: true, speed: 0.3, opacity_min: 0.3 } },
          size: { value: 3, random: true, anim: { enable: true, speed: 0.5, size_min: 1 } },
          move: { enable: true, speed: 1, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: true, mode: "repulse" }
          },
          modes: {
            repulse: { distance: 60, duration: 0.3 }
          }
        }
      },

      // Meteors falling
      meteors: {
        particles: {
          number: { value: 30, density: { enable: true, area: 600 } },
          color: { value: ["#d4af37", "#ffd700", "#ffffff"] },
          shape: { type: "circle" },
          opacity: { value: 0.8, random: true },
          size: { value: 2, random: true },
          move: { enable: true, speed: 4, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: false }
          }
        }
      },

      // Mist/fog effect
      mist: {
        particles: {
          number: { value: 20, density: { enable: true, area: 400 } },
          color: { value: "#ffffff" },
          shape: { type: "circle" },
          opacity: { value: 0.1, random: true, anim: { enable: true, speed: 0.1, opacity_min: 0.03 } },
          size: { value: 50, random: true, anim: { enable: true, speed: 0.2, size_min: 20 } },
          move: { enable: true, speed: 0.2, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: false }
          }
        }
      },

      // Sacred orb - golden particles
      sacred: {
        particles: {
          number: { value: 50, density: { enable: true, area: 500 } },
          color: { value: ["#d4af37", "#ffd700", "#f59e0b", "#b8860b", "#daa520"] },
          shape: { type: "circle" },
          opacity: { value: 0.5, random: true, anim: { enable: true, speed: 0.4, opacity_min: 0.1 } },
          size: { value: 4, random: true, anim: { enable: true, speed: 0.8, size_min: 1 } },
          links: { enable: true, distance: 100, color: "#d4af37", opacity: 0.2, width: 0.8 },
          move: { enable: true, speed: 0.4, direction: "none", random: true, straight: false, out_mode: "out" }
        },
        interactivity: {
          events: {
            onhover: { enable: true, mode: "grab" },
            onclick: { enable: true, mode: "push" }
          },
          modes: {
            grab: { distance: 120, line_linked: { opacity: 0.4 } },
            push: { particles_nb: 6 }
          }
        }
      }
    },

    async init(containerId = "tsparticles") {
      if (this.ready) return;

      this.container = document.getElementById(containerId);
      if (!this.container) {
        this.container = document.createElement("div");
        this.container.id = containerId;
        this.container.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;";
        document.body.prepend(this.container);
      }

      if (typeof tsParticles === "undefined") {
        console.warn("[VFX] tsParticles not loaded yet");
        return;
      }

      this.ready = true;
    },

    async loadPreset(presetName = "islamic") {
      if (!this.ready || !this.container) return;

      const preset = this.PRESETS[presetName] || this.PRESETS.islamic;

      // Add pointer events for interactivity
      this.container.style.pointerEvents = "auto";

      try {
        if (this.instance) {
          await this.instance.destroy();
          this.instance = null;
        }

        this.instance = await tsParticles.load({
          id: this.container.id,
          options: preset
        });
      } catch (e) {
        console.warn("[VFX] tsParticles load error:", e);
      }
    },

    async stop() {
      if (this.instance) {
        await this.instance.destroy();
        this.instance = null;
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  2. CONFETTI CELEBRATION ENGINE (canvas-confetti)
  // ═══════════════════════════════════════════════════════════════
  const ConfettiEngine = {
    ready: false,

    init() {
      if (typeof confetti === "undefined") {
        console.warn("[VFX] canvas-confetti not loaded");
        return;
      }
      this.ready = true;
    },

    // Islamic-themed confetti burst
    islamicBurst() {
      if (!this.ready) return;
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#d4af37", "#ffd700", "#f59e0b", "#10b981", "#ffffff"]
      });
    },

    // Prayer time celebration - multiple bursts
    prayerCelebration() {
      if (!this.ready) return;

      // Left burst
      confetti({
        particleCount: 60,
        angle: 60,
        spread: 55,
        origin: { x: 0 },
        colors: ["#d4af37", "#ffd700", "#f59e0b"]
      });

      // Right burst
      confetti({
        particleCount: 60,
        angle: 120,
        spread: 55,
        origin: { x: 1 },
        colors: ["#d4af37", "#ffd700", "#f59e0b"]
      });

      // Center burst after delay
      setTimeout(() => {
        confetti({
          particleCount: 80,
          spread: 100,
          origin: { y: 0.5 },
          colors: ["#d4af37", "#ffd700", "#f59e0b", "#10b981"]
        });
      }, 200);
    },

    // Snow effect
    snowEffect(duration = 10000) {
      if (!this.ready) return;

      const end = Date.now() + duration;
      const frame = () => {
        confetti({
          particleCount: 2,
          angle: 60,
          spread: 55,
          origin: { x: 0, y: 0.7 },
          colors: ["#ffffff"],
          ticks: 200,
          gravity: 0.5,
          scalar: 1.2
        });
        confetti({
          particleCount: 2,
          angle: 120,
          spread: 55,
          origin: { x: 1, y: 0.7 },
          colors: ["#ffffff"],
          ticks: 200,
          gravity: 0.5,
          scalar: 1.2
        });
        if (Date.now() < end) requestAnimationFrame(frame);
      };
      frame();
    },

    // Stars burst
    starsBurst() {
      if (!this.ready) return;
      confetti({
        particleCount: 80,
        spread: 160,
        origin: { y: 0.5 },
        shapes: ["star"],
        colors: ["#d4af37", "#ffd700", "#ffffff"],
        scalar: 1.5
      });
    },

    reset() {
      if (this.ready && confetti.reset) confetti.reset();
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  3. FIREWORKS ENGINE (fireworks-js)
  // ═══════════════════════════════════════════════════════════════
  const FireworksEngine = {
    instance: null,
    ready: false,

    init(container) {
      if (typeof Fireworks === "undefined" && typeof window.Fireworks === "undefined") {
        console.warn("[VFX] fireworks-js not loaded");
        return;
      }

      const target = container || document.body;
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:99998;pointer-events:none;";
      target.appendChild(canvas);

      const FW = window.Fireworks || Fireworks;
      this.instance = new FW.Fireworks(canvas, {
        autoresize: true,
        opacity: 0.5,
        acceleration: 1.05,
        friction: 0.95,
        gravity: 1.5,
        particles: 50,
        traceLength: 3,
        traceSpeed: 10,
        explosion: 5,
        intensity: 30,
        hue: { min: 30, max: 60 },
        rocketsPoint: { min: 50, max: 50 },
        lineWidth: {
          explosion: { min: 1, max: 3 },
          trace: { min: 1, max: 2 }
        },
        brightness: { min: 50, max: 80 },
        decay: { min: 0.015, max: 0.03 },
        mouse: { click: false, move: false, max: 1 },
        delay: { min: 30, max: 60 }
      });

      this.ready = true;
    },

    launch(count = 5) {
      if (!this.ready || !this.instance) return;
      this.instance.start();
      this.instance.launch(count);
    },

    stop() {
      if (this.instance) {
        this.instance.stop();
      }
    },

    // Grand celebration with fireworks
    grandCelebration() {
      if (!this.ready || !this.instance) return;
      this.instance.start();
      this.instance.launch(10);
      setTimeout(() => this.instance.launch(8), 500);
      setTimeout(() => this.instance.launch(10), 1000);
      setTimeout(() => {
        this.instance.waitStop().then(() => this.stop());
      }, 4000);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  4. CANVAS BACKGROUND EFFECTS (Custom)
  // ═══════════════════════════════════════════════════════════════
  const CanvasBackground = {
    canvas: null,
    ctx: null,
    animId: null,
    particles: [],

    init(canvasId = "bgCanvas") {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) {
        this.canvas = document.createElement("canvas");
        this.canvas.id = canvasId;
        this.canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;";
        document.body.prepend(this.canvas);
      }
      this.ctx = this.canvas.getContext("2d");
      this.resize();
      window.addEventListener("resize", () => this.resize());
    },

    resize() {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    },

    // Animated gradient background
    startGradient(colors = ["#0a0804", "#140e05", "#1e150a"]) {
      this.stop();
      let t = 0;
      const draw = () => {
        t += 0.003;
        const w = this.canvas.width, h = this.canvas.height;
        if (!w || !h) { this.animId = requestAnimationFrame(draw); return; }

        const x1 = w * 0.5 + Math.sin(t * 0.5) * w * 0.3;
        const y1 = h * 0.5 + Math.cos(t * 0.4) * h * 0.3;
        const x2 = w * 0.5 + Math.cos(t * 0.3) * w * 0.3;
        const y2 = h * 0.5 + Math.sin(t * 0.6) * h * 0.3;

        const gradient = this.ctx.createLinearGradient(x1, y1, x2, y2);
        gradient.addColorStop(0, colors[0] || "#0a0804");
        gradient.addColorStop(0.5, colors[1] || "#140e05");
        gradient.addColorStop(1, colors[2] || "#1e150a");

        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(0, 0, w, h);
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    // Aurora effect
    startAurora() {
      this.stop();
      let t = 0;
      const cols = [
        "rgba(168,85,247,0.15)",
        "rgba(45,212,191,0.12)",
        "rgba(59,130,246,0.1)",
        "rgba(236,72,153,0.08)"
      ];
      const draw = () => {
        t += 0.003;
        const w = this.canvas.width, h = this.canvas.height;
        this.ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < 4; i++) {
          this.ctx.beginPath();
          this.ctx.moveTo(0, h * 0.4 + Math.sin(t + i) * h * 0.15);
          for (let x = 0; x <= w; x += 20) {
            this.ctx.lineTo(x, h * 0.4 + Math.sin(t * 1.2 + x * 0.003 + i * 0.8) * h * 0.12 + Math.cos(t * 0.7 + x * 0.005) * h * 0.08);
          }
          this.ctx.lineTo(w, h);
          this.ctx.lineTo(0, h);
          this.ctx.closePath();
          this.ctx.fillStyle = cols[i];
          this.ctx.fill();
        }
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    // Stars effect
    startStars() {
      this.stop();
      const w = this.canvas.width || window.innerWidth;
      const h = this.canvas.height || window.innerHeight;
      const stars = Array.from({ length: 80 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.5 + Math.random() * 1.5,
        ph: Math.random() * 6.28
      }));
      let t = 0;
      const draw = () => {
        t += 0.02;
        const w = this.canvas.width, h = this.canvas.height;
        this.ctx.clearRect(0, 0, w, h);
        stars.forEach(s => {
          this.ctx.beginPath();
          this.ctx.arc(s.x, s.y, s.r, 0, 6.28);
          this.ctx.fillStyle = "rgba(255,255,255," + (0.3 + Math.sin(t + s.ph) * 0.4) + ")";
          this.ctx.fill();
        });
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    // Meteors effect
    startMeteors() {
      this.stop();
      const arr = [];
      const draw = () => {
        const w = this.canvas.width, h = this.canvas.height;
        this.ctx.fillStyle = "rgba(0,0,0,0.08)";
        this.ctx.fillRect(0, 0, w, h);

        if (Math.random() < 0.03) {
          arr.push({
            x: Math.random() * w,
            y: -10,
            vx: -2 - Math.random() * 3,
            vy: 4 + Math.random() * 4,
            life: 1,
            trail: []
          });
        }

        for (let i = arr.length - 1; i >= 0; i--) {
          const m = arr[i];
          m.x += m.vx;
          m.y += m.vy;
          m.life -= 0.012;
          m.trail.push({ x: m.x, y: m.y });
          if (m.trail.length > 20) m.trail.shift();
          if (m.life <= 0 || m.y > h + 20) { arr.splice(i, 1); continue; }

          m.trail.forEach((p, j) => {
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, 1.5, 0, 6.28);
            this.ctx.fillStyle = "rgba(212,175,55," + ((j / m.trail.length) * m.life * 0.8) + ")";
            this.ctx.fill();
          });

          this.ctx.beginPath();
          this.ctx.arc(m.x, m.y, 2, 0, 6.28);
          this.ctx.fillStyle = "rgba(255,255,255," + m.life + ")";
          this.ctx.fill();
        }
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    // Orbs effect
    startOrbs() {
      this.stop();
      const w = this.canvas.width || window.innerWidth;
      const h = this.canvas.height || window.innerHeight;
      const orbs = Array.from({ length: 10 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 15 + Math.random() * 40,
        vx: (Math.random() - 0.5) * 0.5,
        vy: (Math.random() - 0.5) * 0.5,
        hue: Math.random() * 60 + 30
      }));
      let t = 0;
      const draw = () => {
        t += 0.01;
        const w = this.canvas.width, h = this.canvas.height;
        this.ctx.clearRect(0, 0, w, h);
        orbs.forEach(o => {
          o.x += o.vx + Math.sin(t + o.r) * 0.3;
          o.y += o.vy + Math.cos(t + o.r) * 0.3;
          if (o.x < -50) o.x = w + 50;
          if (o.x > w + 50) o.x = -50;
          if (o.y < -50) o.y = h + 50;
          if (o.y > h + 50) o.y = -50;
          const g = this.ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
          g.addColorStop(0, "hsla(" + o.hue + ",80%,60%,0.12)");
          g.addColorStop(1, "transparent");
          this.ctx.fillStyle = g;
          this.ctx.beginPath();
          this.ctx.arc(o.x, o.y, o.r, 0, 6.28);
          this.ctx.fill();
        });
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    stop() {
      if (this.animId) {
        cancelAnimationFrame(this.animId);
        this.animId = null;
      }
      if (this.ctx) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  5. MASTER VISUAL EFFECTS CONTROLLER
  // ═══════════════════════════════════════════════════════════════
  window.VisualEffects = {
    ParticleBackground,
    ConfettiEngine,
    FireworksEngine,
    CanvasBackground,

    _currentBg: null,

    // Initialize all systems
    async init() {
      ParticleBackground.init("tsparticles");
      ConfettiEngine.init();
      FireworksEngine.init();

      // Map old mode names to new ones
      this._bgModeMap = {
        "snow": "snow",
        "stars": "stars",
        "aurora": "aurora",
        "meteors": "meteors",
        "orbs": "sacred",
        "mist": "mist",
      };

      console.log("[VFX] Visual Effects System initialized");
    },

    // Start background effect by mode name
    async startBackground(mode) {
      // Stop current
      this.stopBackground();

      const particleMode = this._bgModeMap[mode] || "islamic";

      // Use tsParticles for interactive backgrounds
      if (["islamic", "stars", "aurora", "snow", "meteors", "mist", "sacred"].includes(particleMode)) {
        await ParticleBackground.loadPreset(particleMode);
        this._currentBg = "particles";
      } else {
        // Fallback to canvas effects
        CanvasBackground.init("bgCanvas");
        switch (mode) {
          case "aurora":
            CanvasBackground.startAurora();
            this._currentBg = "canvas-aurora";
            break;
          case "stars":
            CanvasBackground.startStars();
            this._currentBg = "canvas-stars";
            break;
          case "meteors":
            CanvasBackground.startMeteors();
            this._currentBg = "canvas-meteors";
            break;
          case "orbs":
            CanvasBackground.startOrbs();
            this._currentBg = "canvas-orbs";
            break;
          default:
            CanvasBackground.startGradient();
            this._currentBg = "canvas-gradient";
        }
      }
    },

    stopBackground() {
      ParticleBackground.stop();
      CanvasBackground.stop();
      this._currentBg = null;
    },

    // Trigger celebration
    celebrate(type = "prayer") {
      switch (type) {
        case "prayer":
          ConfettiEngine.prayerCelebration();
          break;
        case "fireworks":
          FireworksEngine.grandCelebration();
          break;
        case "stars":
          ConfettiEngine.starsBurst();
          break;
        case "snow":
          ConfettiEngine.snowEffect();
          break;
        case "islamic":
          ConfettiEngine.islamicBurst();
          break;
      }
    }
  };

  // Auto-initialize on DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.VisualEffects.init());
  } else {
    setTimeout(() => window.VisualEffects.init(), 50);
  }
})();
