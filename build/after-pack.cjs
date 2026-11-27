// يحذف مكتبات WebGPU من نسخة Electron المُحزَّمة: سكينة لا تستخدم WebGPU،
// وهذه الملفات وحدها نحو 27 ميجابايت. (WebGL والرسم العادي لا يحتاجانها.)
const fs = require("fs");
const path = require("path");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;
  for (const name of ["dxcompiler.dll", "dxil.dll"]) {
    const file = path.join(context.appOutDir, name);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      console.log("  • removed unused WebGPU library", name);
    }
  }
};
