// Copia de trabajo «modo Navidad»: mismos procesos que scripts/dev.mjs pero en puertos propios (servidor 4848, web 5183)
// para no chocar con el Deutschtrainer real. Abre http://localhost:5183/?navidad=1
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url))); // funciona se lance desde donde se lance
const env = { ...process.env, PORT: '4848', DATA_DIR: './data', FORCE_COLOR: '1' };
// --adviento=2026-12-24 → el calendario de Adviento cree que es ese día (para probar puertas futuras).
const fake = process.argv.find((x) => x.startsWith('--adviento='));
if (fake) env.ADVENT_TODAY = fake.slice('--adviento='.length);
const run = (args, name) => {
  const p = spawn(process.execPath, args, { stdio: 'inherit', env });
  p.on('exit', (c) => { console.log(`[${name}] terminó (${c})`); process.exit(c ?? 0); });
  return p;
};
const server = run(['--disable-warning=ExperimentalWarning', '--watch-path=server', '--watch-path=shared', 'server/index.ts'], 'servidor');
const vite = run(['node_modules/vite/bin/vite.js', '--port', '5183', '--strictPort'], 'vite');
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.kill(); vite.kill(); process.exit(0); });
