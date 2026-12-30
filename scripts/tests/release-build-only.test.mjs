import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
const preparationStep = workflow.split('      - name: Prepare release files\n')[1].split('\n      - name: ')[0];
const preparationScript = preparationStep.split('        run: |\n')[1]
  .split('\n').map((line) => line.replace(/^          /, '')).join('\n');

test('只构建模式读取所选分支版本且不进入 Git 与发布准备步骤', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'motrix-release-build-only-'));
  try {
    for (const version of ['2.0.8', '2.0.9', 'invalid']) {
      const output = path.join(root, `output-${version}`);
      const result = spawnSync('/bin/bash', ['-c', `
node() {
  if [ "$1" = "-p" ]; then echo 2.0.8;
  elif [ "$1" != "scripts/version/version-check.mjs" ]; then exit 91;
  fi
}
git() { echo '只构建模式不应调用 Git' >&2; exit 92; }
${preparationScript}`], {
        env: { ...process.env, BUILD_ONLY: 'true', VERSION: version, GITHUB_OUTPUT: output },
        encoding: 'utf8', timeout: 5000,
      });
      if (version === '2.0.8') {
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readFileSync(output, 'utf8'), 'version=2.0.8\ntag=v2.0.8\nmode=build-only\n');
      } else {
        assert.notEqual(result.status, 0, result.stdout);
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('只构建模式保留签名验收与产物上传并跳过全部发布副作用', () => {
  assert.ok(workflow.includes("ref: ${{ inputs.build_only && github.ref || 'main' }}"));
  assert.match(workflow, /MOTRIX_REQUIRE_FPK_SIGNATURE:\s*'1'/);
  assert.match(workflow, /--require-signature/);
  for (const name of ['Commit release files and tag', 'Create or update GitHub Release', 'Close obsolete release PR']) {
    const step = workflow.split(`      - name: ${name}\n`)[1].split('\n      - name: ')[0];
    assert.ok(step.includes('if: ${{ !inputs.build_only }}'), name);
  }
  const upload = workflow.split('      - name: Upload workflow artifacts\n')[1].split('\n      - name: ')[0];
  assert.doesNotMatch(upload, /if:/);
});
