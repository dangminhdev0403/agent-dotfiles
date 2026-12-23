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
    const invoke = (...args) => spawnSync(process.execPath,
      [path.join(checkout, 'scripts', 'sync.mjs'), ...args], {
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
    const sepaySkill = path.join(home, '.agents/skills/sepay/SKILL.md');
    assert.ok(existsSync(sepaySkill));
    assert.ok(readFileSync(sepaySkill, 'utf8').includes('name: sepay'));
    assert.ok(existsSync(path.join(home, '.gemini/config/skills/sepay/SKILL.md')));
    assert.ok(existsSync(path.join(home, '.codex/skills/sepay/SKILL.md')));
    let result = invoke('check');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.stdout.includes('100% in sync'));
    for (const id of ['bigquery-basics', 'bigquery-ai-ml']) {
      const cfg = ['upstream', '--only', id, '--dry-run'];
      for (const runner of ['.agents', '.gemini/config']) {
        const preview = invoke(...cfg);
        assert.equal(preview.status, 0, preview.stdout + preview.stderr);
        assert.match(preview.stdout, /would run: .*--global --agent codex antigravity/);
        const skillDir = path.join(home, runner, 'skills', id);
        mkdirSync(skillDir, { recursive: true });
        writeFileSync(path.join(skillDir, 'SKILL.md'), '# Test skill');
      }
      const installed = invoke(...cfg);
      assert.equal(installed.status, 0, installed.stdout + installed.stderr);
      assert.match(installed.stdout, /already installed/);
    }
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

test('register-project stores path and rule/env metadata without env contents', () => {
  const fixture = mkdtempSync(path.join(os.tmpdir(), 'agent-dotfiles-project-'));
  const checkout = path.join(fixture, 'repo');
  const project = path.join(fixture, 'vietsage');
  const home = path.join(fixture, 'home');
  try {
    mkdirSync(checkout);
    mkdirSync(path.join(project, '.git'), { recursive: true });
    mkdirSync(path.join(project, '.agents', 'rules'), { recursive: true });
    writeFileSync(path.join(project, '.agents', 'AGENTS.md'), '# project rules');
    writeFileSync(path.join(project, '.agents', 'rules', 'zero-waste-validation.md'), '# rules');
    writeFileSync(path.join(project, '.env.local'), 'SECRET_SHOULD_NOT_BE_READ');
    for (const entry of ['scripts', 'rules', 'modes', 'skills', 'tools', 'templates', 'manifest.json']) {
      cpSync(path.join(source, entry), path.join(checkout, entry), { recursive: true });
    }
    const invoke = (...args) => spawnSync(process.execPath,
      [path.join(checkout, 'scripts', 'sync.mjs'), ...args], {
        cwd: checkout,
        env: { ...process.env, HOME: home, USERPROFILE: home },
        encoding: 'utf8', timeout: 60000, windowsHide: true,
      });
    const result = invoke('register-project', '--project', project);
    assert.equal(result.status, 0, result.stderr);
    const registry = readFileSync(path.join(home, '.local/state/agent-dotfiles/projects.json'), 'utf8');
    assert.match(registry, /zero-waste-validation\.md/);
    assert.match(registry, /\.env\.local/);
    assert.doesNotMatch(registry, /SECRET_SHOULD_NOT_BE_READ/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
