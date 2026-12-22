## Agent Dotfiles Sync (Rules, Modes & Skills)

Global agent rules, modes (`CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT MODE`), custom skills, and shared local CLI tools are managed from a single Git repository (`agent-dotfiles`, local checkout: `{{REPO_DIR}}`).

- **Single source of truth**: Never edit generated copies (`{{HOME}}/.gemini/config/AGENTS.md`, `{{HOME}}/.codex/AGENTS.md`, or `{{SKILLS_DIR}}/focused-execution/SKILL.md`) directly — edits will be overwritten on the next sync. Always edit the source inside `{{REPO_DIR}}` (`rules/`, `modes/`, `skills/`, `tools/`, `templates/`, `manifest.json`).
- **Pull / update rules (1-prompt sync)**: When the user says `update rule`, `sync rule`, `kéo rule về`, or `cập nhật cấu hình agent`, run `agent-dotfiles pull` (or `node "{{REPO_DIR}}/scripts/sync.mjs" pull`) and summarize what was updated (local, upstream, generated).
- **Auto-push after rule/mode changes**: After updating any rule, mode, skill, or tool inside `{{REPO_DIR}}`, run `agent-dotfiles push -m "<short summary>"` (or `node "{{REPO_DIR}}/scripts/sync.mjs" push -m "<short summary>"`) to validate (no secrets, no hardcoded usernames), re-render local files, commit, and push so other machines auto-pull the update.
- **No hardcoded user paths**: Use template placeholders (`HOME`, `AGENTS_DIR`, `SKILLS_DIR`, `REPO_DIR` wrapped in double curly braces) inside tracked rules and templates instead of machine-specific paths.
- **Focused execution modes**: Shared `CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT MODE`, and `database-first` profiles live at `{{SKILLS_DIR}}/focused-execution/SKILL.md` (auto-generated from `{{REPO_DIR}}/modes/`).

- **VietSage camera work**: For camera regions, room mapping, presence counting, vacant-room alerts or station reconnects in VietSage, load `{{SKILLS_DIR}}/vietsage-camera/SKILL.md`. Apply its project-specific rules only to VietSage camera tasks.
- **SePay work**: For SePay payments, bank transfers, webhooks, VietQR, reconciliation, e-invoices, refunds, or SePay integrations, load `{{SKILLS_DIR}}/sepay/SKILL.md` before reasoning or using SePay tools. Keep its security and production-money rules in force.
