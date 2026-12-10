(function () {
  "use strict";

  var GRADIENTS = {
    classic:  ["#d4af37","#f5d060","#ffd700","#b8860b","#8b6914"],
    prism:    ["#ff6b6b","#ffa94d","#ffd43b","#69db7c","#4dabf7","#9775fa"],
    rainbow:  ["#ff0000","#ff8800","#ffff00","#00ff00","#0088ff","#8800ff"],
    steelblue:["#4a6fa5","#5a8fbf","#7aafdf","#9acfff","#baefff"],
    orangered:["#ff4500","#ff6a00","#ff8c00","#ffaa00","#ffcc00"],
    emerald: ["#50c878","#3cb371","#2e8b57","#228b22","#006400"],
    rose:    ["#e8a0bf","#d4729a","#c4507a","#b43a60","#a02050"],
    neon:    ["#ff00ff","#00ffff","#ff00ff","#ffff00","#00ff00","#ff0088"],
    fire:    ["#ff0000","#ff4400","#ff8800","#ffcc00","#ffffff","#ff4400"],
  };
  var GRADIENT_NAMES = Object.keys(GRADIENTS);

  var PRESETS = [
    { name: "أعمدة ذهبية",   bars:true,  radial:false,mirror:false,grad:"classic",  led:false, smooth:0.7 },
    { name: "أعمدة قزحية",   bars:true,  radial:false,mirror:false,grad:"rainbow",  led:false, smooth:0.7 },
    { name: "أعمدة كريستالية",bars:true,  radial:false,mirror:false,grad:"prism",    led:false, smooth:0.6 },
    { name: "أعمدة فولاذية", bars:true,  radial:false,mirror:false,grad:"steelblue",led:false, smooth:0.7 },
    { name: "أعمدة زمردية",  bars:true,  radial:false,mirror:false,grad:"emerald",  led:false, smooth:0.7 },
    { name: "أعمدة وردية",   bars:true,  radial:false,mirror:false,grad:"rose",     led:false, smooth:0.7 },
    { name: "أعمدة محورية",  bars:true,  radial:false,mirror:true, grad:"classic",  led:false, smooth:0.7 },
    { name: "دائري ذهبي",    bars:true,  radial:true, mirror:false,grad:"classic",  led:false, smooth:0.6 },
    { name: "دائري قزحي",    bars:true,  radial:true, mirror:false,grad:"rainbow",  led:false, smooth:0.6 },
    { name: "دائري زهرة",    bars:true,  radial:true, mirror:true, grad:"prism",    led:false, smooth:0.6 },
    { name: "موجة ذهبية",    bars:false, radial:false,mirror:false,grad:"classic",  led:false, smooth:0.5 },
    { name: "موجة قزحية",    bars:false, radial:false,mirror:false,grad:"rainbow",  led:false, smooth:0.5 },
    { name: "دائري موجة",    bars:false, radial:true, mirror:false,grad:"steelblue",led:false, smooth:0.5 },
    { name: "LED ذهبية",     bars:true,  radial:false,mirror:false,grad:"classic",  led:true,  smooth:0.7 },
    { name: "LED مشعة",      bars:true,  radial:true, mirror:false,grad:"classic",  led:true,  smooth:0.6 },
    { name: "مشاعل نيون",    bars:true,  radial:false,mirror:false,grad:"neon",    led:false, smooth:0.35},
    { name: "لهب متحرك",     bars:true,  radial:false,mirror:false,grad:"fire",    led:false, smooth:0.7 },
    { name: "بلازما دائرية",  bars:true,  radial:true, mirror:false,grad:"rainbow", led:false, smooth:0.4 },
    { name: "رقصة النقاط",   bars:true,  radial:false,mirror:false,grad:"classic", led:true,  smooth:0.7 },
    { name: "أعمدة متوهجة",  bars:true,  radial:false,mirror:true, grad:"prism",   led:false, smooth:0.5 },
  ];

  // CustomVisualizer entries (populated at init from window.CustomViz)
  var _cvModesLoaded = false;
  var _cvStartIdx = -1; // first PRESETS index of CV modes
  
  var PEAK_COLORS = ["#fff","#ffd700","#ff6b6b","#69db7c","#4dabf7"];

  var canvasEl = null, ctx = null, rafId = null;
  var currentIdx = 0, isRunning = false;
  var W = 0, H = 0, dpr = 1;
  var smoothData = new Float32Array(256);
  var peakVals = new Float32Array(256);
  var peakSpeeds = new Float32Array(256);

  function totalCount() { return PRESETS.length; }
  function presetName(idx) { return PRESETS[idx].name; }

  var STORAGE_KEY = "athany_freq_viz_idx";
  function saveIdx(idx) { try { localStorage.setItem(STORAGE_KEY, String(idx)); } catch (e) {} }
  function loadIdx() {
    try { var v = parseInt(localStorage.getItem(STORAGE_KEY)); if (!isNaN(v) && v >= 0 && v < totalCount()) return v; } catch (e) {}
    return 0;
  }

  function resize() {
    if (!canvasEl) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvasEl.getBoundingClientRect();
    W = rect.width || canvasEl.width || 300;
    H = rect.height || canvasEl.height || 80;
    canvasEl.width = W * dpr;
    canvasEl.height = H * dpr;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getColor(gradName, t, i, n) {
    var pal = GRADIENTS[gradName] || GRADIENTS.classic;
    var pos = (i / n + t * 0.02) % 1;
    var idx = pos * (pal.length - 1);
    var lo = Math.floor(idx), hi = Math.min(lo + 1, pal.length - 1);
    var frac = idx - lo;
    var parse = function(hex) { return [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)]; };
    var a = parse(pal[lo]), b = parse(pal[hi]);
    return [a[0]+(b[0]-a[0])*frac, a[1]+(b[1]-a[1])*frac, a[2]+(b[2]-a[2])*frac];
  }

  var zeroFrames = 0;
  function getData(t) {
    var raw = window._appAnalyserData;
    var an = window._appAnalyser;
    if (an && raw && raw.length && typeof an.getByteFrequencyData === "function") {
      an.getByteFrequencyData(raw);
    }
    var hasSignal = false;
    if (raw && raw.length) {
      for (var k = 0; k < Math.min(raw.length, 64); k++) {
        if (raw[k] > 0) { hasSignal = true; break; }
      }
    }
    if (hasSignal) zeroFrames = 0; else zeroFrames++;
    if (!raw || !raw.length || zeroFrames > 20) {
      // Idle animation: impressive multi-wave pattern so visualizer never "dies"
      for (var i = 0; i < smoothData.length; i++) {
        var n = i / smoothData.length;
        // Multi-layered wave pattern for rich idle visual
        var idle = 0.18
          + 0.12 * Math.sin(n * 4 + t * 0.8)
          + 0.09 * Math.sin(n * 7 - t * 1.2)
          + 0.07 * Math.sin(n * 2.5 + t * 0.4)
          + 0.05 * Math.sin(n * 12 + t * 2.0)
          + 0.04 * Math.cos(n * 5.5 - t * 0.6)
          + 0.03 * Math.sin(n * 18 + t * 3.0);
        // Bass emphasis (lower bins higher)
        if (n < 0.15) idle += (0.15 - n) * 0.5 * (0.5 + 0.5 * Math.sin(t * 1.5));
        // Treble sparkle (upper bins flicker)
        if (n > 0.85) idle += 0.04 * Math.sin(t * 4.0 + i * 0.3) * (n - 0.85) * 6.67;
        smoothData[i] += (idle - smoothData[i]) * 0.18;
      }
      return smoothData;
    }
    var len = Math.min(raw.length, smoothData.length);
    for (var i = 0; i < len; i++) {
      var val = raw[i] / 255;
      // Faster attack, slower decay for snappy response
      if (val > smoothData[i]) {
        smoothData[i] += (val - smoothData[i]) * 0.45;
      } else {
        smoothData[i] += (val - smoothData[i]) * 0.18;
      }
    }
    for (var j = len; j < smoothData.length; j++) smoothData[j] *= 0.95;
    return smoothData;
  }

  function drawBars(data, p, t) {
    var n = data.length;
    var gap = p.led ? 1 : 1.5;
    var cx = W / 2, cy = H / 2;

    if (p.radial) {
      ctx.save();
      ctx.translate(cx, cy);
      var mx = Math.min(n, 128);
      var angleStep = (Math.PI * 2) / mx;
      var startAngle = -Math.PI / 2;
      var maxR = Math.min(W, H) * 0.44;
      for (var k = 0; k < mx; k++) {
        var idx = Math.floor(k * n / mx);
        var val = data[idx];
        var ang = startAngle + k * angleStep;
        var r1 = maxR * 0.08, r2 = r1 + val * maxR * 0.85;
        var col = getColor(p.grad, t, k, mx);
        var alpha = p.mirror ? 0.7 : 1;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "rgba(" + col.join(",") + ",0.9)";
        ctx.lineWidth = Math.max(1.5, angleStep * maxR * 0.45);
        ctx.beginPath();
        ctx.arc(0, 0, (r1 + r2) / 2, ang - angleStep * 0.4, ang + angleStep * 0.4);
        ctx.stroke();
        if (p.mirror) {
          ctx.strokeStyle = "rgba(" + col.join(",") + ",0.5)";
          ctx.beginPath();
          ctx.arc(0, 0, (r1 + r2) / 2, ang - angleStep * 0.4 + Math.PI, ang + angleStep * 0.4 + Math.PI);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      var pad = 2;
      var totalW = W - pad * 2;
      var mx = Math.min(n, Math.floor(totalW / (gap + 1)));
      var barW = Math.max(1, (totalW - gap * (mx - 1)) / mx);
      var peaks = [];
      for (var i2 = 0; i2 < mx; i2++) {
        var idx2 = Math.floor(i2 * n / mx);
        var val2 = data[idx2];
        var bh = Math.max(1, val2 * H * (p.led ? 0.7 : 0.88));
        var x = pad + i2 * (barW + gap);
        var col2 = getColor(p.grad, t, i2, mx);
        var alpha2 = p.led ? Math.min(1, val2 * 1.5 + 0.15) : 0.85;
        ctx.globalAlpha = alpha2;
        if (p.led) {
          var ledR = Math.max(1, barW * 0.3);
          for (var ly = 0; ly < 10; ly++) {
            var lyVal = ly / 10;
            if (val2 > lyVal) {
              var bright = Math.min(1, (val2 - lyVal) * 4);
              ctx.fillStyle = "rgba(" + col2.join(",") + "," + bright + ")";
              ctx.beginPath();
              ctx.arc(x + barW / 2, H - ly * (H / 10) - ledR, ledR, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else {
          var grad = ctx.createLinearGradient(0, H - bh, 0, H);
          grad.addColorStop(0, "rgba(" + col2.join(",") + ",0.9)");
          grad.addColorStop(1, "rgba(" + col2.join(",") + ",0.3)");
          ctx.fillStyle = grad;
          ctx.fillRect(x, H - bh, barW, bh);
          // peak
          if (val2 > peakVals[i2]) { peakVals[i2] = val2; peakSpeeds[i2] = 0.015; }
          peakVals[i2] -= peakSpeeds[i2]; if (peakVals[i2] < 0) peakVals[i2] = 0;
          peakSpeeds[i2] += 0.002;
          if (peakVals[i2] > 0.02) {
            ctx.fillStyle = "rgba(255,255,255,0.8)";
            ctx.fillRect(x, H - peakVals[i2] * H * 0.85 - 2, barW, 2);
          }
        }
        if (p.mirror) {
          var mx2 = W - x - barW;
          ctx.globalAlpha = alpha2 * 0.5;
          if (p.led) {
            for (var ly2 = 0; ly2 < 10; ly2++) {
              var lyVal2 = ly2 / 10;
              if (val2 > lyVal2) {
                ctx.beginPath();
                ctx.arc(mx2 + barW / 2, H - ly2 * (H / 10) - ledR, ledR, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } else {
            ctx.fillRect(mx2, H - bh, barW, bh);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWave(data, p, t) {
    var n = data.length;
    var mx = Math.min(n, 256);
    ctx.save();
    if (p.radial) {
      var cx = W / 2, cy = H / 2;
      var maxR = Math.min(W, H) * 0.44;
      ctx.translate(cx, cy);
      ctx.beginPath();
      for (var k = 0; k < mx; k++) {
        var idx = Math.floor(k * n / mx);
        var val = data[idx];
        var ang = (k / mx) * Math.PI * 2 - Math.PI / 2;
        var r = maxR * (0.08 + val * 0.85);
        var x = r * Math.cos(ang), y = r * Math.sin(ang);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      var col = getColor(p.grad, t, 0, 1);
      ctx.strokeStyle = "rgba(" + col.join(",") + ",0.6)";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      var pad = 3;
      var w = W - pad * 2, h = H - pad * 2;
      ctx.beginPath();
      for (var i2 = 0; i2 < mx; i2++) {
        var idx2 = Math.floor(i2 * n / mx);
        var val2 = data[idx2];
        var x2 = pad + (i2 / mx) * w;
        var y2 = pad + h * 0.5 - val2 * h * 0.5;
        if (i2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
      }
      var col = getColor(p.grad, t, 0, 1);
      ctx.strokeStyle = "rgba(" + col.join(",") + ",0.8)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  function _loadCustomModes() {
    if (_cvModesLoaded) return;
    var cv = window.CustomViz;
    if (!cv || typeof cv.getVizList !== "function") return;
    var list = cv.getVizList();
    if (!list || !list.length) return;
    _cvStartIdx = PRESETS.length;
    list.forEach(function(name) {
      PRESETS.push({
        name: name,
        customViz: name,
        bars: false,
        radial: false,
        mirror: false,
        grad: "classic",
        led: false,
        smooth: 0.5
      });
    });
    _cvModesLoaded = true;
  }

  function render() {
    rafId = null;
    if (!isRunning || !ctx || !canvasEl || document.visibilityState === "hidden") return;
    var p = PRESETS[currentIdx];
    if (p.customViz) return;
    var t = performance.now() / 1000;
    var data = getData(t);
    if (!data) {
      rafId = requestAnimationFrame(render);
      return;
    }

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // توهج خلفية ذهبي يملأ المسرح بالكامل
    var bgGrad = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, Math.max(W, H) * 0.7);
    bgGrad.addColorStop(0, "rgba(212,175,55,0.06)");
    bgGrad.addColorStop(0.5, "rgba(212,175,55,0.03)");
    bgGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // شريط سفلي متوهج
    var botGrad = ctx.createLinearGradient(0, H * 0.85, 0, H);
    botGrad.addColorStop(0, "rgba(212,175,55,0)");
    botGrad.addColorStop(1, "rgba(212,175,55,0.04)");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.85, W, H * 0.15);

    if (p.bars) {
      drawBars(data, p, t);
    } else {
      drawWave(data, p, t);
    }

    ctx.restore();
    rafId = requestAnimationFrame(render);
  }

  function _watchResize() {
    if (!canvasEl) return;
    // ResizeObserver لضمان امتلاء الحاوية
    var ro = new ResizeObserver(function() { resize(); });
    ro.observe(canvasEl.parentElement);
  }

  function _bindControls() {
    _loadCustomModes();
    var sel = document.getElementById("freqModeSelect");
    if (sel) {
      sel.innerHTML = "";
      for (var i = 0; i < PRESETS.length; i++) {
        // Insert visual separator before CV modes
        if (_cvStartIdx > 0 && i === _cvStartIdx) {
          var sep = document.createElement("option");
          sep.disabled = true;
          sep.textContent = "─── أنماط مخصصة ───";
          sel.appendChild(sep);
        }
        var o = document.createElement("option");
        o.value = i;
        o.textContent = PRESETS[i].name;
        sel.appendChild(o);
      }
      sel.value = String(currentIdx);
      sel.addEventListener("change", function (e) { applyPreset(parseInt(e.target.value)); });
    }
    var prevBtn = document.getElementById("freqPrevBtn");
    if (prevBtn) prevBtn.addEventListener("click", function () { var i = currentIdx - 1; if (i < 0) i = totalCount() - 1; applyPreset(i); });
    var nextBtn = document.getElementById("freqNextBtn");
    if (nextBtn) nextBtn.addEventListener("click", function () { var i = currentIdx + 1; if (i >= totalCount()) i = 0; applyPreset(i); });
    function isModalOrPanelOpen() {
      var sp = document.getElementById("settingsPanel");
      if (sp && sp.classList.contains("open")) return true;
      var ap = document.getElementById("azkarPanel");
      if (ap && ap.classList.contains("open")) return true;
      var ab = document.getElementById("aboutOverlay");
      if (ab && !ab.classList.contains("hidden")) return true;
      var au = document.getElementById("audioProcessorOverlay");
      if (au && !au.classList.contains("hidden")) return true;
      var rl = document.getElementById("radioStationsList");
      if (rl && rl.style.display === "flex") return true;
      return false;
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        var a = document.activeElement;
        if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
        if (isModalOrPanelOpen()) return;
        if (e.key === "ArrowLeft") { var i2 = currentIdx - 1; if (i2 < 0) i2 = totalCount() - 1; applyPreset(i2); }
        else { var i3 = currentIdx + 1; if (i3 >= totalCount()) i3 = 0; applyPreset(i3); }
      }
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      } else if (isRunning && PRESETS[currentIdx] && !PRESETS[currentIdx].customViz && !rafId) {
        render();
      }
    });
  }

  function updateUI() {
    var label = document.getElementById("freqModeLabel");
    var sel = document.getElementById("freqModeSelect");
    if (label) label.textContent = presetName(currentIdx);
    if (sel && sel.value !== String(currentIdx)) sel.value = String(currentIdx);
  }

  function applyPreset(idx) {
    if (isNaN(idx) || idx < 0) idx = 0;
    if (idx >= totalCount()) idx = totalCount() - 1;
    // Stop CustomViz when leaving a CV mode
    if (currentIdx < PRESETS.length && PRESETS[currentIdx] && PRESETS[currentIdx].customViz && window.CustomViz) {
      window.CustomViz.stop();
    }
    currentIdx = idx;
    saveIdx(idx);
    updateUI();
    // Activate CustomViz when entering a CV mode, or resume built-in render loop
    if (PRESETS[idx] && PRESETS[idx].customViz && window.CustomViz && window.CustomViz.setViz) {
      window.CustomViz.setViz(PRESETS[idx].customViz);
    } else if (isRunning && !rafId && document.visibilityState !== "hidden") {
      render();
    }
  }

  var FreqController = {
    isReady: false,
    init: function (canvasId) {
      canvasEl = document.getElementById(canvasId || "freqAnalyzerCanvas");
      if (!canvasEl) return false;
      ctx = canvasEl.getContext("2d");
      if (!ctx) return false;
      resize();
      window.addEventListener("resize", resize);
      _watchResize();
      _bindControls();
      this.isReady = true;
      isRunning = true;
      applyPreset(loadIdx());
      render();
      return true;
    },
    connectAudio: function () {
      // Self-contained: reads from window._appAnalyserData set by app.js
      if (!isRunning) { isRunning = true; }
      if (!rafId && PRESETS[currentIdx] && !PRESETS[currentIdx].customViz && document.visibilityState !== "hidden") render();
    },
    disconnectAudio: function () {},
    setPreset: function (idx) { applyPreset(parseInt(idx)); },
    prev: function () { var i = currentIdx - 1; if (i < 0) i = totalCount() - 1; applyPreset(i); },
    next: function () { var i = currentIdx + 1; if (i >= totalCount()) i = 0; applyPreset(i); },
    getCurrentIndex: function () { return currentIdx; },
    getPresetCount: function () { return totalCount(); },
    start: function () {
      if (!isRunning) { isRunning = true; }
      if (!rafId && PRESETS[currentIdx] && !PRESETS[currentIdx].customViz && document.visibilityState !== "hidden") render();
    },
    stop: function () { isRunning = false; if (rafId) { cancelAnimationFrame(rafId); rafId = null; } },
    destroy: function () { this.stop(); if (ctx && canvasEl) { ctx.clearRect(0, 0, W, H); } },
  };

  window.FreqAnalyzer = FreqController;
})();
