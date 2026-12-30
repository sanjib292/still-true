/** npm run build : makes `.vercel/output`, ready for `vercel deploy --prebuilt`. It uploads nothing. */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = '.vercel/output';
const APP = `${OUT}/functions/app.func`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(APP, { recursive: true });
cpSync('web', `${OUT}/static`, { recursive: true });
cpSync('data', `${APP}/data`, { recursive: true });
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json', '--outDir', `${APP}/src`], { stdio: 'inherit' });
writeFileSync(`${APP}/package.json`, '{"type":"module"}\n');
writeFileSync(`${APP}/index.js`, "import { createHandler } from './src/node.js';\nexport default createHandler();\n");
writeFileSync(`${APP}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.js', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60 }));
const quiet = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };
writeFileSync(`${OUT}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: '/fonts/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/(.*)', headers: { ...quiet, 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" }, continue: true },
    { src: '/(api/.*|mcp)', dest: '/app' },
    { handle: 'filesystem' },
  ],
}, null, 2));
console.log(`Built ${OUT}. Nothing was uploaded.`);
