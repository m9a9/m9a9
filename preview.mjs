// Builds preview/index.html from README.md (light and dark, at GitHub's README width) and serves it.
// Usage: node preview.mjs            build and serve on http://localhost:4173
//        node preview.mjs --build    build only
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';

const root = new URL('.', import.meta.url);
const readme = await readFile(new URL('README.md', root), 'utf8');

async function themed(theme) {
  const names = [...readme.matchAll(/srcset="profile\/cards\/(.+?)-dark\.svg"/g)].map((m) => m[1]);
  let html = readme.replace(/<!--.*?-->/s, '')
    .replace(/<picture><source[^>]*><img src="profile\/cards\/(.+?)-light\.svg"([^>]*)><\/picture>/g, `<img src="@@$1"$2>`);
  for (const name of names) {
    const svg = await readFile(new URL(`profile/cards/${name}-${theme}.svg`, root));
    html = html.replaceAll(`"@@${name}"`, `"data:image/svg+xml;base64,${svg.toString('base64')}"`);
  }
  return html.replaceAll('<a href=', '<a target="_blank" rel="noopener" href=');
}

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile README preview</title>
<meta name="claude:search" content="Preview of animated neon-sign cards for a GitHub profile README, shown at README width. Switch between dark and light themes.">
<style>
body{margin:0;font:14px system-ui,sans-serif;background:#0d1117;color:#e6edf3}
body.light{background:#fff;color:#1f2328}
nav{position:sticky;top:0;display:flex;gap:8px;justify-content:center;padding:10px;background:inherit;z-index:1}
button{font:inherit;padding:6px 16px;border-radius:6px;border:1px solid #8888;background:none;color:inherit;cursor:pointer}
button[aria-pressed=true]{background:#d4006e;border-color:#d4006e;color:#fff}
main{max-width:846px;margin:0 auto;padding:8px 12px 40px}
main p{margin:0 0 16px}
img{max-width:100%;height:auto;vertical-align:top}
.light #dark,body:not(.light) #light{display:none}
</style></head><body>
<nav><button id="bd" aria-pressed="true">Dark</button><button id="bl" aria-pressed="false">Light</button></nav>
<main id="dark">${await themed('dark')}</main>
<main id="light">${await themed('light')}</main>
<script>
const set = (light) => {
  document.body.classList.toggle('light', light);
  bl.setAttribute('aria-pressed', light); bd.setAttribute('aria-pressed', !light);
};
bd.onclick = () => set(false); bl.onclick = () => set(true);
if (location.hash === '#light') set(true);
</script></body></html>
`;

await mkdir(new URL('preview/', root), { recursive: true });
await writeFile(new URL('preview/index.html', root), page);
console.log(`Built preview/index.html (${(page.length / 1e6).toFixed(2)} MB).`);

if (!process.argv.includes('--build')) {
  createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page); })
    .listen(4173, '127.0.0.1', () => console.log('Preview: http://localhost:4173'));
}
