import { spawn } from 'node:child_process';

const npmCli = process.env.npm_execpath;
const children = ['server', 'client'].map(workspace => spawn(process.execPath,
  [npmCli, 'run', 'dev', '--workspace', workspace], { stdio: 'inherit', env: process.env }));
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const child of children) child.on('exit', code => stop(code ?? 1));
