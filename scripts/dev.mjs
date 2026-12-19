import { spawn, spawnSync } from 'node:child_process';

const cmds = [
  ['node_modules/tsx/dist/cli.mjs', 'watch', 'backend/src/index.ts'],
  ['node_modules/vite/bin/vite.js', `--port=${process.env.WEB_PORT || 3000}`, '--host=0.0.0.0'],
];
const procs = cmds.map((args) => spawn(process.execPath, args, { stdio: 'inherit' }));

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode !== null || !p.pid) continue;
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      p.kill();
    }
  }
}
procs.forEach((p) => p.on('exit', (code) => { stop(); process.exit(code ?? 0); }));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { stop(); process.exit(0); });
