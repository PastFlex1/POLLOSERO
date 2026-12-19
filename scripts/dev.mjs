import { spawn } from 'node:child_process';

const procs = ['dev:api', 'dev:web'].map((s) =>
  spawn(`npm run ${s}`, { stdio: 'inherit', shell: true }),
);
const stop = () => procs.forEach((p) => p.kill());
procs.forEach((p) => p.on('exit', (code) => { stop(); process.exit(code ?? 0); }));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
