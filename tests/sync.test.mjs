import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));

test('fresh machine installs portable rules and skills and detects drift', () => {
  const fixture = mkdtempSync(path.join(os.tmpdir(), 'agent-dotfiles-check-'));
  const checkout = path.join(fixture, 'repo');
  const home = path.join(fixture, 'home');
  try {
    mkdirSync(checkout);
    mkdirSync(path.join(home, '.claude'), { recursive: true });
    for (const entry of ['scripts', 'rules', 'modes', 'skills', 'tools', 'templates', 'manifest.json']) {
      cpSync(path.join(source, entry), path.join(checkout, entry), { recursive: true });
    }
    const invoke = (command) => spawnSync(process.execPath,
      [path.join(checkout, 'scripts', 'sync.mjs'), command], {
        cwd: checkout,
        env: { ...process.env, HOME: home, USERPROFILE: home },
        encoding: 'utf8', timeout: 60000, windowsHide: true,
      });
    const rendered = invoke('render');
    assert.equal(rendered.status, 0, rendered.stderr);
    for (const [runner, filename] of [['.codex', 'AGENTS.md'], ['.gemini/config', 'AGENTS.md'], ['.claude', 'CLAUDE.md']]) {
      const instructions = readFileSync(path.join(home, runner, filename), 'utf8');
      assert.ok(instructions.includes('Clear, Concise Communication'));
      assert.ok(instructions.includes('vietsage-camera/SKILL.md'));
      assert.ok(!instructions.includes('{{SKILLS_DIR}}'));
    }
    const mode = readFileSync(path.join(home, '.agents/skills/focused-execution/SKILL.md'), 'utf8');
    assert.ok(mode.includes('Runtime and Process Recovery'));
    for (const runner of ['.agents', '.codex', '.gemini/config']) {
      const skill = path.join(home, runner, 'skills/vietsage-camera/SKILL.md');
      assert.ok(existsSync(skill));
      assert.ok(readFileSync(skill, 'utf8').includes('one second'));
    }
    let result = invoke('check');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.stdout.includes('100% in sync'));
    writeFileSync(path.join(home, '.codex/AGENTS.md'), 'stale local instructions');
    result = invoke('check');
    assert.notEqual(result.status, 0, 'drift must fail verification');
    assert.ok(result.stdout.includes('[DRIFT]'));
    assert.equal(invoke('render').status, 0);
    assert.equal(invoke('check').status, 0);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
