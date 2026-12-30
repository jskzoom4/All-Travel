// Builds the site into dist/. MAPS_KEY (optional) turns on the in-app map. --emu targets the local Firebase emulators.
import {build} from 'esbuild';
import {readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const emu = process.argv.includes('--emu'), out = process.argv.find(a => a.startsWith('--out='))?.slice(6) || 'dist', key = process.env.MAPS_KEY || '';
if (key && !/^[\w-]+$/.test(key)) throw new Error('MAPS_KEY looks wrong');
rmSync(out, {recursive: true, force: true}); mkdirSync(out);
cpSync('public', out, {recursive: true});
// One id for the page, the offline copy and version.json, so the app can tell when a newer build is out.
const h = createHash('sha256').update(key);
for (const d of ['src', 'public']) for (const f of readdirSync(d).sort()) h.update(f).update(readFileSync(d + '/' + f));
h.update(readFileSync('package-lock.json'));
const version = h.digest('hex').slice(0, 12), built = new Date().toLocaleString('sv-SE', {timeZone: 'Asia/Seoul'}).slice(0, 16);
await build({entryPoints: ['src/app.js'], bundle: true, minify: !emu, format: 'esm', target: 'es2022', outfile: out + '/app.js', legalComments: 'none',
  define: {EMU: String(emu), EMU_NOSW: 'false', VERSION: JSON.stringify(version), BUILT: JSON.stringify(built), MAPS_KEY: JSON.stringify(key)}});
const read = f => readFileSync('src/' + f, 'utf8');
writeFileSync(out + '/index.html', read('shell.html').replace('/*CSS*/', () => read('style.css')).replace('<!--BODY-->', () => read('body.html')));
const files = readdirSync(out).filter(f => f !== 'sw.js').sort();
writeFileSync(out + '/version.json', JSON.stringify({version, built}));
writeFileSync(out + '/sw.js', read('sw.js').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['/', ...files.filter(f => f !== 'index.html').map(f => '/' + f)])));
