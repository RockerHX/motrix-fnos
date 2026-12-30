import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseManifest } from '../lib/script-utils.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const packageVersion = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
const packageTargets = [
  { platform: 'x86', machine: /x86-64/ },
  { platform: 'arm', machine: /aarch64/ },
];

test('双架构 FPK 解包后保留完整运行内容且不携带运行态残留', (t) => {
  const artifacts = packageTargets.map(({ platform, machine }) => ({
    platform,
    machine,
    file: path.join(repoRoot, 'packaging', 'fnos', 'dist', `motrix_${packageVersion}_${platform}.fpk`),
  }));
  const existingArtifacts = artifacts.filter(({ file }) => existsSync(file));

  if (existingArtifacts.length === 0) {
    if (process.env.MOTRIX_REQUIRE_FPK_ARTIFACTS === '1') {
      assert.fail('未发现需要验收的双架构 FPK');
    }
    t.skip('未发现已构建的双架构 FPK，跳过解包验收');
    return;
  }

  assert.equal(existingArtifacts.length, artifacts.length, 'x86 与 ARM FPK 必须成对生成');
  const extractionRoot = mkdtempSync(path.join(os.tmpdir(), 'motrix-fpk-artifact-'));

  try {
    for (const artifact of artifacts) {
      validateArtifact(artifact, extractionRoot);
    }
  } finally {
    rmSync(extractionRoot, { recursive: true, force: true });
  }
});

function validateArtifact({ file, platform, machine }, extractionRoot) {
  const packageRoot = path.join(extractionRoot, platform);
  mkdirSync(packageRoot, { recursive: true });
  execFileSync('tar', ['-xzf', file, '-C', packageRoot]);

  if (process.env.MOTRIX_REQUIRE_FPK_SIGNATURE === '1') {
    for (const relativePath of [
      'META-INF/signature.json',
      'META-INF/checksums.json',
      'META-INF/developer.crt',
    ]) {
      assertRegularFile(packageRoot, relativePath);
    }
    const checksums = JSON.parse(readFileSync(path.join(packageRoot, 'META-INF/checksums.json'), 'utf8'));
    assert.equal(checksums.version, 1);
    assert.equal(checksums.hash, 'sha256');
    const files = [];
    const collectFiles = (directory, prefix = '') => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const relative = prefix + entry.name;
        if (relative === 'META-INF') continue;
        assert.ok(entry.isDirectory() || entry.isFile(), `不允许链接或特殊文件：${relative}`);
        if (entry.isDirectory()) collectFiles(path.join(directory, entry.name), relative + '/');
        else files.push(relative);
      }
    };
    collectFiles(packageRoot);
    assert.deepEqual(checksums.files.map((entry) => entry.path).sort(), files.sort(), '签名清单必须覆盖最终包的全部文件，不能签名后追加内容');
    for (const entry of checksums.files) {
      assert.equal(createHash('sha256').update(readFileSync(path.join(packageRoot, entry.path))).digest('hex'), entry.sha256, `签名后文件内容变化：${entry.path}`);
    }
  }

  for (const relativePath of [
    'manifest',
    'app.tgz',
    'config/resource',
    'config/privilege',
    'config/MotrixFNOS.sc',
    'cmd/common.sh',
    'cmd/start',
    'cmd/stop',
    'cmd/status',
    'cmd/upgrade_init',
    'cmd/upgrade_callback',
    'wizard/upgrade',
    'i18n/en',
    'i18n/en-US',
    'i18n/zh-CN',
  ]) {
    assertRegularFile(packageRoot, relativePath);
  }

  const manifest = parseManifest(readFileSync(path.join(packageRoot, 'manifest'), 'utf8'));
  assert.equal(manifest.appname, 'motrix');
  assert.equal(manifest.version, packageVersion);
  assert.equal(manifest.platform, platform);
  assert.equal(manifest.service_port, '17080');
  assert.equal(manifest.micro_app, 'true');
  assert.equal(manifest.os_min_version, '1.2.0401');
  const resource = JSON.parse(readFileSync(path.join(packageRoot, 'config/resource'), 'utf8'));
  assert.equal(resource['port-config']?.['protocol-file'], 'config/MotrixFNOS.sc');
  assert.deepEqual(resource['api-scope'], ['trim.file.sharedAccess', 'trim.file.path']);
  const portConfig = readFileSync(path.join(packageRoot, 'config/MotrixFNOS.sc'), 'utf8');
  assert.match(portConfig, /src\.ports="17080\/tcp,17082\/tcp"/);
  assert.match(portConfig, /dst\.ports="17080\/tcp,17082\/tcp"/);
  assert.doesNotMatch(portConfig, /17081/);

  const appRoot = path.join(packageRoot, 'app');
  mkdirSync(appRoot, { recursive: true });
  execFileSync('tar', ['-xzf', path.join(packageRoot, 'app.tgz'), '-C', appRoot]);

  for (const relativePath of [
    'bin/motrix-fnos-server',
    'bin/aria2-next',
    'config/resource',
    'config/privilege',
    'ui/config',
    'ui/dist/index.html',
  ]) {
    assertRegularFile(appRoot, relativePath);
  }

  const serverBinary = path.join(appRoot, 'bin/motrix-fnos-server');
  const aria2Binary = path.join(appRoot, 'bin/aria2-next');
  assertExecutable(serverBinary);
  assertExecutable(aria2Binary);
  assert.match(execFileSync('file', [serverBinary], { encoding: 'utf8' }), machine);
  assert.match(execFileSync('file', [aria2Binary], { encoding: 'utf8' }), machine);
  assert.equal(existsSync(path.join(appRoot, 'bin/engine-generation')), false);

  const upgradeInit = readFileSync(path.join(packageRoot, 'cmd/upgrade_init'), 'utf8');
  const upgradeCallback = readFileSync(path.join(packageRoot, 'cmd/upgrade_callback'), 'utf8');
  for (const script of [upgradeInit, upgradeCallback]) {
    assert.match(script, /ensure_uninstall_processes_stopped/);
    assert.doesNotMatch(script, /upgrade-checker|engine-upgrade-/);
  }
  assert.equal(existsSync(path.join(packageRoot, 'cmd/upgrade-checker')), false);
  const wizard = JSON.parse(readFileSync(path.join(packageRoot, 'wizard/upgrade'), 'utf8'));
  assert.match(JSON.stringify(wizard), /\$\{wizard\.upgrade_compatibility_help\}/);
  for (const locale of ['en', 'en-US', 'zh-CN']) {
    assert.equal(
      readFileSync(path.join(packageRoot, 'i18n', locale), 'utf8'),
      readFileSync(path.join(repoRoot, 'packaging/fnos/i18n', locale), 'utf8'),
      `FPK 中的 ${locale} 向导字典必须与源码一致`,
    );
  }

  const uiConfig = JSON.parse(readFileSync(path.join(appRoot, 'ui/config'), 'utf8'));
  assert.equal(uiConfig['.url']?.['motrix.Application']?.port, '17080');
  assert.deepEqual(readdirSync(path.join(appRoot, 'data')), [], 'app/data 不得携带运行时残留');
  assertFrontendContainsNoFnosApiSecrets(path.join(appRoot, 'ui/dist'));
}

function assertFrontendContainsNoFnosApiSecrets(root) {
  const forbidden = ['TRIM_API_TOKEN', 'trim_open_gateway_apiscope.socket', 'Authorization: Bearer'];
  const pending = [root];
  while (pending.length > 0) {
    const directory = pending.pop();
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(target);
      } else if (entry.isFile()) {
        const content = readFileSync(target);
        for (const value of forbidden) {
          assert.equal(content.includes(Buffer.from(value)), false, `Web 产物包含敏感字符串：${value}`);
        }
      }
    }
  }
}

function assertRegularFile(root, relativePath) {
  const target = path.join(root, relativePath);
  assert.equal(existsSync(target), true, `FPK 缺少 ${relativePath}`);
  assert.equal(statSync(target).isFile(), true, `FPK 路径不是文件：${relativePath}`);
}

function assertExecutable(file) {
  assert.notEqual(statSync(file).mode & 0o111, 0, `文件不可执行：${file}`);
}
