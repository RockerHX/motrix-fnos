#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

const startedAt = performance.now();
run('pnpm', ['run', 'verify', '--reuse']);
const buildArgs = ['scripts/build/build-fpk-all.mjs', '--reuse-web-dist'];
for (const option of ['--key', '--cert']) forwardOption(buildArgs, option);
if (process.argv.includes('--require-signature')) buildArgs.push('--require-signature');
run('node', buildArgs);
run('pnpm', ['run', 'verify:fpk'], process.argv.includes('--require-signature')
  ? { ...process.env, MOTRIX_REQUIRE_FPK_SIGNATURE: '1' }
  : process.env);

console.log(`\n本地完整验证与双架构 FPK 构建通过，总耗时 ${formatDuration(performance.now() - startedAt)}。`);

function forwardOption(args, name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`缺少 ${name} 参数值`);
    process.exit(1);
  }
  args.push(name, value);
}

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function formatDuration(milliseconds) {
  return `${(milliseconds / 1000).toFixed(2)}s`;
}
