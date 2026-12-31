/** Keeps the test stack running, so single tests can be repeated quickly with E2E_REUSE=1. */
import { spawn } from 'node:child_process';
import { SERVERS } from './stack.ts';

const running = SERVERS.map((s) => spawn(s.command, { cwd: s.cwd, env: s.env, shell: true, stdio: 'inherit' }));
const stop = () => running.forEach((p) => p.kill('SIGTERM'));
// Most often its port is taken by a server that already runs. Tests against that one would fail for no visible reason.
running.forEach((p, i) => p.on('exit', (code) => {
  if (!code) return;
  console.error(`${SERVERS[i]!.name} stopped. Is something else using ${SERVERS[i]!.url}?`);
  stop();
  process.exit(1);
}));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const s of SERVERS) {
  const end = Date.now() + s.timeout;
  while (!(await fetch(s.url).then((r) => r.ok, () => false))) {
    if (Date.now() > end) throw new Error(`${s.name} did not start`);
    await new Promise((r) => setTimeout(r, 300));
  }
}
console.log('Ready. Run: E2E_REUSE=1 pnpm --filter @luxora/e2e test');
