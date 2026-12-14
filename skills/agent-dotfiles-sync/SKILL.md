---
name: agent-dotfiles-sync
description: Synchronize, update, render, and auto-push personal AI agent rules, modes (CODE MODE, TEST MODE, SIÊU RÀ SOÁT), custom skills, local tools, and upstream skill manifests across machines via agent-dotfiles.
---

# Agent Dotfiles Sync

Use this skill whenever the user asks to:
- `update rule` / `sync rule` / `kéo rule về` / `cập nhật cấu hình agent`
- Add, modify, or delete a global rule, mode (`CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT MODE`), custom skill, or upstream skill manifest entry
- Bootstrap a new machine from `agent-dotfiles`
- Enable, disable, or inspect the background `auto-pull` sync

## Locate the Local Checkout

1. Read `~/.agent-dotfiles.json` (`repoDir`) or run `agent-dotfiles doctor` if `agent-dotfiles` is in `PATH`.
2. Never edit generated runner copies (`~/.gemini/config/AGENTS.md`, `~/.codex/AGENTS.md`, `~/.agents/skills/focused-execution/SKILL.md`) directly. Always edit inside `<repoDir>`.

## Standard Commands

- **Pull latest & re-render local + generated configs**:
  ```bash
  agent-dotfiles pull
  ```
- **Pull + install/update missing upstream skills from network**:
  ```bash
  agent-dotfiles pull --with-upstream
  ```
- **Validate, render, commit & auto-push after editing rules/modes/skills**:
  ```bash
  agent-dotfiles push -m "update: <short description>"
  ```
- **Check drift & secret/path safety without modifying anything**:
  ```bash
  agent-dotfiles check
  agent-dotfiles doctor
  ```
- **Enable / disable background auto-pull**:
  ```bash
  agent-dotfiles install-autopull
  agent-dotfiles uninstall-autopull
  ```

## Safety Rules

1. Never commit secrets, OAuth tokens, API keys, `auth.json`, `mcp_config.json`, `config.toml`, SQLite DBs, or runtime logs.
2. Never commit hardcoded machine user paths (`C:/Users/<name>`, `/Users/<name>`, `/home/<name>`); always use `{{HOME}}`, `{{AGENTS_DIR}}`, `{{SKILLS_DIR}}`, or `{{REPO_DIR}}`.
3. Third-party / marketplace skills (`graphify`, `agent-desktop`, `chrome-devtools-mcp`, `cli-anything`, `cli-hub-meta-skill`) belong ONLY in `manifest.json` under `upstream` — never vendor their full source code into `skills/`.
4. App-managed tooling (such as `orca`) stays in `externalApps` and must never have its local hooks overwritten.
