// Android SMS/WhatsApp auto-import (opt-in NotificationListenerService).
// Regenerates on `expo prebuild`: copies the Kotlin sources from
// plugins/autoimport/ into the app, registers the listener service in
// AndroidManifest.xml, and adds AutoImportPackage to MainApplication.
// The listener is off by default and only queues delivery-looking
// notifications from SMS/WhatsApp packages; see DeliveryNotificationListener.kt.
const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod } = require("@expo/config-plugins");

const SERVICE_NAME =
  "com.aniruthreddy.trackly.autoimport.DeliveryNotificationListener";
const KOTLIN_FILES = [
  "AutoImportStore.kt",
  "DeliveryNotificationListener.kt",
  "AutoImportModule.kt",
  "AutoImportPackage.kt",
];

function withListenerService(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;
    app.service = app.service ?? [];
    const exists = app.service.some(
      (s) => s.$?.["android:name"] === SERVICE_NAME ||
        s.$?.["android:name"] === ".autoimport.DeliveryNotificationListener");
    if (!exists) {
      app.service.push({
        $: {
          "android:name": SERVICE_NAME,
          "android:label": "Dacovo delivery auto-import",
          "android:exported": "true",
          "android:permission":
            "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
        },
        "intent-filter": [{
          action: [{
            $: {
              "android:name":
                "android.service.notification.NotificationListenerService",
            },
          }],
        }],
      });
    }
    return cfg;
  });
}

function withKotlinSources(config) {
  return withDangerousMod(config, ["android", async (cfg) => {
    const projectRoot = cfg.modRequest.projectRoot;
    const srcDir = path.join(projectRoot, "plugins", "autoimport");
    const javaRoot = path.join(cfg.modRequest.platformProjectRoot,
      "app", "src", "main", "java");
    // Package path follows the app package (com.aniruthreddy.trackly).
    const pkg = cfg.android?.package ?? "com.aniruthreddy.trackly";
    const destDir = path.join(javaRoot, ...pkg.split("."), "autoimport");
    fs.mkdirSync(destDir, { recursive: true });
    for (const file of KOTLIN_FILES) {
      fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
    }
    // Register the package in MainApplication (idempotent).
    const mainAppPath = path.join(javaRoot, ...pkg.split("."),
      "MainApplication.kt");
    if (fs.existsSync(mainAppPath)) {
      let main = fs.readFileSync(mainAppPath, "utf8");
      const importLine =
        `import ${pkg}.autoimport.AutoImportPackage`;
      if (!main.includes(importLine)) {
        main = main.replace(
          /^(package .+\n)/, `$1\n${importLine}\n`);
      }
      if (!main.includes("add(AutoImportPackage())")) {
        main = main.replace(
          /PackageList\(this\)\.packages\.apply \{/,
          "PackageList(this).packages.apply {\n          add(AutoImportPackage())");
      }
      fs.writeFileSync(mainAppPath, main);
    }
    return cfg;
  }]);
}

module.exports = function withAutoImport(config) {
  return withKotlinSources(withListenerService(config));
};
