# BOOTSTRAP — 1-Prompt Setup & Sync Guide for AI Agents

## Local validation

This repository has no GitHub Actions jobs. Run `node --check scripts/sync.mjs`, `node --test tests/sync.test.mjs` and `agent-dotfiles check` after rendering. The push command runs these checks on the final committed revision after any rebase. A failure leaves the push pending. The fresh-machine test uses an isolated temporary home to verify runner instructions, mode generation, skill installation, drift detection and repair.

> Read this file first whenever a user asks you to bootstrap a machine, sync rules/modes/skills, or run `update rule` from `agent-dotfiles`.

## What This Repository Manages (4 Clear Layers)

Read `manifest.json` as the single source of truth:

1. **LOCAL (`manifest.local`)** — Tracked directly in this repo:
   - Custom skills (`skills/ci-failure-fix`, `skills/agent-dotfiles-sync`, `skills/vietsage-camera`, `skills/sepay`)
   - Custom local CLI tools (`tools/local-ci-preflight`)
   - Global rule modules (`rules/*.md`, using `{{HOME}}` / `{{SKILLS_DIR}}` / `{{REPO_DIR}}` placeholders — zero hardcoded usernames)
2. **UPSTREAM (`manifest.upstream`)** — **NOT** vendored in Git; pulled from network/package managers:
   - `graphify`, `agent-desktop`, `chrome-devtools-mcp`, `cli-anything`, `cli-hub-meta-skill`
   - Detected automatically; installed/updated only when missing or when `--with-upstream` / `upstream` is run.
3. **GENERATED (`manifest.generated`)** — Dynamically compiled per machine & OS:
   - `~/.agents/skills/focused-execution/SKILL.md` + `references/*.md` (`CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT MODE`, `database-first`, `audit-remediation`) assembled from `modes/*.md`
   - Runner entrypoints: `~/.gemini/config/AGENTS.md` (Antigravity), `~/.codex/AGENTS.md` (Codex), and `~/.claude/CLAUDE.md` (managed block if `~/.claude` exists)
   - Cross-platform CLI launchers in `~/.local/bin/`: `agent-dotfiles` and `local-ci-preflight`
   - Machine-local pointer `~/.agent-dotfiles.json`
4. **EXTERNAL APPS & SECRETS (`manifest.externalApps`, `manifest.forbiddenPatterns`, `.gitignore`)**:
   - App-managed tools like `orca` (`orca-cli`, `orchestration`, `.orca/agent-hooks`) are NEVER committed; if installed on this machine, symlinks are preserved and hooks are left untouched.
   - Credentials, OAuth tokens, `auth.json`, `mcp_config.json`, `config.toml`, SQLite DBs, and logs are strictly excluded and blocked by `sync.mjs push`.

---

## Step-by-Step Instructions for the AI Agent

### Case 1: New Machine Bootstrap (1 Prompt)

Run from the cloned `agent-dotfiles` directory (replace the project path with the actual checkout):

```bash
node scripts/sync.mjs bootstrap --project "C:\\Users\\<name>\\Desktop\\workspace\\fullstack-vietSage"
```

`bootstrap` performs the complete one-prompt flow: pulls and renders agent-dotfiles, installs missing upstream skills and local companion tools, records the project path/repository/branch and discovered project rule files in the machine-local registry, records only `.env*` file names (never their contents), enables auto-pull, and runs doctor. If the project checkout is not present, clone it first; the command refuses to guess or overwrite a path.

### Tiếp tục dự án trên máy mới

Nếu prompt có tên repo và nhánh đang làm, clone repo vào workspace hoặc fetch bản clone sẵn có, rồi checkout nhánh đã yêu cầu và thiết lập upstream tương ứng. Kiểm tra commit trên máy mới trùng với nhánh trên GitHub. Đọc `AGENTS.md` của dự án để nạp quy trình riêng của repo.

Máy mới cần Git, Node.js và quyền truy cập các repo. Đăng nhập GitHub khi được yêu cầu. Khôi phục biến môi trường, thông tin đăng nhập và dữ liệu cục bộ từ nguồn lưu riêng của bạn. Registry tại `~/.local/state/agent-dotfiles/projects.json` chỉ lưu path, remote, branch, danh sách rule và tên file env; secret/env content luôn là machine-local và không được đồng bộ.

### Báo cáo sau khi đồng bộ

Then report clearly to the user:
- Which **Local** skills & tools were installed.
- Which **Generated** files (`AGENTS.md`, `focused-execution` modes) were compiled for this machine's `$HOME`.
- Which **Upstream** skills were already present, installed from network, or need manual plugin sign-in/install (e.g., Antigravity Plugins Manager).
- Whether **auto-pull** is active and whether `~/.local/bin` is in `PATH`.
- Which project paths are registered and which project-specific `.agents/AGENTS.md` / `.agents/rules/*.md` files were discovered. Project rules remain separate from global rules; the agent loads both layers.

### Case 2: Existing Machine — `update rule` / `sync rule`

```bash
agent-dotfiles pull
```
(Or `node <repoDir>/scripts/sync.mjs pull` if `agent-dotfiles` is not yet in `PATH`.)

Add `--with-upstream` if the user also wants to fetch missing/updated network skills.

### Case 3: After Editing Any Global Rule, Mode, or Custom Skill (Auto-Push)

1. Edit ONLY files inside `<repoDir>` (`rules/`, `modes/`, `skills/`, `tools/`, `templates/`, `manifest.json`).
2. Run:
   ```bash
   agent-dotfiles push -m "<concise summary of change>"
   ```
   This automatically:
   - Scans for leaked secrets & hardcoded usernames (`C:/Users/...`, `/Users/...`, `/home/...`)
   - Re-renders all local & generated targets on this machine
   - Commits and pushes to `origin/master` so every other machine auto-pulls it!
