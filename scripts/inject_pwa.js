// Expo "single" web output ignores src/app/+html.tsx, so inject the
// PWA tags into dist/index.html after export (idempotent).
const fs = require("fs"), path = require("path");
const file = path.join(__dirname, "..", "dist", "index.html");
let html = fs.readFileSync(file, "utf8");
if (!html.includes('rel="manifest"')) {
  const tags = [
    '<link rel="manifest" href="/manifest.json">',
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Trackly">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    "<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}</script>",
  ].join("\n");
  html = html.replace("</head>", tags + "\n</head>");
  fs.writeFileSync(file, html);
}
console.log("PWA tags present in dist/index.html");
