// Run npm run build && node src/ui/offline/package.mjs from the project root.
// Publish just dist/offline to the dedicated offline site.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const source = name => new URL(name, import.meta.url);
const read = path => readFileSync(path, 'utf8');
const out = 'dist/offline/';
mkdirSync(out, { recursive: true });
const page = read('dist/index.html')
  .replace(/<script type="module" crossorigin src="(\/assets\/[^"]+)"><\/script>/, (_, path) =>
    '<script type="module">' + read('dist' + path).replaceAll('</script', '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+)">/g, (_, path) =>
    '<style>' + read('dist' + path) + '</style>')
  .replace(/\/assets\/[\w.-]+\.webp/g, path =>
    'data:image/webp;base64,' + readFileSync('dist' + path).toString('base64'))
  .replace('</head>', '<link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"></head>')
  .replace('<main>', () => '<main>' + read(source('status.html')));
if (page.includes('/assets/') || !page.includes('id="flightStatus"')) throw Error('Incomplete offline bundle');
const version = createHash('sha256').update(page).digest('hex').slice(0, 16);
writeFileSync(out + 'index.html', page);
writeFileSync(out + 'sw.js', read(source('sw.js')).replaceAll('VERSION', version));
copyFileSync(source('manifest.webmanifest'), out + 'manifest.webmanifest');
