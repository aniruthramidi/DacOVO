// Android App Shortcuts + iOS App Intents (Siri/Shortcuts).
// Regenerates on `expo prebuild`:
// - Android: res/xml/shortcuts.xml + manifest meta-data on MainActivity.
//   Shortcuts open trackly://shortcut?action=add|cod|more, handled by
//   src/app/shortcut.tsx (same links as PWA manifest shortcuts).
// - iOS: copies DacovoAppIntents.swift into the app target folder.
const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod } =
  require("@expo/config-plugins");

const SHORTCUTS_XML = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <shortcut android:shortcutId="add_parcel" android:enabled="true"
      android:shortcutShortLabel="Add parcel"
      android:shortcutLongLabel="Add a parcel in Dacovo">
    <intent android:action="android.intent.action.VIEW"
        android:data="trackly://shortcut?action=add" />
    <categories android:name="android.shortcut.conversation" />
  </shortcut>
  <shortcut android:shortcutId="cod_due" android:enabled="true"
      android:shortcutShortLabel="COD due"
      android:shortcutLongLabel="Check cash on delivery due">
    <intent android:action="android.intent.action.VIEW"
        android:data="trackly://shortcut?action=cod" />
    <categories android:name="android.shortcut.conversation" />
  </shortcut>
  <shortcut android:shortcutId="more_tools" android:enabled="true"
      android:shortcutShortLabel="More tools"
      android:shortcutLongLabel="Open Dacovo More tools">
    <intent android:action="android.intent.action.VIEW"
        android:data="trackly://shortcut?action=more" />
    <categories android:name="android.shortcut.conversation" />
  </shortcut>
</shortcuts>
`;

function withAndroidShortcuts(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    const activity = app?.activity?.find((a) =>
      (a.$?.["android:name"] ?? "").includes("MainActivity"));
    if (activity) {
      activity["meta-data"] = activity["meta-data"] ?? [];
      const exists = activity["meta-data"].some((m) =>
        m.$?.["android:name"] === "android.app.shortcuts");
      if (!exists) {
        activity["meta-data"].push({ $: {
          "android:name": "android.app.shortcuts",
          "android:resource": "@xml/shortcuts",
        } });
      }
    }
    return cfg;
  });
  return withDangerousMod(config, ["android", async (cfg) => {
    const xmlDir = path.join(cfg.modRequest.platformProjectRoot,
      "app", "src", "main", "res", "xml");
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.writeFileSync(path.join(xmlDir, "shortcuts.xml"), SHORTCUTS_XML);
    return cfg;
  }]);
}

function withIosIntents(config) {
  return withDangerousMod(config, ["ios", async (cfg) => {
    const src = path.join(cfg.modRequest.projectRoot,
      "plugins", "shortcuts", "DacovoAppIntents.swift");
    if (!fs.existsSync(src)) return cfg;
    const root = cfg.modRequest.platformProjectRoot;
    const appDir = fs.readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(root, e.name))
      .find((dir) => fs.existsSync(path.join(dir, "AppDelegate.swift")));
    if (appDir) {
      fs.copyFileSync(src, path.join(appDir, "DacovoAppIntents.swift"));
    }
    return cfg;
  }]);
}

module.exports = function withShortcuts(config) {
  return withIosIntents(withAndroidShortcuts(config));
};
