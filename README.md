# agent-dotfiles

Các quy trình mới gồm trả lời ngắn gọn, kiểm tra runtime sau khi hoàn tất chỉnh sửa và skill `vietsage-camera` cho nhiều vùng phòng, lượt hiện diện, chống trùng và cảnh báo phòng Trống. Máy mới nhận các cập nhật khi pull/render. `agent-dotfiles push` kiểm tra đúng commit cuối cùng, kể cả sau rebase. `check` trả lỗi khi cấu hình máy bị lệch.

Single source of truth để đồng bộ **global rules, modes (`CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT MODE`), custom skills, local tools và manifest các skill kéo từ mạng** giữa nhiều máy (Windows / macOS / Linux) và nhiều AI runner (**Antigravity, Codex, Claude Code**).

## Kiến trúc 4 lớp (xem chi tiết tại `manifest.json`)

- **Local (Lưu trong Git)**: `rules/*.md`, `skills/` (`ci-failure-fix`, `agent-dotfiles-sync`, `vietsage-camera`, `sepay`), `tools/local-ci-preflight` (chỉ source + Dockerfile).
- **Upstream (Kéo từ mạng, KHÔNG copy cứng vào Git)**: `graphify`, `agent-desktop`, `chrome-devtools-mcp`, `cli-anything`, `cli-hub-meta-skill`, `bigquery-basics`, `bigquery-ai-ml`. Hai skill BigQuery được cài global cho Codex và Antigravity khi chạy `agent-dotfiles pull --with-upstream`.
- **Generated (Tự sinh theo máy & `$HOME`)**:
  - `focused-execution` skill (`CODE MODE`, `TEST MODE`, `SIÊU RÀ SOÁT`, `database-first`, `audit-remediation`) tổng hợp từ `modes/*.md`
  - `~/.gemini/config/AGENTS.md`, `~/.codex/AGENTS.md`, `~/.claude/CLAUDE.md` (managed block)
  - Launcher CLI `~/.local/bin/agent-dotfiles` và `~/.local/bin/local-ci-preflight`
- **External Apps & Secrets (Không push lên Git)**: `orca` (chỉ tự detect & link nếu máy có cài), và chặn cứng mọi token/auth/config máy/SQLite/logs.

---

## Cách dùng nhanh

### 1. Cài trên máy mới bằng đúng 1 prompt
Copy nguyên câu này gửi cho AI Agent trên máy mới:

> Clone `https://github.com/dangminhdev0403/agent-dotfiles.git` về workspace, clone/fetch repo dự án về đúng workspace của tôi, đọc `BOOTSTRAP.md`, rồi chạy `node scripts/sync.mjs bootstrap --project "<đường-dẫn-repo-dự-án>"` để đồng bộ rules/modes/skills, tải tool hỗ trợ, lưu path/branch/env metadata an toàn, bật auto-pull và kiểm tra doctor trong một flow.

### 2. Cập nhật rule trên máy hiện tại (1 prompt hoặc CLI)
- **Prompt**: `update rule` hoặc `sync rule`
- **CLI**:
  ```bash
  agent-dotfiles pull                 # Kéo commit mới + re-render local & generated
  agent-dotfiles pull --with-upstream # Kéo luôn các skill upstream còn thiếu từ mạng
  ```

### 2b. Đăng ký thêm project mà không đồng bộ nhầm env

```bash
agent-dotfiles register-project --project "<đường-dẫn-repo-dự-án>"
```

Lệnh chỉ lưu path, remote, branch, danh sách `.agents/` rules và tên file `.env*` vào registry machine-local. Nó không đọc/copy secret, token hay nội dung env. Rules của project và rules global được giữ ở hai lớp riêng; khi làm việc trong project, agent phải nạp cả hai.

### 3. Sửa rule / mode / skill rồi đẩy lên cho mọi máy khác
- Sửa file trong repo này (`rules/`, `modes/`, `skills/`, `manifest.json`) — **không sửa trực tiếp** `~/.gemini/config/AGENTS.md` hay `~/.codex/AGENTS.md`.
- Chạy (hoặc bảo agent *"lưu và đẩy rule lên git"*):
  ```bash
  agent-dotfiles push -m "update: mô tả thay đổi"
  ```
  Lệnh sẽ tự kiểm tra **không lọt secret / không hardcode username**, re-render máy hiện tại, commit và push lên GitHub.

### 4. Auto-pull tự động chạy nền
```bash
agent-dotfiles install-autopull     # Bật lịch chạy nền mỗi 30 phút + lúc đăng nhập (silent, không nháy cửa sổ)
agent-dotfiles uninstall-autopull   # Tắt auto-pull
agent-dotfiles doctor               # Kiểm tra tổng trạng thái: local, generated, upstream, external apps, auto-pull
agent-dotfiles check                # Kiểm tra secret, hardcode path, và độ lệch (drift)
```

- Auto-pull **an toàn tuyệt đối**: nếu máy đang có thay đổi chưa commit trong `agent-dotfiles`, nó sẽ **bỏ qua** chứ không bao giờ ghi đè công việc dang dở; chỉ `git pull --ff-only` và `render` khi có commit mới từ GitHub.
- Log chạy nền lưu tại `~/.local/state/agent-dotfiles/autopull.log`.
