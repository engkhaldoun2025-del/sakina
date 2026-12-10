/**
 * ═══════════════════════════════════════════════════════════════
 *  Adhan App Professional Enhancements
 *  Based on GitHub open-source libraries:
 *  - reverbGen (adelespinasse/reverbGen) - Convolution Reverb
 *  - canvas-confetti (catdad/canvas-confetti) - Confetti Effects
 *  - requestIdleCallback (w3c/requestidlecallback) - Performance
 *  - Web Audio API Equalizer - 10-band Graphic EQ
 * ═══════════════════════════════════════════════════════════════
 */
(() => {
  "use strict";

  // ═══════════════════════════════════════════════════════════════
  //  1. CONVOLUTION REVERB ENGINE
  //  Based on: github.com/adelespinasse/reverbGen
  //  Generates artificial reverb impulse responses
  // ═══════════════════════════════════════════════════════════════
  const ReverbEngine = {
    convolver: null,
    reverbGain: null,
    dryGain: null,
    wetGain: null,
    ready: false,

    /**
     * Generate reverb impulse response
     * Based on reverbGen library algorithm
     */
    async generateImpulseResponse(ctx, params = {}) {
      const {
        decayTime = 2.5,
        sampleRate = ctx.sampleRate,
        numChannels = 2,
        fadeInTime = 0.05,
        lpFreqStart = 12000,
        lpFreqEnd = 800,
      } = params;

      const length = sampleRate * decayTime;
      const impulse = ctx.createBuffer(numChannels, length, sampleRate);

      for (let channel = 0; channel < numChannels; channel++) {
        const data = impulse.getChannelData(channel);
        let lastOut = 0;

        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;
          const progress = i / length;

          // Exponentially decaying white noise (Moorer's method)
          const noise = Math.random() * 2 - 1;

          // Apply fade-in
          const fadeIn = Math.min(1, t / fadeInTime);

          // Apply exponential decay
          const envelope = Math.exp(-3 * t / decayTime);

          // Apply lowpass filter (gradually closing)
          const lpFreq = lpFreqStart + (lpFreqEnd - lpFreqStart) * progress;
          const lpCoeff = Math.exp(-2 * Math.PI * lpFreq / sampleRate);
          lastOut = lastOut * lpCoeff + noise * (1 - lpCoeff);

          data[i] = lastOut * envelope * fadeIn * 0.6;
        }
      }

      return impulse;
    },

    /**
     * Initialize reverb system
     */
    async init(ctx, destination) {
      if (this.ready) return;

      try {
        this.convolver = ctx.createConvolver();
        this.dryGain = ctx.createGain();
        this.wetGain = ctx.createGain();
        this.reverbGain = ctx.createGain();

        // Generate impulse response for "mosque" reverb
        const impulse = await this.generateImpulseResponse(ctx, {
          decayTime: 3.5,
          fadeInTime: 0.02,
          lpFreqStart: 14000,
          lpFreqEnd: 600,
        });

        this.convolver.buffer = impulse;

        // Default mix: 100% dry, 0% wet until user enables reverb
        this.dryGain.gain.value = 1.0;
        this.wetGain.gain.value = 0.0;
        this.reverbGain.gain.value = 1.0;
        this._connected = false;

        this.ready = true;
      } catch (e) {
        console.warn("Reverb init failed:", e);
      }
    },

    /**
     * Connect audio source through reverb
     */
    connect(source, destination) {
      if (!this.ready || !this.convolver) {
        source.connect(destination);
        return;
      }
      if (this._connected) return;
      this._connected = true;

      // Dry path
      source.connect(this.dryGain);
      this.dryGain.connect(destination);

      // Wet path (reverb)
      source.connect(this.convolver);
      this.convolver.connect(this.wetGain);
      this.wetGain.connect(destination);
    },

    /**
     * Set reverb mix (0 = dry, 1 = fully wet)
     */
    setMix(value) {
      if (!this.ready) return;
      const v = Math.max(0, Math.min(1, Number(value) || 0));
      const t = 0.3;
      this.dryGain.gain.setTargetAtTime(1 - v * 0.5, this.convolver.context.currentTime, t);
      this.wetGain.gain.setTargetAtTime(v * 0.55, this.convolver.context.currentTime, t);
    },

    /**
     * Set decay time dynamically
     */
    async setDecayTime(ctx, time) {
      if (!ctx) return;
      if (!this.ready) await this.init(ctx);
      if (!this.ready || !this.convolver) return;
      const clamped = Math.max(0.15, Math.min(5.0, Number(time) || 1.5));
      const impulse = await this.generateImpulseResponse(ctx, {
        decayTime: clamped,
        fadeInTime: 0.02,
        lpFreqStart: 14000,
        lpFreqEnd: 600,
      });
      this.convolver.buffer = impulse;
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  2. 10-BAND GRAPHIC EQUALIZER
  //  Professional audio EQ with visual feedback
  // ═══════════════════════════════════════════════════════════════
  const Equalizer = {
    bands: [],
    analyser: null,
    analyserData: null,
    ready: false,

    // Standard 10-band frequencies
    FREQUENCIES: [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
    LABELS: ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'],

    // Preset configurations
    PRESETS: {
      flat:       [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      spiritual:  [3, 2, 1, 0, 2, 3, 2, 1, -1, -2],
      bass_boost: [6, 5, 3, 1, 0, -1, 0, 0, 1, 1],
      vocal:      [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
      crystal:    [-3, -1, 0, 1, 2, 3, 4, 4, 3, 2],
      warm:       [4, 3, 2, 1, 0, -1, -1, -2, -1, 0],
      mosque:     [2, 1, 0, 0, 1, 3, 4, 3, 2, 1],
    },

    init(ctx) {
      if (this.ready) return;

      try {
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.smoothingTimeConstant = 0.8;
        this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);

        // Create 10 biquad filter bands
        this.bands = this.FREQUENCIES.map((freq, i) => {
          const filter = ctx.createBiquadFilter();
          filter.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
          filter.frequency.value = freq;
          filter.gain.value = 0;
          filter.Q.value = 1.4;
          return filter;
        });

        this.ready = true;
      } catch (e) {
        console.warn("EQ init failed:", e);
      }
    },

    /**
     * Connect source through EQ chain
     */
    connect(source, destination) {
      if (!this.ready || !this.bands.length) {
        source.connect(destination);
        return;
      }

      let lastNode = source;
      this.bands.forEach(band => {
        lastNode.connect(band);
        lastNode = band;
      });
      lastNode.connect(this.analyser);
      this.analyser.connect(destination);
    },

    connectChain(source, destination) {
      if (!this.ready || !this.bands.length) {
        source.connect(destination);
        return;
      }
      let lastNode = source;
      this.bands.forEach(band => {
        lastNode.connect(band);
        lastNode = band;
      });
      lastNode.connect(destination);
    },

    /**
     * Set gain for a specific band
     */
    setBand(index, gain) {
      if (!this.ready || !this.bands[index]) return;
      const t = 0.15;
      this.bands[index].gain.setTargetAtTime(gain, this.bands[index].context.currentTime, t);
    },

    /**
     * Apply a preset
     */
    applyPreset(preset) {
      const gains = this.PRESETS[preset] || this.PRESETS.flat;
      gains.forEach((gain, i) => this.setBand(i, gain));
    },

    /**
     * Get frequency data for visualization
     */
    getFrequencyData() {
      if (!this.analyser || !this.analyserData) return new Uint8Array(10).fill(0);
      this.analyser.getByteFrequencyData(this.analyserData);

      // Downsample to 10 bands
      const bands = new Uint8Array(10);
      const binSize = Math.floor(this.analyserData.length / 10);
      for (let i = 0; i < 10; i++) {
        let sum = 0;
        for (let j = 0; j < binSize; j++) {
          sum += this.analyserData[i * binSize + j];
        }
        bands[i] = sum / binSize;
      }
      return bands;
    },

    /**
     * Reset all bands to flat
     */
    reset() {
      this.applyPreset('flat');
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  3. CONFETTI CELEBRATION ENGINE
  //  Based on: github.com/catdad/canvas-confetti
  // ═══════════════════════════════════════════════════════════════
  const ConfettiEngine = {
    canvas: null,
    ctx: null,
    particles: [],
    animationId: null,
    active: false,

    init() {
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99999;';
      document.body.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
    },

    resize() {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    },

    /**
     * Fire confetti burst
     */
    fire(options = {}) {
      const {
        particleCount = 80,
        spread = 70,
        origin = { x: 0.5, y: 0.5 },
        colors = ['#d4af37', '#ffd700', '#f59e0b', '#fff', '#10b981'],
        gravity = 1.2,
        scalar = 1,
        drift = 0,
        ticks = 200,
        shapes = ['square', 'circle'],
      } = options;

      const originX = origin.x * this.canvas.width;
      const originY = origin.y * this.canvas.height;

      for (let i = 0; i < particleCount; i++) {
        const angle = (Math.random() * spread - spread / 2) * Math.PI / 180;
        const velocity = 10 + Math.random() * 20;

        this.particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * velocity * (0.5 + Math.random()) + drift,
          vy: -Math.sin(angle) * velocity * (0.5 + Math.random()),
          color: colors[Math.floor(Math.random() * colors.length)],
          size: (4 + Math.random() * 6) * scalar,
          rotation: Math.random() * 360,
          rotationSpeed: (Math.random() - 0.5) * 10,
          gravity: gravity * (0.8 + Math.random() * 0.4),
          life: 1,
          decay: 0.005 + Math.random() * 0.01,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          wobble: Math.random() * 10,
          wobbleSpeed: 0.1 + Math.random() * 0.3,
        });
      }

      if (!this.active) {
        this.active = true;
        this.animate();
      }
    },

    /**
     * Islamic-themed confetti (crescents, stars, geometric patterns)
     */
    islamicBurst() {
      this.fire({
        particleCount: 120,
        spread: 100,
        colors: ['#d4af37', '#ffd700', '#f59e0b', '#10b981', '#fff'],
        scalar: 1.2,
        shapes: ['square', 'circle'],
      });
    },

    /**
     * Prayer time celebration
     */
    prayerCelebration() {
      // Multiple bursts for dramatic effect
      this.fire({ particleCount: 50, origin: { x: 0.3, y: 0.6 } });
      setTimeout(() => this.fire({ particleCount: 50, origin: { x: 0.7, y: 0.6 } }), 150);
      setTimeout(() => this.fire({ particleCount: 80, origin: { x: 0.5, y: 0.5 } }), 300);
    },

    animate() {
      if (!this.ctx || !this.canvas) return;

      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];

        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity * 0.3;
        p.vx *= 0.99;
        p.rotation += p.rotationSpeed;
        p.life -= p.decay;
        p.wobble += p.wobbleSpeed;

        if (p.life <= 0 || p.y > this.canvas.height + 50) {
          this.particles.splice(i, 1);
          continue;
        }

        this.ctx.save();
        this.ctx.translate(p.x, p.y);
        this.ctx.rotate(p.rotation * Math.PI / 180);
        this.ctx.globalAlpha = p.life;
        this.ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          this.ctx.beginPath();
          this.ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          this.ctx.fill();
        } else {
          this.ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }

        this.ctx.restore();
      }

      if (this.particles.length > 0) {
        this.animationId = requestAnimationFrame(() => this.animate());
      } else {
        this.active = false;
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  4. PERFORMANCE OPTIMIZER
  //  Based on: w3c/requestidlecallback + lazysizes patterns
  // ═══════════════════════════════════════════════════════════════
  const PerfOptimizer = {
    idleCallback: (cb, options) => {
      // requestIdleCallback تعتمد على window كسياق استدعاء؛ تخزينها مباشرة ثم
      // استدعاؤها عبر this يسبب Illegal invocation في Chromium.
      if (typeof window.requestIdleCallback === 'function') {
        return window.requestIdleCallback.call(window, cb, options);
      }
      return setTimeout(() => cb({ timeRemaining: () => 0 }), 1);
    },
    taskQueue: [],
    isProcessing: false,

    /**
     * Schedule a low-priority task
     */
    scheduleIdleTask(task, timeout = 5000) {
      this.taskQueue.push({ task, timeout });
      this.processQueue();
    },

    processQueue() {
      if (this.isProcessing || this.taskQueue.length === 0) return;
      this.isProcessing = true;

      this.idleCallback((deadline) => {
        while (this.taskQueue.length > 0 && deadline.timeRemaining() > 1) {
          const { task } = this.taskQueue.shift();
          try { task(); } catch (e) { console.warn("Idle task error:", e); }
        }
        this.isProcessing = false;
        if (this.taskQueue.length > 0) this.processQueue();
      }, { timeout: 5000 });
    },

    /**
     * Lazy load images with IntersectionObserver
     */
    lazyLoadImages() {
      const images = document.querySelectorAll('img[data-src]');
      if (!images.length) return;

      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const img = entry.target;
            img.src = img.dataset.src;
            if (img.dataset.srcset) img.srcset = img.dataset.srcset;
            img.classList.add('loaded');
            observer.unobserve(img);
          }
        });
      }, { rootMargin: '100px' });

      images.forEach(img => observer.observe(img));
    },

    /**
     * Debounce function calls
     */
    debounce(fn, delay) {
      let timer;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
      };
    },

    /**
     * Throttle function calls
     */
    throttle(fn, limit) {
      let inThrottle;
      return function (...args) {
        if (!inThrottle) {
          fn.apply(this, args);
          inThrottle = true;
          setTimeout(() => inThrottle = false, limit);
        }
      };
    },

    /**
     * Prefetch critical resources
     */
    prefetch(urls) {
      urls.forEach(url => {
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = url;
        document.head.appendChild(link);
      });
    },

    /**
     * Measure performance metrics
     */
    measure(name, fn) {
      const start = performance.now();
      const result = fn();
      const end = performance.now();
      console.log(`[Perf] ${name}: ${(end - start).toFixed(2)}ms`);
      return result;
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  5. ENHANCED VISUALIZER MODES
  //  New professional visualization modes
  // ═══════════════════════════════════════════════════════════════
  const EnhancedVisuals = {
    /**
     * Particle system with physics
     */
    createParticleSystem(canvas, ctx) {
      const particles = [];
      const maxParticles = 150;

      return {
        emit(x, y, count = 5, config = {}) {
          for (let i = 0; i < count; i++) {
            if (particles.length >= maxParticles) particles.shift();
            const angle = Math.random() * Math.PI * 2;
            const speed = 1 + Math.random() * 3;
            particles.push({
              x, y,
              vx: Math.cos(angle) * speed * (config.spread || 1),
              vy: Math.sin(angle) * speed * (config.spread || 1) - 2,
              size: 2 + Math.random() * 4,
              color: config.colors ? config.colors[Math.floor(Math.random() * config.colors.length)] : '#d4af37',
              life: 1,
              decay: 0.02 + Math.random() * 0.02,
              gravity: config.gravity || 0.05,
            });
          }
        },
        update() {
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += p.gravity;
            p.life -= p.decay;
            if (p.life <= 0) { particles.splice(i, 1); continue; }
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        },
        clear() { particles.length = 0; }
      };
    },

    /**
     * Smooth gradient background animation
     */
    animateGradient(ctx, w, h, time, colors) {
      const x1 = w * 0.5 + Math.sin(time * 0.3) * w * 0.3;
      const y1 = h * 0.5 + Math.cos(time * 0.4) * h * 0.3;
      const x2 = w * 0.5 + Math.cos(time * 0.2) * w * 0.3;
      const y2 = h * 0.5 + Math.sin(time * 0.5) * h * 0.3;

      const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
      colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },

    /**
     * Glowing text effect
     */
    drawGlowText(ctx, text, x, y, fontSize, color, glowIntensity = 1) {
      ctx.save();
      ctx.font = `bold ${fontSize}px 'Outfit', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Glow layers
      for (let i = 3; i >= 0; i--) {
        ctx.shadowBlur = fontSize * 0.3 * i * glowIntensity;
        ctx.shadowColor = color;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.3 / (i + 1);
        ctx.fillText(text, x, y);
      }

      // Solid text
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.fillText(text, x, y);
      ctx.restore();
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  6. ANIMATED TRANSITIONS & MICRO-INTERACTIONS
  // ═══════════════════════════════════════════════════════════════
  const Transitions = {
    /**
     * Smooth counter animation
     */
    animateCounter(element, from, to, duration = 600) {
      const start = performance.now();
      const diff = to - from;

      function update(time) {
        const elapsed = time - start;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
        const current = Math.round(from + diff * eased);
        element.textContent = String(current).padStart(2, '0');
        if (progress < 1) requestAnimationFrame(update);
      }

      requestAnimationFrame(update);
    },

    /**
     * Ripple effect on button click
     */
    addRippleEffect(element) {
      element.addEventListener('click', function (e) {
        const rect = this.getBoundingClientRect();
        const ripple = document.createElement('span');
        const size = Math.max(rect.width, rect.height);
        const x = e.clientX - rect.left - size / 2;
        const y = e.clientY - rect.top - size / 2;

        ripple.style.cssText = `
          position:absolute;width:${size}px;height:${size}px;
          left:${x}px;top:${y}px;border-radius:50%;
          background:rgba(255,255,255,0.3);
          transform:scale(0);animation:rippleEffect 0.6s ease-out;
          pointer-events:none;
        `;

        this.style.position = 'relative';
        this.style.overflow = 'hidden';
        this.appendChild(ripple);
        setTimeout(() => ripple.remove(), 600);
      });
    },

    /**
     * Smooth page transition
     */
    fadeTransition(element, callback, duration = 300) {
      element.style.transition = `opacity ${duration}ms ease`;
      element.style.opacity = '0';
      setTimeout(() => {
        if (callback) callback();
        element.style.opacity = '1';
      }, duration);
    },

    /**
     * Number flip animation
     */
    flipDigit(element, newValue) {
      element.style.transition = 'none';
      element.style.transform = 'rotateX(0)';
      element.offsetHeight; // force reflow
      element.style.transition = 'transform 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
      element.style.transform = 'rotateX(-10deg) scale(1.05)';
      element.textContent = newValue;
      setTimeout(() => {
        element.style.transform = 'rotateX(0) scale(1)';
      }, 250);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  7. EQ VISUALIZER CANVAS
  // ═══════════════════════════════════════════════════════════════
  const EQVisualizer = {
    canvas: null,
    ctx: null,
    animId: null,

    init(canvasId) {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
    },

    resize() {
      if (!this.canvas) return;
      const parent = this.canvas.parentElement;
      if (parent) {
        this.canvas.width = parent.offsetWidth;
        this.canvas.height = parent.offsetHeight;
      }
    },

    draw(bands, gains) {
      if (!this.ctx || !this.canvas) return;
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 10;
      const gap = 4;
      const barWidth = (w - gap * (barCount + 1)) / barCount;
      const maxHeight = h * 0.85;

      for (let i = 0; i < barCount; i++) {
        const x = gap + i * (barWidth + gap);
        const value = (bands[i] || 0) / 255;
        const gain = (gains[i] || 0) / 12; // normalize -12 to +12
        const barHeight = Math.max(4, value * maxHeight * (0.5 + Math.abs(gain) * 0.5));

        // Gradient based on frequency
        const hue = 38 + i * 5;
        const gradient = ctx.createLinearGradient(x, h, x, h - barHeight);
        gradient.addColorStop(0, `hsla(${hue}, 80%, 50%, 0.8)`);
        gradient.addColorStop(0.5, `hsla(${hue}, 90%, 60%, 0.9)`);
        gradient.addColorStop(1, `hsla(${hue + 10}, 85%, 70%, 1)`);

        ctx.fillStyle = gradient;
        ctx.shadowBlur = 8;
        ctx.shadowColor = `hsla(${hue}, 80%, 50%, 0.5)`;

        // Rounded bars
        const radius = barWidth * 0.3;
        ctx.beginPath();
        ctx.moveTo(x + radius, h - barHeight);
        ctx.lineTo(x + barWidth - radius, h - barHeight);
        ctx.quadraticCurveTo(x + barWidth, h - barHeight, x + barWidth, h - barHeight + radius);
        ctx.lineTo(x + barWidth, h);
        ctx.lineTo(x, h);
        ctx.lineTo(x, h - barHeight + radius);
        ctx.quadraticCurveTo(x, h - barHeight, x + radius, h - barHeight);
        ctx.fill();

        ctx.shadowBlur = 0;

        // Peak indicator
        if (value > 0.7) {
          ctx.fillStyle = '#fff';
          ctx.globalAlpha = 0.8;
          ctx.fillRect(x, h - barHeight - 3, barWidth, 2);
          ctx.globalAlpha = 1;
        }

        // Label
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '9px Outfit';
        ctx.textAlign = 'center';
        ctx.fillText(Equalizer.LABELS[i], x + barWidth / 2, h - 2);
      }
    },

    start() {
      const draw = () => {
        if (!this.canvas) return;
        const bands = Equalizer.getFrequencyData();
        const gains = Equalizer.bands.map(b => b ? b.gain.value : 0);
        this.draw(bands, gains);
        this.animId = requestAnimationFrame(draw);
      };
      draw();
    },

    stop() {
      if (this.animId) {
        cancelAnimationFrame(this.animId);
        this.animId = null;
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════
  //  INTEGRATION: Connect everything to the main app
  // ═══════════════════════════════════════════════════════════════
  window.AdhanEnhancements = {
    ReverbEngine,
    Equalizer,
    ConfettiEngine,
    PerfOptimizer,
    EnhancedVisuals,
    Transitions,
    EQVisualizer,
  };

  // Auto-initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ConfettiEngine.init();
      PerfOptimizer.lazyLoadImages();
    });
  } else {
    ConfettiEngine.init();
    PerfOptimizer.lazyLoadImages();
  }

  // Add ripple effect to all buttons
  PerfOptimizer.scheduleIdleTask(() => {
    document.querySelectorAll('button').forEach(btn => {
      Transitions.addRippleEffect(btn);
    });
  });

  // Add CSS keyframes for ripple
  const style = document.createElement('style');
  style.textContent = `
    @keyframes rippleEffect {
      to { transform: scale(4); opacity: 0; }
    }
    .eq-band { transition: transform 0.2s ease; }
    .eq-band:hover { transform: scale(1.1); }
    .enhanced-glow { filter: drop-shadow(0 0 10px var(--accent)); }
  `;
  document.head.appendChild(style);
})();
