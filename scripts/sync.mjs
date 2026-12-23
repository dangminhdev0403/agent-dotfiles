#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, "..");
const HOME = os.homedir();
const IS_WIN = process.platform === "win32";
const STATE_DIR = path.join(HOME, ".local", "state", "agent-dotfiles");
const BIN_DIR = path.join(HOME, ".local", "bin");
const POINTER_FILE = path.join(HOME, ".agent-dotfiles.json");
const AUTOPULL_LOG = path.join(STATE_DIR, "autopull.log");
const AUTOPULL_LOCK = path.join(STATE_DIR, "autopull.lock");
const PROJECT_REGISTRY = path.join(STATE_DIR, "projects.json");
const WIN_TASK_NAME = "AgentDotfilesAutoPull";

const MANIFEST_PATH = path.join(REPO_DIR, "manifest.json");
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));

function toPosix(p) {
  return p.replace(/\\/g, "/");
}

function getVars() {
  const homePosix = toPosix(HOME);
  const repoPosix = toPosix(REPO_DIR);
  const agentsDir = `${homePosix}/.agents`;
  const skillsDir = `${agentsDir}/skills`;
  return {
    HOME: homePosix,
    REPO_DIR: repoPosix,
    AGENTS_DIR: agentsDir,
    SKILLS_DIR: skillsDir,
    OS: process.platform,
  };
}

function resolveTemplate(text, extra = {}) {
  const vars = { ...getVars(), ...extra };
  return text.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : match,
  );
}

function resolvePath(templatePath) {
  return path.resolve(resolveTemplate(templatePath));
}

function runCmd(command, args, opts = {}) {
  const result = spawnSync(command, args, {
    cwd: opts.cwd ?? REPO_DIR,
    encoding: "utf8",
    stdio: opts.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    shell: opts.shell ?? false,
  });
  return result;
}

function runShell(cmdLine, opts = {}) {
  if (IS_WIN) {
    return spawnSync("cmd.exe", ["/d", "/s", "/c", cmdLine], {
      cwd: opts.cwd ?? REPO_DIR,
      encoding: "utf8",
      stdio: opts.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    });
  }
  return spawnSync("sh", ["-c", cmdLine], {
    cwd: opts.cwd ?? REPO_DIR,
    encoding: "utf8",
    stdio: opts.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
}

function commandExists(cmd) {
  const probe = IS_WIN
    ? spawnSync("where", [cmd], { encoding: "utf8", stdio: "ignore" })
    : spawnSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8", stdio: "ignore" });
  return probe.status === 0;
}

function readTextNormalized(filePath) {
  return readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
}

function writeIfChanged(filePath, content, dryRun = false) {
  const normalized = content.replace(/\r\n/g, "\n");
  if (existsSync(filePath)) {
    const current = readTextNormalized(filePath);
    if (current === normalized) {
      return { changed: false, path: filePath };
    }
  }
  if (!dryRun) {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, normalized, "utf8");
  }
  return { changed: true, path: filePath };
}

function ensureDirLinkOrCopy(sourceDir, targetPath, dryRun = false) {
  const resolvedSource = path.resolve(sourceDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedSource.toLowerCase() === resolvedTarget.toLowerCase()) {
    return { action: "same", target: resolvedTarget };
  }

  let existingStat = null;
  try {
    existingStat = lstatSync(resolvedTarget);
  } catch {
    existingStat = null;
  }

  if (existingStat?.isSymbolicLink()) {
    try {
      const currentTarget = path.resolve(path.dirname(resolvedTarget), readlinkSync(resolvedTarget));
      if (currentTarget.toLowerCase() === resolvedSource.toLowerCase()) {
        return { action: "unchanged-link", target: resolvedTarget };
      }
    } catch {
      // Broken symlink; recreate below.
    }
    if (!dryRun) {
      rmSync(resolvedTarget, { recursive: true, force: true });
    }
  } else if (existingStat) {
    if (!dryRun) {
      rmSync(resolvedTarget, { recursive: true, force: true });
    }
  }

  if (dryRun) {
    return { action: "would-link", target: resolvedTarget };
  }

  mkdirSync(path.dirname(resolvedTarget), { recursive: true });
  try {
    symlinkSync(resolvedSource, resolvedTarget, IS_WIN ? "junction" : "dir");
    return { action: "linked", target: resolvedTarget };
  } catch {
    cpSync(resolvedSource, resolvedTarget, { recursive: true, force: true });
    return { action: "copied-fallback", target: resolvedTarget };
  }
}

function copyDirClean(sourceDir, targetDir, preserveDirs = [], dryRun = false) {
  if (!dryRun) {
    mkdirSync(targetDir, { recursive: true });
  }
  const preserveSet = new Set(preserveDirs.map((d) => d.toLowerCase()));
  const srcEntries = readdirSync(sourceDir, { withFileTypes: true });
  const srcNames = new Set(srcEntries.map((e) => e.name.toLowerCase()));
  let changed = 0;

  if (existsSync(targetDir)) {
    for (const existing of readdirSync(targetDir, { withFileTypes: true })) {
      const lower = existing.name.toLowerCase();
      if (preserveSet.has(lower)) continue;
      if (!srcNames.has(lower)) {
        changed++;
        if (!dryRun) {
          rmSync(path.join(targetDir, existing.name), { recursive: true, force: true });
        }
      }
    }
  }

  for (const entry of srcEntries) {
    const srcPath = path.join(sourceDir, entry.name);
    const dstPath = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      changed += copyDirClean(srcPath, dstPath, [], dryRun);
    } else if (entry.isFile()) {
      const srcBuf = readFileSync(srcPath);
      let same = false;
      if (existsSync(dstPath) && lstatSync(dstPath).isFile()) {
        const dstBuf = readFileSync(dstPath);
        same = srcBuf.equals(dstBuf);
      }
      if (!same) {
        changed++;
        if (!dryRun) {
          mkdirSync(path.dirname(dstPath), { recursive: true });
          copyFileSync(srcPath, dstPath);
        }
      }
    }
  }
  return changed;
}

function buildGlobalAgentsContent() {
  const rulesDir = path.join(REPO_DIR, manifest.generated.globalAgents.rulesDir);
  const templatePath = path.join(REPO_DIR, manifest.generated.globalAgents.template);
  const ruleFiles = readdirSync(rulesDir)
    .filter((f) => f.endsWith(".md"))
    .sort((a, b) => a.localeCompare(b));

  const rulesBody = ruleFiles
    .map((file) => resolveTemplate(readTextNormalized(path.join(rulesDir, file))).trim())
    .join("\n\n");

  const template = readTextNormalized(templatePath);
  return resolveTemplate(template, { RULES_CONTENT: rulesBody }).trimEnd() + "\n";
}

function mergeManagedBlock(existingText, generatedBody) {
  const begin = "<!-- BEGIN agent-dotfiles -->";
  const end = "<!-- END agent-dotfiles -->";
  const wrapped = `${begin}\n${generatedBody.trim()}\n${end}\n`;
  const startIdx = existingText.indexOf(begin);
  const endIdx = existingText.indexOf(end);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingText.slice(0, startIdx).trimEnd();
    const after = existingText.slice(endIdx + end.length).trimStart();
    return [before, wrapped.trim(), after].filter(Boolean).join("\n\n") + "\n";
  }
  const trimmed = existingText.trim();
  return trimmed ? `${trimmed}\n\n${wrapped}` : wrapped;
}

function buildFocusedExecutionFiles() {
  const sources = manifest.generated.modes.sources;
  const codeMode = resolveTemplate(readTextNormalized(path.join(REPO_DIR, sources.codeMode))).trim();
  const testMode = resolveTemplate(readTextNormalized(path.join(REPO_DIR, sources.testMode))).trim();
  const strictAudit = resolveTemplate(readTextNormalized(path.join(REPO_DIR, sources.strictAuditMode))).trim();
  const dbFirst = resolveTemplate(readTextNormalized(path.join(REPO_DIR, sources.databaseFirst))).trim();
  const auditRemediation = resolveTemplate(readTextNormalized(path.join(REPO_DIR, sources.auditRemediation))).trim();

  const skillMd = `---
name: focused-execution
description: Shared execution profiles for CODE MODE, TEST MODE, SIÊU RÀ SOÁT (STRICT AUDIT MODE), parallel execution, and database-first end-to-end optimization. Auto-generated by agent-dotfiles.
---

<!--
  AUTO-GENERATED by agent-dotfiles (${toPosix(REPO_DIR)}/modes/)
  DO NOT EDIT THIS FILE DIRECTLY.
  Edit modes/*.md in agent-dotfiles and run: agent-dotfiles push -m "..."
-->

# Focused Execution Profiles

${codeMode}

---

${testMode}

---

${strictAudit}

---

${dbFirst}
`;

  return {
    "SKILL.md": skillMd,
    "references/test-mode.md": `<!-- AUTO-GENERATED by agent-dotfiles -->\n\n${testMode}\n`,
    "references/strict-audit-mode.md": `<!-- AUTO-GENERATED by agent-dotfiles -->\n\n${strictAudit}\n`,
    "references/database-first.md": `<!-- AUTO-GENERATED by agent-dotfiles -->\n\n${dbFirst}\n`,
    "references/audit-remediation.md": `<!-- AUTO-GENERATED by agent-dotfiles -->\n\n${auditRemediation}\n`,
  };
}

function writeBinWrapper(binName, scriptAbsolutePath, dryRun = false) {
  if (IS_WIN) {
    const cmdPath = path.join(BIN_DIR, `${binName}.cmd`);
    const content = `@echo off\r\nnode "${scriptAbsolutePath}" %*\r\n`;
    return writeIfChanged(cmdPath, content, dryRun);
  }
  const shPath = path.join(BIN_DIR, binName);
  const content = `#!/usr/bin/env sh\nexec node "${scriptAbsolutePath}" "$@"\n`;
  const res = writeIfChanged(shPath, content, dryRun);
  if (!dryRun && existsSync(shPath)) {
    chmodSync(shPath, 0o755);
  }
  return res;
}

function getRunnerSkillsDir(runnerId) {
  const runner = manifest.runners[runnerId];
  if (!runner?.skillsDir) return null;
  if (runner.optional && !existsSync(resolvePath(runner.configDir))) {
    return null;
  }
  return resolvePath(runner.skillsDir);
}

function renderAll({ dryRun = false, quiet = false } = {}) {
  const summary = {
    globalAgents: [],
    generatedModes: [],
    localSkills: [],
    localTools: [],
    cliWrappers: [],
    externalApps: [],
  };

  // 1. Global AGENTS.md / CLAUDE.md
  const agentsContent = buildGlobalAgentsContent();
  for (const runnerId of manifest.generated.globalAgents.targets) {
    const runner = manifest.runners[runnerId];
    if (!runner?.agentsFile) continue;
    const configDir = resolvePath(runner.configDir);
    if (runner.optional && !existsSync(configDir)) continue;
    const targetFile = resolvePath(runner.agentsFile);

    let nextContent = agentsContent;
    if (runnerId === "claude" && existsSync(targetFile)) {
      nextContent = mergeManagedBlock(readTextNormalized(targetFile), agentsContent);
    } else if (runnerId === "claude") {
      nextContent = mergeManagedBlock("", agentsContent);
    }

    const res = writeIfChanged(targetFile, nextContent, dryRun);
    summary.globalAgents.push({ runner: runnerId, ...res });
  }

  // 2. Generated Modes -> ~/.agents/skills/focused-execution + links
  const modeSkillId = manifest.generated.modes.skillId;
  const sharedSkillsDir = resolvePath(manifest.runners.shared.skillsDir);
  const modeSkillRoot = path.join(sharedSkillsDir, modeSkillId);
  const modeFiles = buildFocusedExecutionFiles();
  let modeChangedCount = 0;
  for (const [relPath, content] of Object.entries(modeFiles)) {
    const res = writeIfChanged(path.join(modeSkillRoot, relPath), content, dryRun);
    if (res.changed) modeChangedCount++;
  }
  summary.generatedModes.push({ id: modeSkillId, dir: modeSkillRoot, filesChanged: modeChangedCount });

  for (const runnerId of manifest.generated.modes.targets) {
    if (runnerId === "shared") continue;
    const targetSkillsDir = getRunnerSkillsDir(runnerId);
    if (!targetSkillsDir) continue;
    const linkRes = ensureDirLinkOrCopy(modeSkillRoot, path.join(targetSkillsDir, modeSkillId), dryRun);
    summary.generatedModes.push({ id: modeSkillId, runner: runnerId, ...linkRes });
  }

  // 3. Local Custom Skills -> ~/.agents/skills/<id> + links
  for (const skill of manifest.local.skills) {
    const srcDir = path.join(REPO_DIR, skill.source);
    const canonicalDir = path.join(sharedSkillsDir, skill.id);
    const changedFiles = copyDirClean(srcDir, canonicalDir, [], dryRun);
    summary.localSkills.push({ id: skill.id, dir: canonicalDir, filesChanged: changedFiles });

    for (const runnerId of skill.targets) {
      if (runnerId === "shared") continue;
      const targetSkillsDir = getRunnerSkillsDir(runnerId);
      if (!targetSkillsDir) continue;
      const linkRes = ensureDirLinkOrCopy(canonicalDir, path.join(targetSkillsDir, skill.id), dryRun);
      summary.localSkills.push({ id: skill.id, runner: runnerId, ...linkRes });
    }
  }

  // 4. Local Custom Tools (e.g., local-ci-preflight)
  for (const tool of manifest.local.tools) {
    const srcDir = path.join(REPO_DIR, tool.source);
    const installDir = resolvePath(tool.installDir);
    const changedFiles = copyDirClean(srcDir, installDir, tool.preserveDirs ?? [], dryRun);
    const binRes = writeBinWrapper(tool.binName, path.join(installDir, tool.entry), dryRun);
    summary.localTools.push({
      id: tool.id,
      installDir,
      filesChanged: changedFiles,
      binChanged: binRes.changed,
      binPath: binRes.path,
    });
  }

  // 5. agent-dotfiles CLI wrapper & machine pointer
  const selfBin = writeBinWrapper("agent-dotfiles", __filename, dryRun);
  summary.cliWrappers.push(selfBin);

  const pointerPayload =
    JSON.stringify(
      {
        repoDir: REPO_DIR,
        repository: manifest.repository,
        branch: manifest.branch,
        platform: process.platform,
      },
      null,
      2,
    ) + "\n";
  writeIfChanged(POINTER_FILE, pointerPayload, dryRun);

  // 6. External Apps (preserve hooks, ensure skill links if installed)
  for (const app of manifest.externalApps ?? []) {
    const present = existsSync(resolvePath(app.detectPath));
    const appReport = { id: app.id, present, links: [] };
    if (present) {
      for (const link of app.linkSkills ?? []) {
        const src = resolvePath(link.source);
        if (!existsSync(src)) continue;
        for (const runnerId of link.targetRunners ?? []) {
          const targetSkillsDir = getRunnerSkillsDir(runnerId);
          if (!targetSkillsDir) continue;
          const res = ensureDirLinkOrCopy(src, path.join(targetSkillsDir, link.name), dryRun);
          appReport.links.push({ name: link.name, runner: runnerId, ...res });
        }
      }
    }
    summary.externalApps.push(appReport);
  }

  if (!quiet) {
    console.log(dryRun ? "[DRY-RUN] Render preview:" : "Render complete:");
    for (const item of summary.globalAgents) {
      console.log(`  [GENERATED] ${item.runner} AGENTS -> ${item.changed ? "updated" : "up-to-date"} (${item.path})`);
    }
    const modeRoot = summary.generatedModes[0];
    console.log(
      `  [GENERATED] ${modeRoot.id} (CODE MODE, TEST MODE, SIÊU RÀ SOÁT) -> ${modeRoot.filesChanged > 0 ? `${modeRoot.filesChanged} file(s) updated` : "up-to-date"}`,
    );
    for (const sk of summary.localSkills.filter((s) => !s.runner)) {
      console.log(`  [LOCAL]     skill:${sk.id} -> ${sk.filesChanged > 0 ? `${sk.filesChanged} file(s) updated` : "up-to-date"}`);
    }
    for (const tl of summary.localTools) {
      console.log(`  [LOCAL]     tool:${tl.id} -> ${tl.filesChanged > 0 || tl.binChanged ? "updated" : "up-to-date"}`);
    }
    for (const app of summary.externalApps) {
      console.log(`  [EXTERNAL]  ${app.id} -> ${app.present ? "detected (preserved)" : "not installed"}`);
    }
  }

  return summary;
}

function detectUpstreamItem(item) {
  const byCmd = (item.detect?.commands ?? []).some((c) => commandExists(c));
  const byPath = (item.detect?.paths ?? []).some((p) => existsSync(resolvePath(p)));
  const requiredPaths = item.detect?.allPaths ?? [];
  const allPathsExist = requiredPaths.length > 0 && requiredPaths.every((p) => existsSync(resolvePath(p)));
  return {
    id: item.id,
    kind: item.kind,
    source: item.source,
    installed: byCmd || byPath || allPathsExist,
    installCmd: IS_WIN ? item.install?.windows : item.install?.posix,
    notes: item.notes,
  };
}

function syncUpstream({ only = null, force = false, dryRun = false } = {}) {
  const items = manifest.upstream.filter((u) => !only || u.id === only);
  if (only && items.length === 0) {
    throw new Error(`Unknown upstream id: ${only}`);
  }
  const results = [];
  for (const item of items) {
    const status = detectUpstreamItem(item);
    if (status.installed && !force) {
      console.log(`  [UPSTREAM]  ${item.id} -> already installed (${item.source})`);
      results.push({ ...status, action: "already-installed" });
      continue;
    }
    if (!status.installCmd) {
      console.log(`  [UPSTREAM]  ${item.id} -> manual install required (${item.source})`);
      results.push({ ...status, action: "manual" });
      continue;
    }
    if (dryRun) {
      console.log(`  [UPSTREAM]  ${item.id} -> would run: ${status.installCmd}`);
      results.push({ ...status, action: "would-install" });
      continue;
    }
    console.log(`  [UPSTREAM]  ${item.id} -> installing via: ${status.installCmd}`);
    const execRes = runShell(status.installCmd, { inherit: true });
    const installedNow = detectUpstreamItem(item).installed;
    results.push({
      ...status,
      installed: installedNow,
      exitCode: execRes.status,
      action: execRes.status === 0 ? "installed" : "failed",
    });
  }
  return results;
}

function walkRepoFiles(dir, relBase = "") {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkRepoFiles(full, rel));
    } else if (entry.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

function runSafetyChecks() {
  const issues = [];
  const forbiddenFileRegexes = [
    /(^|\/)\.env(\.|$)/i,
    /auth.*\.json$/i,
    /token/i,
    /mcp_config\.json$/i,
    /(^|\/)config\.toml$/i,
    /\.sqlite(-wal|-shm)?$/i,
    /\.(pem|key)$/i,
  ];
  const secretRegexes = (manifest.forbiddenPatterns ?? []).map((p) => new RegExp(p));
  const hardcodedHomeRegex = /(?:[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+)/g;
  const portableDirs = ["rules/", "modes/", "skills/", "templates/"];

  for (const { full, rel } of walkRepoFiles(REPO_DIR)) {
    if (rel === "templates/mcp-servers.template.json") continue;
    for (const rx of forbiddenFileRegexes) {
      if (rx.test(rel)) {
        issues.push(`FORBIDDEN FILE: ${rel} matches ${rx}`);
      }
    }

    const stat = statSync(full);
    if (stat.size > 1024 * 1024) continue;
    const content = readFileSync(full, "utf8");

    for (const rx of secretRegexes) {
      if (rx.test(content)) {
        issues.push(`SECRET PATTERN in ${rel}: matched ${rx}`);
      }
    }

    if (portableDirs.some((prefix) => rel.startsWith(prefix)) || rel === "manifest.json") {
      const matches = content.match(hardcodedHomeRegex);
      if (matches) {
        const realHits = matches.filter((m) => !/<name>|<user>/i.test(m));
        if (realHits.length > 0) {
          issues.push(
            `HARDCODED USER PATH in ${rel}: ${[...new Set(realHits)].join(", ")} -> replace with {{HOME}} / {{SKILLS_DIR}}`,
          );
        }
      }
    }
  }

  return issues;
}

function appendAutoPullLog(message) {
  mkdirSync(STATE_DIR, { recursive: true });
  const line = `[${new Date().toISOString()}] ${message}\n`;
  let existing = "";
  if (existsSync(AUTOPULL_LOG)) {
    existing = readFileSync(AUTOPULL_LOG, "utf8");
    if (existing.length > 200_000) {
      existing = existing.slice(-100_000);
    }
  }
  writeFileSync(AUTOPULL_LOG, existing + line, "utf8");
}

function cmdPull(flags) {
  const branch = manifest.branch ?? "master";
  const dirty = runCmd("git", ["status", "--porcelain"]).stdout.trim();
  if (dirty && !flags.skipGit) {
    console.warn("Warning: agent-dotfiles has uncommitted local changes; skipping git pull to avoid clobbering.");
  } else if (!flags.skipGit) {
    const fetch = runCmd("git", ["fetch", "origin", branch, "--quiet"]);
    if (fetch.status !== 0) {
      console.warn(`git fetch failed: ${fetch.stderr.trim() || "offline?"}`);
    } else {
      const pull = runCmd("git", ["pull", "--ff-only", "origin", branch]);
      if (pull.status !== 0) {
        throw new Error(`git pull --ff-only failed:\n${pull.stderr || pull.stdout}`);
      }
      const out = pull.stdout.trim();
      if (out) console.log(`Git: ${out}`);
    }
  }

  renderAll({ dryRun: flags.dryRun });

  if (flags.withUpstream) {
    console.log("\nSyncing upstream skills:");
    syncUpstream({ dryRun: flags.dryRun, force: flags.force });
  } else {
    const missing = manifest.upstream.map(detectUpstreamItem).filter((u) => !u.installed);
    if (missing.length > 0) {
      console.log(
        `\nUpstream note: ${missing.length} upstream skill(s) not installed locally (${missing.map((m) => m.id).join(", ")}). Run 'agent-dotfiles pull --with-upstream' to install.`,
      );
    }
  }
}

function projectRules(projectDir) {
  const agentsPath = path.join(projectDir, ".agents", "AGENTS.md");
  const rulesDir = path.join(projectDir, ".agents", "rules");
  const rules = [];
  if (existsSync(agentsPath)) rules.push(".agents/AGENTS.md");
  if (existsSync(rulesDir)) {
    for (const entry of readdirSync(rulesDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) rules.push(`.agents/rules/${entry.name}`);
    }
  }
  return rules.sort();
}

function registerProject(projectArg) {
  if (!projectArg) throw new Error("Thiếu --project <đường-dẫn-repo>. Không tự đoán workspace.");
  const projectDir = path.resolve(projectArg);
  if (!existsSync(projectDir) || !lstatSync(projectDir).isDirectory()) {
    throw new Error(`Không tìm thấy project repo: ${projectDir}. Hãy clone project trước rồi chạy lại bootstrap.`);
  }
  const gitDir = path.join(projectDir, ".git");
  if (!existsSync(gitDir)) throw new Error(`Project không phải Git checkout: ${projectDir}`);
  const remote = runCmd("git", ["remote", "get-url", "origin"], { cwd: projectDir });
  const branch = runCmd("git", ["branch", "--show-current"], { cwd: projectDir });
  const envFiles = readdirSync(projectDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\.env(?:\.|$)/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const record = {
    path: projectDir,
    name: path.basename(projectDir),
    repository: remote.status === 0 ? remote.stdout.trim() : null,
    branch: branch.status === 0 ? branch.stdout.trim() : null,
    rules: projectRules(projectDir),
    envFiles,
    envPolicy: "machine-local; names recorded, contents never copied or committed",
    registeredAt: new Date().toISOString(),
  };
  let registry = [];
  if (existsSync(PROJECT_REGISTRY)) {
    try { registry = JSON.parse(readFileSync(PROJECT_REGISTRY, "utf8")); } catch { registry = []; }
  }
  registry = Array.isArray(registry) ? registry.filter((item) => item?.path !== projectDir) : [];
  registry.push(record);
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(PROJECT_REGISTRY, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
  console.log(`Registered project: ${projectDir}`);
  console.log(`  Repository: ${record.repository || "unknown"}`);
  console.log(`  Branch:     ${record.branch || "detached"}`);
  console.log(`  Rules:      ${record.rules.length} project rule file(s)`);
  console.log(`  Env:        ${record.envFiles.length} machine-local file name(s); contents not copied`);
  return record;
}

function cmdBootstrap(flags) {
  cmdPull({ ...flags, withUpstream: true });
  registerProject(flags.project);
  cmdInstallAutoPull(flags);
  cmdDoctor();
}

function cmdAutoPull() {
  mkdirSync(STATE_DIR, { recursive: true });
  if (existsSync(AUTOPULL_LOCK)) {
    const ageMs = Date.now() - statSync(AUTOPULL_LOCK).mtimeMs;
    if (ageMs < 10 * 60 * 1000) {
      return;
    }
    rmSync(AUTOPULL_LOCK, { force: true });
  }
  writeFileSync(AUTOPULL_LOCK, String(process.pid), "utf8");
  try {
    const branch = manifest.branch ?? "master";
    const dirty = runCmd("git", ["status", "--porcelain"]).stdout.trim();
    if (dirty) {
      appendAutoPullLog("skipped: dirty worktree in agent-dotfiles");
      return;
    }
    const fetch = runCmd("git", ["fetch", "origin", branch, "--quiet"]);
    if (fetch.status !== 0) {
      appendAutoPullLog(`fetch failed: ${fetch.stderr.trim() || "network unavailable"}`);
      return;
    }
    const localSha = runCmd("git", ["rev-parse", "HEAD"]).stdout.trim();
    const remoteSha = runCmd("git", ["rev-parse", `origin/${branch}`]).stdout.trim();
    if (!remoteSha || localSha === remoteSha) {
      appendAutoPullLog(`up-to-date (${localSha.slice(0, 8)})`);
      return;
    }
    const isAncestor = runCmd("git", ["merge-base", "--is-ancestor", localSha, remoteSha]).status === 0;
    if (!isAncestor) {
      appendAutoPullLog(`diverged: local=${localSha.slice(0, 8)} remote=${remoteSha.slice(0, 8)} (manual pull required)`);
      return;
    }
    const pull = runCmd("git", ["pull", "--ff-only", "origin", branch]);
    if (pull.status !== 0) {
      appendAutoPullLog(`pull failed: ${pull.stderr.trim()}`);
      return;
    }
    renderAll({ quiet: true });
    appendAutoPullLog(`updated ${localSha.slice(0, 8)} -> ${remoteSha.slice(0, 8)} and re-rendered`);
  } finally {
    rmSync(AUTOPULL_LOCK, { force: true });
  }
}

function cmdPush(flags) {
  const issues = runSafetyChecks();
  if (issues.length > 0) {
    console.error("Push blocked by safety checks:");
    for (const issue of issues) console.error(`  - ${issue}`);
    process.exitCode = 1;
    return;
  }

  // Re-render locally so machine matches repo before pushing
  renderAll({ dryRun: flags.dryRun });
  if (flags.dryRun) {
    console.log("[DRY-RUN] Safety checks passed; skipping git commit/push.");
    return;
  }

  const branch = manifest.branch ?? "master";
  runCmd("git", ["add", "-A"], { inherit: true });
  const staged = runCmd("git", ["diff", "--cached", "--name-only"]).stdout.trim();

  if (staged) {
    const msg = flags.message || `sync: update agent rules/modes (${os.hostname()})`;
    const commit = runCmd("git", ["commit", "-m", msg], { inherit: true });
    if (commit.status !== 0) {
      throw new Error("git commit failed.");
    }
  } else {
    console.log("Nothing new to commit.");
  }

  if (!flags.skipPull) {
    const remoteCheck = runCmd("git", ["ls-remote", "--heads", "origin", branch]);
    if (remoteCheck.status === 0 && remoteCheck.stdout.trim()) {
      const rebase = runCmd("git", ["pull", "--rebase", "origin", branch], { inherit: true });
      if (rebase.status !== 0) {
        throw new Error("git pull --rebase failed. Resolve conflicts and retry.");
      }
    }
  }

  // Validate the final outgoing revision, including changes brought in by rebase.
  renderAll();
  const outgoing = runCmd("git", ["rev-parse", "HEAD"]).stdout.trim();
  if (runCmd("git", ["status", "--porcelain"]).stdout.trim()) {
    throw new Error("Outgoing revision has uncommitted changes; push pending.");
  }
  for (const args of [["--check", "scripts/sync.mjs"], ["--test", "tests/sync.test.mjs"]]) {
    if (runCmd(process.execPath, args, { inherit: true }).status !== 0) {
      throw new Error("Local validation failed; push pending.");
    }
  }
  cmdCheck();
  if (process.exitCode || runCmd("git", ["rev-parse", "HEAD"]).stdout.trim() !== outgoing ||
      runCmd("git", ["status", "--porcelain"]).stdout.trim()) {
    throw new Error("Outgoing revision verification failed; push pending.");
  }
  console.log(`Verified outgoing commit ${outgoing}.`);

  const push = runCmd("git", ["push", "-u", "origin", branch], { inherit: true });
  if (push.status !== 0) {
    throw new Error("git push failed.");
  }
  console.log(`Pushed cleanly to origin/${branch}. Other machines will auto-pull on next cycle or via 'update rule'.`);
}

function cmdCheck() {
  console.log("Running safety & portability checks...");
  const issues = runSafetyChecks();
  if (issues.length > 0) {
    console.error("Safety check FAILED:");
    for (const issue of issues) console.error(`  - ${issue}`);
    process.exitCode = 1;
  } else {
    console.log("  [OK] Zero secret leaks, zero forbidden files, zero hardcoded user paths.");
  }

  console.log("\nChecking drift against rendered targets (dry-run):");
  const preview = renderAll({ dryRun: true, quiet: true });
  let drifted = 0;
  for (const item of preview.globalAgents) {
    if (item.changed) {
      drifted++;
      console.log(`  [DRIFT] ${item.runner} AGENTS -> ${item.path}`);
    }
  }
  if (preview.generatedModes[0].filesChanged > 0) {
    drifted++;
    console.log(`  [DRIFT] focused-execution modes (${preview.generatedModes[0].filesChanged} file(s))`);
  }
  for (const sk of preview.localSkills.filter((s) => !s.runner && s.filesChanged > 0)) {
    drifted++;
    console.log(`  [DRIFT] local skill:${sk.id} (${sk.filesChanged} file(s))`);
  }
  for (const tl of preview.localTools.filter((t) => t.filesChanged > 0 || t.binChanged)) {
    drifted++;
    console.log(`  [DRIFT] local tool:${tl.id}`);
  }
  if (drifted === 0) {
    console.log("  [OK] Machine targets are 100% in sync with agent-dotfiles.");
  } else {
    console.log(`  [WARN] ${drifted} target(s) drifted. Run 'agent-dotfiles render' to sync.`);
    process.exitCode = 1;
  }
}

function getAutoPullStatus() {
  if (IS_WIN) {
    const res = runCmd("schtasks", ["/Query", "/TN", WIN_TASK_NAME, "/FO", "LIST"]);
    return res.status === 0;
  }
  const res = runCmd("crontab", ["-l"]);
  return res.status === 0 && res.stdout.includes("agent-dotfiles-autopull");
}

function cmdInstallAutoPull(flags) {
  const interval = Math.max(5, Number(flags.interval) || 30);
  mkdirSync(STATE_DIR, { recursive: true });

  if (IS_WIN) {
    const vbsPath = path.join(STATE_DIR, "run-autopull.vbs");
    const nodeExe = process.execPath;
    const escapedNode = nodeExe.replace(/"/g, '""');
    const escapedScript = __filename.replace(/"/g, '""');
    const vbsContent = [
      'Set sh = CreateObject("WScript.Shell")',
      `cmd = """${escapedNode}"" ""${escapedScript}"" auto-pull"`,
      "sh.Run cmd, 0, False",
      "",
    ].join("\r\n");
    writeFileSync(vbsPath, vbsContent, "utf8");

    const tr = `wscript.exe //B //NoLogo "${vbsPath}"`;
    const res = runCmd("schtasks", [
      "/Create",
      "/F",
      "/SC",
      "MINUTE",
      "/MO",
      String(interval),
      "/TN",
      WIN_TASK_NAME,
      "/TR",
      tr,
    ]);
    if (res.status !== 0) {
      throw new Error(`schtasks failed: ${res.stderr || res.stdout}`);
    }
    console.log(`Auto-pull enabled on Windows (Task '${WIN_TASK_NAME}', every ${interval} minutes, silent).`);
    console.log(`Log file: ${AUTOPULL_LOG}`);
    return;
  }

  const marker = "# agent-dotfiles-autopull";
  const cronLine = `*/${interval} * * * * "${process.execPath}" "${__filename}" auto-pull >/dev/null 2>&1 ${marker}`;
  const current = runCmd("crontab", ["-l"]);
  const lines = (current.status === 0 ? current.stdout : "")
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.includes(marker));
  lines.push(cronLine);
  const install = spawnSync("crontab", ["-"], { input: lines.join("\n") + "\n", encoding: "utf8" });
  if (install.status !== 0) {
    throw new Error(`crontab install failed: ${install.stderr}`);
  }
  console.log(`Auto-pull enabled via crontab (every ${interval} minutes).`);
  console.log(`Log file: ${AUTOPULL_LOG}`);
}

function cmdUninstallAutoPull() {
  if (IS_WIN) {
    const res = runCmd("schtasks", ["/Delete", "/F", "/TN", WIN_TASK_NAME]);
    if (res.status === 0) {
      console.log(`Removed Windows Scheduled Task '${WIN_TASK_NAME}'.`);
    } else {
      console.log(`Task '${WIN_TASK_NAME}' was not installed.`);
    }
    return;
  }
  const marker = "# agent-dotfiles-autopull";
  const current = runCmd("crontab", ["-l"]);
  if (current.status !== 0 || !current.stdout.includes(marker)) {
    console.log("Auto-pull crontab entry was not installed.");
    return;
  }
  const lines = current.stdout.split(/\r?\n/).filter((l) => l.trim() && !l.includes(marker));
  spawnSync("crontab", ["-"], { input: lines.length ? lines.join("\n") + "\n" : "", encoding: "utf8" });
  console.log("Removed auto-pull crontab entry.");
}

function cmdDoctor() {
  const sha = runCmd("git", ["rev-parse", "--short", "HEAD"]).stdout.trim() || "(uncommitted)";
  const branch = runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim();
  const dirty = runCmd("git", ["status", "--porcelain"]).stdout.trim();
  const pathEnv = (process.env.PATH ?? "").split(path.delimiter).map((p) => path.resolve(p).toLowerCase());
  const binInPath = pathEnv.includes(path.resolve(BIN_DIR).toLowerCase());

  console.log("=== agent-dotfiles doctor ===");
  console.log(`Repo:       ${REPO_DIR} (${branch} @ ${sha}${dirty ? ", DIRTY" : ", clean"})`);
  console.log(`Home:       ${HOME} (${process.platform}, Node ${process.version})`);
  console.log(`PATH bin:   ${BIN_DIR} (${binInPath ? "in PATH" : "NOT in PATH — add to PATH for 'agent-dotfiles' command"})`);
  console.log(`Auto-pull:  ${getAutoPullStatus() ? "ENABLED" : "disabled"} (log: ${AUTOPULL_LOG})`);

  console.log("\n[1] LOCAL skills & tools:");
  for (const sk of manifest.local.skills) {
    const installed = existsSync(path.join(resolvePath(manifest.runners.shared.skillsDir), sk.id, "SKILL.md"));
    console.log(`  - skill:${sk.id.padEnd(22)} ${installed ? "INSTALLED" : "MISSING"}`);
  }
  for (const tl of manifest.local.tools) {
    const installed = existsSync(path.join(resolvePath(tl.installDir), tl.entry));
    console.log(`  - tool:${tl.id.padEnd(23)} ${installed ? "INSTALLED" : "MISSING"}`);
  }

  console.log("\n[2] GENERATED runners & modes:");
  for (const runnerId of manifest.generated.globalAgents.targets) {
    const runner = manifest.runners[runnerId];
    const targetFile = resolvePath(runner.agentsFile);
    const present = existsSync(targetFile);
    const label = runner.optional ? `${runnerId} (optional)` : runnerId;
    console.log(`  - ${label.padEnd(27)} ${present ? "READY" : "not present"} (${targetFile})`);
  }
  const fePath = path.join(resolvePath(manifest.runners.shared.skillsDir), manifest.generated.modes.skillId, "SKILL.md");
  console.log(`  - focused-execution modes     ${existsSync(fePath) ? "READY" : "MISSING"} (${fePath})`);

  console.log("\n[3] UPSTREAM (pulled from network, not vendored):");
  for (const u of manifest.upstream.map(detectUpstreamItem)) {
    console.log(`  - ${u.id.padEnd(27)} ${u.installed ? "INSTALLED" : "MISSING"}  <- ${u.source}`);
  }

  console.log("\n[4] EXTERNAL APPS (preserved, never committed):");
  for (const app of manifest.externalApps ?? []) {
    const present = existsSync(resolvePath(app.detectPath));
    console.log(`  - ${app.id.padEnd(27)} ${present ? "DETECTED" : "not installed"}`);
  }

  console.log("\n[5] PROJECT REGISTRY (machine-local metadata only):");
  let projects = [];
  if (existsSync(PROJECT_REGISTRY)) {
    try { projects = JSON.parse(readFileSync(PROJECT_REGISTRY, "utf8")); } catch { projects = []; }
  }
  if (!Array.isArray(projects) || projects.length === 0) {
    console.log("  - no projects registered (run 'agent-dotfiles bootstrap --project <path>')");
  } else {
    for (const project of projects) {
      console.log(`  - ${project.name || "project"}: ${project.path} (${project.rules?.length || 0} rules, ${project.envFiles?.length || 0} env file names; contents not copied)`);
    }
  }
}

function parseArgs(argv) {
  const [command = "doctor", ...rest] = argv;
  const flags = {
    dryRun: false,
    withUpstream: false,
    force: false,
    skipGit: false,
    skipPull: false,
    message: "",
    only: null,
    project: null,
    interval: 30,
  };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--dry-run") flags.dryRun = true;
    else if (arg === "--with-upstream") flags.withUpstream = true;
    else if (arg === "--force") flags.force = true;
    else if (arg === "--skip-git") flags.skipGit = true;
    else if (arg === "--skip-pull") flags.skipPull = true;
    else if (arg === "-m" || arg === "--message") flags.message = rest[++i] ?? "";
    else if (arg === "--only") flags.only = rest[++i] ?? null;
    else if (arg === "--project" || arg === "--path") flags.project = rest[++i] ?? null;
    else if (arg === "--interval") flags.interval = Number(rest[++i] ?? 30);
  }
  return { command, flags };
}

function printHelp() {
  console.log(`agent-dotfiles sync CLI

Usage:
  agent-dotfiles pull [--with-upstream] [--dry-run]   Pull latest Git changes & render local/generated files
  agent-dotfiles bootstrap --project <path>           One-prompt pull, upstream/local tools, project registry, auto-pull & doctor
  agent-dotfiles register-project --project <path>    Save project path, branch, repo rules and env-file names (never env contents)
  agent-dotfiles push [-m "msg"] [--dry-run]          Verify safety, render, commit & push to GitHub
  agent-dotfiles render [--dry-run]                   Re-render local & generated files without git pull
  agent-dotfiles upstream [--only <id>] [--force]     Install/update upstream network skills from manifest
  agent-dotfiles check                                Check secrets, hardcoded paths & target drift
  agent-dotfiles doctor                               Full status report (local, generated, upstream, auto-pull)
  agent-dotfiles install-autopull [--interval 30]     Enable silent background auto-pull (Windows Task / cron)
  agent-dotfiles uninstall-autopull                   Disable background auto-pull
  agent-dotfiles auto-pull                            Internal command invoked by background scheduler
`);
}

try {
  const { command, flags } = parseArgs(process.argv.slice(2));
  switch (command) {
    case "pull":
      cmdPull(flags);
      break;
    case "bootstrap":
      cmdBootstrap(flags);
      break;
    case "register-project":
      registerProject(flags.project);
      break;
    case "push":
      cmdPush(flags);
      break;
    case "render":
      renderAll({ dryRun: flags.dryRun });
      break;
    case "upstream":
      syncUpstream({ only: flags.only, force: flags.force, dryRun: flags.dryRun });
      break;
    case "check":
    case "status":
      cmdCheck();
      break;
    case "doctor":
      cmdDoctor();
      break;
    case "auto-pull":
      cmdAutoPull();
      break;
    case "install-autopull":
      cmdInstallAutoPull(flags);
      break;
    case "uninstall-autopull":
      cmdUninstallAutoPull();
      break;
    case "help":
    case "--help":
    case "-h":
      printHelp();
      break;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exitCode = 2;
  }
} catch (err) {
  console.error(`agent-dotfiles error: ${err.message}`);
  process.exitCode = 1;
}
