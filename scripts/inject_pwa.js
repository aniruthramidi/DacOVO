// Expo "single" web output ignores src/app/+html.tsx, so inject the
// PWA tags into dist/index.html after export (idempotent).
const fs = require("fs"), path = require("path");
const file = path.join(__dirname, "..", "dist", "index.html");
let html = fs.readFileSync(file, "utf8");
if (!html.includes('rel="manifest"')) {
  const tags = [
    '<link rel="manifest" href="/manifest.json">',
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">',
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Dacovo">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    "<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}</script>",
    // Stationary dock: no rubber-band/overscroll moving fixed UI,
    // visible keyboard focus, no tap flash.
    "<style>html,body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}:focus-visible{outline:2px solid #00E5FF;outline-offset:2px}</style>",
  ].join("\n");
  html = html.replace("</head>", tags + "\n</head>");
  fs.writeFileSync(file, html);
}
console.log("PWA tags present in dist/index.html");
