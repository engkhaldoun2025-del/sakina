/* سكينة — واجهة لغة ومعلومات لنسخة الويب الأساسية */
(() => {
  "use strict";

  const STORAGE_KEY = "sakina-ui-language";
  const LEGACY_STORAGE_KEY = "athany-ui-language";
  const translations = {
    ar: {
      documentTitle: "سكينة — مواقيتك بهدوء",
      appBrand: "سكينة",
      brandTagline: "مواقيتك بهدوء",
      nextPrayerPrefix: "باقي على",
      languageTitle: "التبديل إلى الإنجليزية",
      aboutButton: "عن التطبيق",
      mushaf: "المصحف الشريف",
      dua: "خزينة الأدعية",
      azkar: "اللوحة الإسلامية المتكاملة",
      audio: "معالج الصوت المتقدم",
      sound: "تشغيل أو إيقاف صوت الثانية",
      fullscreen: "ملء الشاشة",
      settings: "تخصيص",
      aboutKicker: "مواقيتك بهدوء",
      aboutTitle: "عن سكينة",
      aboutDescription: "سكينة رفيق يومي هادئ يجمع مواقيت الصلاة الدقيقة، والقرآن الكريم، والإذاعات، والأذكار والأدعية في واجهة قابلة للتخصيص.",
      aboutFeature1: "مواقيت حسب الموقع",
      aboutFeature2: "قرآن وإذاعات",
      aboutFeature3: "أذكار وأدعية موثقة",
      aboutFeature4: "يعمل محلياً دون تعقيد",
      aboutSupport: "دعم سكينة عبر PayPal",
      aboutAi: "الذكاء الاصطناعي المستخدم في التطوير",
      aboutVersionLabel: "إصدار التطبيق",
      close: "إغلاق",
      refreshNow: "تحديث الآن",
      islamicPanelTitle: "اللوحة الإسلامية الشاملة",
      settingsPanelTitle: "إعدادات وتخصيص العداد",
      tabPostPrayer: "أذكار",
      tabDuas: "أدعية",
      tabTasbih: "تسبيح",
      tabEvents: "مناسبات",
      tabTracker: "متتبع",
      tabZakat: "زكاة",
      iqamahPrefix: "حان الآن وقت الصلاة. الإقامة بعد:",
      apTitle: "🎛️ معالج الصوت المتقدم",
      eqFlat: "مسطح",
      eqSpiritual: "روحاني",
      eqBassBoost: "باس قوي",
      eqVocal: "صوتي",
      eqCrystal: "كريستالي",
      eqWarm: "دافئ",
      eqMosque: "مسجد",
      reverbMixLabel: "حركة الإرتداد (Reverb)",
      reverbDecayLabel: "مدة التلاشي (Decay)",
      vizFreq: "تحليل الترددات",
      vizWave: "الموجة الصوتية",
      vizSpec: "المقطع الترددي",
      settingsLegendLocation: "الموقع والوقت",
      settingsLegendAppearance: "المظهر والسمات",
      settingsLegendAudio: "الأصوات والتنبيهات",
      settingsLegendFilters: "🎵 معالجة الصوت الروحانية",
      labelLocation: "الموقع الجغرافي",
      labelCalcMethod: "طريقة حساب الفجر والعشاء",
      labelIqamah: "وقت الإقامة (بالدقائق بعد الأذان)",
      labelGlassMode: "نمط الزجاج (داكن / مضيء)",
      labelDigitStyle: "نمط وخط الأرقام",
      labelColorTheme: "السمة اللونية الفاخرة",
      labelDigitAnim: "حركة وهالة الأرقام",
      labelBgMode: "الخلفية الفخمة المتحركة (تأثير واجهة أمامي زجاجي)",
      labelDigitSize: "حجم أرقام العداد",
      labelAdhanSound: "صوت الأذان عند دخول الوقت",
      labelTickSound: "صوت نبض الثواني",
      labelEnableSeconds: "تشغيل صوت نبض الثواني تلقائياً",
      labelUse24h: "تنسيق 24 ساعة للصلوات",
      labelSpeechPause: "إيقاف القراءة عند استمرار الكلام (مع مهلة تأكد) وإعادة التحقق من الهدوء بعد 30 ثانية",
      labelSpeechConfirm: "مهلة التأكد من وجود كلام قبل الإيقاف:",
      labelEnableFilters: "تفعيل الفلاتر الصوتية",
      labelFilterPreset: "إعداد الصوت"
    },
    en: {
      documentTitle: "Sakina — Prayer Times, Peacefully",
      appBrand: "Sakina",
      brandTagline: "Your prayer times, peacefully",
      nextPrayerPrefix: "Until",
      languageTitle: "Switch to Arabic",
      aboutButton: "About Sakina",
      mushaf: "The Holy Quran",
      dua: "Dua Treasury",
      azkar: "Islamic dashboard",
      audio: "Advanced audio processor",
      sound: "Toggle second sound",
      fullscreen: "Full screen",
      settings: "Customize",
      aboutKicker: "Your prayer times, peacefully",
      aboutTitle: "About Sakina",
      aboutDescription: "Sakina is a calm daily prayer companion that brings together accurate prayer times, the Holy Quran, live Islamic radio, adhkar and verified duas in a customizable interface.",
      aboutFeature1: "Location-based prayer times",
      aboutFeature2: "Quran & Islamic radio",
      aboutFeature3: "Adhkar & verified duas",
      aboutFeature4: "Simple local-first experience",
      aboutSupport: "Support Sakina via PayPal",
      aboutAi: "AI used in development",
      aboutVersionLabel: "App version",
      close: "Close",
      refreshNow: "Refresh now",
      islamicPanelTitle: "Comprehensive Islamic Hub",
      settingsPanelTitle: "Countdown & App Settings",
      tabPostPrayer: "Adhkar",
      tabDuas: "Duas",
      tabTasbih: "Tasbih",
      tabEvents: "Events",
      tabTracker: "Tracker",
      tabZakat: "Zakat",
      iqamahPrefix: "Prayer time has begun. Iqamah in:",
      apTitle: "🎛️ Advanced Audio Processor",
      eqFlat: "Flat",
      eqSpiritual: "Spiritual",
      eqBassBoost: "Bass Boost",
      eqVocal: "Vocal",
      eqCrystal: "Crystal",
      eqWarm: "Warm",
      eqMosque: "Mosque",
      reverbMixLabel: "Reverb Mix",
      reverbDecayLabel: "Decay Time",
      vizFreq: "Frequency",
      vizWave: "Waveform",
      vizSpec: "Spectrogram",
      settingsLegendLocation: "Location & Time",
      settingsLegendAppearance: "Appearance & Themes",
      settingsLegendAudio: "Audio & Alerts",
      settingsLegendFilters: "🎵 Spiritual Audio Processing",
      labelLocation: "Location",
      labelCalcMethod: "Calculation Method",
      labelIqamah: "Iqamah Delay (minutes after Adhan)",
      labelGlassMode: "Glass Mode (Dark / Light)",
      labelDigitStyle: "Countdown Digit Style",
      labelColorTheme: "Color Theme",
      labelDigitAnim: "Digit Animation",
      labelBgMode: "Animated Background",
      labelDigitSize: "Countdown Digit Size",
      labelAdhanSound: "Adhan Sound",
      labelTickSound: "Seconds Tick Sound",
      labelEnableSeconds: "Play seconds tick automatically",
      labelUse24h: "24-hour clock format",
      labelSpeechPause: "Auto-pause recitation on sustained speech (with confirmation) and re-check after 30s",
      labelSpeechConfirm: "Speech confirmation delay before pausing:",
      labelEnableFilters: "Enable audio filters",
      labelFilterPreset: "Audio Preset"
    }
  };

  const elementText = [
    ["appBrand", "appBrand"],
    ["nextPrayerPrefix", "nextPrayerPrefix"],
    ["aboutKicker", "aboutKicker"],
    ["aboutTitle", "aboutTitle"],
    ["aboutDescription", "aboutDescription"],
    ["aboutFeature1", "aboutFeature1"],
    ["aboutFeature2", "aboutFeature2"],
    ["aboutFeature3", "aboutFeature3"],
    ["aboutFeature4", "aboutFeature4"],
    ["aboutSupport", "aboutSupport"],
    ["aboutAi", "aboutAi"],
    ["aboutVersionLabel", "aboutVersionLabel"],
    ["refreshButton", "refreshNow"],
    ["iqamahPrefix", "iqamahPrefix"]
  ];

  const labelledButtons = {
    mushafReaderToggle: "mushaf",
    duaPageToggle: "dua",
    azkarToggle: "azkar",
    audioProcessorToggle: "audio",
    soundToggle: "sound",
    fullscreenButton: "fullscreen",
    aboutButton: "aboutButton",
    aboutSupportLink: "aboutSupport",
    aboutAiLink: "aboutAi",
    languageButton: "languageTitle"
  };

  const prayerNames = {
    "الصلاة": { ar: "الصلاة", en: "Prayer" },
    "الفجر": { ar: "الفجر", en: "Fajr" },
    "الشروق": { ar: "الشروق", en: "Sunrise" },
    "الظهر": { ar: "الظهر", en: "Dhuhr" },
    "العصر": { ar: "العصر", en: "Asr" },
    "المغرب": { ar: "المغرب", en: "Maghrib" },
    "العشاء": { ar: "العشاء", en: "Isha" }
  };

  const savedLanguage = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
  let language = savedLanguage === "en" ? "en" : "ar";

  function localizeNextPrayer() {
    const element = document.getElementById("nextPrayerName");
    if (!element) return;
    const value = element.textContent.trim();
    const match = Object.values(prayerNames).find((item) => item.ar === value || item.en === value);
    if (match && match[language] !== value) element.textContent = match[language];
  }

  function setButtonLabel(element, label) {
    if (!element) return;
    element.title = label;
    element.setAttribute("aria-label", label);
  }

  function setLabelBeforeControl(controlId, text) {
    const ctrl = document.getElementById(controlId);
    const label = ctrl && ctrl.closest("label");
    if (!label || !text) return;
    for (const node of label.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        node.textContent = "\n              " + text + "\n              ";
        return;
      }
    }
    const span = label.querySelector("span");
    if (span) span.textContent = text;
  }

  function applySettingsTranslations(copy) {
    const legends = document.querySelectorAll("#settingsPanel .settings-group > legend");
    const legendKeys = ["settingsLegendLocation", "settingsLegendAppearance", "settingsLegendAudio", "settingsLegendFilters"];
    legends.forEach((leg, i) => {
      const k = legendKeys[i];
      if (k && copy[k]) leg.textContent = copy[k];
    });
    const controlLabelMap = [
      ["locationSelector", "labelLocation"],
      ["calcMethod", "labelCalcMethod"],
      ["iqamahDuration", "labelIqamah"],
      ["glassThemeMode", "labelGlassMode"],
      ["digitStyle", "labelDigitStyle"],
      ["colorTheme", "labelColorTheme"],
      ["digitAnimation", "labelDigitAnim"],
      ["backgroundMode", "labelBgMode"],
      ["digitSize", "labelDigitSize"],
      ["adhanSound", "labelAdhanSound"],
      ["tickSound", "labelTickSound"],
      ["enableSecondsSound", "labelEnableSeconds"],
      ["use24hClock", "labelUse24h"],
      ["enableSpeechPause", "labelSpeechPause"],
      ["speechConfirmSeconds", "labelSpeechConfirm"],
      ["enableAudioFilters", "labelEnableFilters"],
      ["audioFilterPreset", "labelFilterPreset"]
    ];
    controlLabelMap.forEach(([id, key]) => setLabelBeforeControl(id, copy[key]));
  }

  function applyLanguage(nextLanguage, announce = false) {
    language = nextLanguage === "en" ? "en" : "ar";
    const copy = translations[language];
    const html = document.documentElement;
    html.lang = language;
    html.dir = language === "en" ? "ltr" : "rtl";
    html.classList.toggle("is-english", language === "en");
    document.title = copy.documentTitle;

    elementText.forEach(([id, key]) => {
      const element = document.getElementById(id);
      if (element && copy[key]) element.textContent = copy[key];
    });

    document.querySelectorAll("[data-i18n]").forEach((element) => {
      const key = element.getAttribute("data-i18n");
      if (key && copy[key]) element.textContent = copy[key];
    });

    const tabMap = {
      "post-prayer": "tabPostPrayer",
      "duas": "tabDuas",
      "tasbih": "tabTasbih",
      "events": "tabEvents",
      "tracker": "tabTracker",
      "zakat": "tabZakat"
    };
    document.querySelectorAll(".azkar-tabs .tab-btn").forEach((btn) => {
      const key = tabMap[btn.getAttribute("data-tab")];
      if (key && copy[key]) btn.textContent = copy[key];
    });
    const azkarHeader = document.querySelector("#azkarPanel .panel-header h2");
    if (azkarHeader && copy.islamicPanelTitle) azkarHeader.textContent = copy.islamicPanelTitle;
    const settingsHeader = document.querySelector("#settingsPanel .panel-header h2");
    if (settingsHeader && copy.settingsPanelTitle) settingsHeader.textContent = copy.settingsPanelTitle;
    applySettingsTranslations(copy);

    Object.entries(labelledButtons).forEach(([id, key]) => {
      setButtonLabel(document.getElementById(id), copy[key]);
    });
    setButtonLabel(document.getElementById("closeAbout"), copy.close);
    setButtonLabel(document.getElementById("closeAzkar"), copy.close);
    setButtonLabel(document.getElementById("closeSettings"), copy.close);
    setButtonLabel(document.getElementById("closeAudioProcessor"), copy.close);

    const settingsLabel = document.querySelector("#settingsButton span");
    if (settingsLabel) settingsLabel.textContent = copy.settings;

    const button = document.getElementById("languageButton");
    const visibleLabel = button && button.querySelector(".language-button-label");
    if (visibleLabel) visibleLabel.textContent = language === "ar" ? "EN" : "ع";

    localizeNextPrayer();
    localStorage.setItem(STORAGE_KEY, language);
    window.dispatchEvent(new CustomEvent("athany:languagechange", { detail: { language } }));

    if (announce && button) {
      button.classList.remove("language-changed");
      requestAnimationFrame(() => button.classList.add("language-changed"));
    }
  }

  function openAbout() {
    const overlay = document.getElementById("aboutOverlay");
    if (!overlay) return;
    overlay.classList.remove("hidden");
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    document.getElementById("closeAbout")?.focus();
  }

  function closeAbout() {
    const overlay = document.getElementById("aboutOverlay");
    if (!overlay || overlay.classList.contains("hidden")) return;
    overlay.classList.add("hidden");
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    document.getElementById("aboutButton")?.focus();
  }

  document.addEventListener("DOMContentLoaded", () => {
    applyLanguage(language);

    document.getElementById("languageButton")?.addEventListener("click", () => {
      applyLanguage(language === "ar" ? "en" : "ar", true);
    });
    document.getElementById("aboutButton")?.addEventListener("click", openAbout);
    document.getElementById("closeAbout")?.addEventListener("click", closeAbout);
    document.getElementById("aboutOverlay")?.addEventListener("click", (event) => {
      if (event.target.id === "aboutOverlay") closeAbout();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAbout();
    });
    const nextPrayer = document.getElementById("nextPrayerName");
    if (nextPrayer) {
      new MutationObserver(localizeNextPrayer).observe(nextPrayer, { childList: true, characterData: true, subtree: true });
    }
  });

  window.SakinaLanguage = {
    get current() { return language; },
    set: (nextLanguage) => applyLanguage(nextLanguage, true)
  };
})();
