// يبني ملف APK لأندرويد وينسخه إلى مجلد «نسخة_اندرويد» في جذر المشروع.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const APP = path.resolve(__dirname, "..");
const ANDROID = path.join(APP, "android");
const OUT = path.resolve(APP, "..", "نسخة_اندرويد");
const version = require(path.join(APP, "package.json")).version;
// node scripts/build-apk.cjs            → نسخة الإصدار (release) للاستخدام والتوزيع
// node scripts/build-apk.cjs --debug    → نسخة تطوير قابلة للفحص (للاختبار على المحاكي)
const DEBUG = process.argv.includes("--debug");
const VARIANT = DEBUG ? "debug" : "release";

function findJdk() {
  if (process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME;
  const bases = [
    "C:\\Program Files\\Microsoft",
    "C:\\Program Files\\Eclipse Adoptium",
    "C:\\Program Files\\Java",
    "C:\\Program Files\\Amazon Corretto",
    "C:\\Program Files\\Zulu",
  ];
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    const jdk = fs.readdirSync(base).filter((d) => /^jdk-21/.test(d)).sort().pop();
    if (jdk) return path.join(base, jdk);
  }
  throw new Error("JDK 21 غير موجود. ثبّته: winget install Microsoft.OpenJDK.21");
}
const sdk = process.env.ANDROID_HOME || path.join(os.homedir(), "AppData", "Local", "Android", "Sdk");
if (!fs.existsSync(sdk)) throw new Error("Android SDK غير موجود في " + sdk);
fs.writeFileSync(path.join(ANDROID, "local.properties"), "sdk.dir=" + sdk.replace(/\\/g, "\\\\") + "\n");

const jdk = findJdk();
const env = { ...process.env, JAVA_HOME: jdk, ANDROID_HOME: sdk };

// Java وcmd.exe على ويندوز لا يتعاملان جيداً مع المسارات العربية، فنبني عبر
// اختصار (junction) بمسار إنجليزي يشير إلى مجلد المشروع نفسه دون نسخ أي ملف.
let buildDir = ANDROID;
if (/[^\x00-\x7F]/.test(ANDROID)) {
  // نربط مجلد android-app كله، لأن Gradle يصل إلى ../node_modules/@capacitor
  const linkRoot = path.join(os.homedir(), "AppData", "Local", "SakinaBuild");
  const link = path.join(linkRoot, "android-app");
  fs.mkdirSync(linkRoot, { recursive: true });
  try { fs.rmSync(path.join(linkRoot, "android"), { force: true }); } catch (_) {} // اختصار قديم
  let ok = false;
  try { ok = fs.realpathSync(link) === fs.realpathSync(APP); } catch (_) {}
  if (!ok) {
    try { fs.rmSync(link, { recursive: false, force: true }); } catch (_) {}
    fs.symlinkSync(APP, link, "junction");
  }
  buildDir = path.join(link, "android");
}

// Gradle ينقل ملفات Java المجمّعة السابقة إلى مجلد مؤقت قبل إعادة التجميع، وهذا النقل يفشل
// عبر الاختصار؛ نحذفها مسبقاً (إعادة تجميع كود التطبيق تستغرق ثوانٍ).
for (const variant of ["debug", "release"]) {
  const cap = variant[0].toUpperCase() + variant.slice(1);
  fs.rmSync(path.join(ANDROID, "app", "build", "intermediates", "javac", variant), { recursive: true, force: true });
  fs.rmSync(path.join(ANDROID, "app", "build", "tmp", `compile${cap}JavaWithJavac`), { recursive: true, force: true });
  // أرشيف dex للكود نفسه: تحديثه التزايدي يفشل أحياناً عبر الاختصار (AccessDenied)
  fs.rmSync(path.join(ANDROID, "app", "build", "intermediates", "project_dex_archive", variant), { recursive: true, force: true });
}

// استعادة build.gradle لمشروع capacitor-cordova-android-plugins إن أفرغته خطوة cap sync
const cordovaGradle = path.join(buildDir, "capacitor-cordova-android-plugins", "build.gradle");
if (fs.existsSync(cordovaGradle) && fs.statSync(cordovaGradle).size === 0) {
  const appBase = path.dirname(buildDir);
  const tgz = path.join(appBase, "node_modules", "@capacitor", "cli", "assets", "capacitor-cordova-android-plugins.tar.gz");
  if (fs.existsSync(tgz)) {
    execFileSync("tar", ["-zxf", tgz, "-C", path.dirname(cordovaGradle), "build.gradle"]);
    let cg = fs.readFileSync(cordovaGradle, "utf8");
    if (!cg.includes("cordova.variables.gradle")) {
      cg = cg.replace("for (def func : cdvPluginPostBuildExtras)", 'apply from: "cordova.variables.gradle"\n\nfor (def func : cdvPluginPostBuildExtras)');
      fs.writeFileSync(cordovaGradle, cg);
    }
  }
}

execFileSync(path.join(jdk, "bin", "java.exe"), [
  "-Dfile.encoding=UTF-8",
  "-classpath", path.join(buildDir, "gradle", "wrapper", "gradle-wrapper.jar"),
  "org.gradle.wrapper.GradleWrapperMain",
  DEBUG ? "assembleDebug" : "assembleRelease", "--console=plain",
], { cwd: buildDir, env, stdio: "inherit" });

const apk = path.join(ANDROID, "app", "build", "outputs", "apk", VARIANT, `app-${VARIANT}.apk`);
fs.mkdirSync(OUT, { recursive: true });
const target = path.join(OUT, DEBUG ? `Sakina-${version}-debug.apk` : `Sakina-${version}.apk`);
fs.copyFileSync(apk, target);
console.log(`APK: ${target} (${(fs.statSync(target).size / 1048576).toFixed(1)} MB)`);
