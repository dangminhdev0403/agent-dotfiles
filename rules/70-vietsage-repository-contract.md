## VietSage repository contract

When working in `fullstack-vietSage`, the repository's `.agents/AGENTS.md` and `.agents/rules/` remain the project-specific source of truth. Load them in addition to these global rules; do not silently replace them with a shorter global summary.

- Preserve the repository's protected-master workflow: exact local fast preflight before push, task branch only, PR into `master`, `CI Required` and required reviews, squash merge, then observe the merged SHA's `Deploy Production` and readiness checks.
- A deployment/fix request stays active for one initial attempt plus three retries. Fix the first failing root cause and continue the same session. Stop only after successful deployment/readiness, after all three retries are exhausted, or on a genuine external blocker such as lost connection, GitHub CLI HTTP 401, missing authorization/secret, unreachable VPS/runner, required approval, or unknown remote state.
- Keep unrelated dirty files and generated artifacts out of the candidate. Never push directly to `master`/`main`, force-push, bypass branch protection, or report success from a local check alone.
- Follow the repository's database-first, root-cause-first, compact-data-view, UI-copy, secret, provider, and runtime-coordination rules whenever the task crosses those boundaries. Static/unit, browser, database, provider, deployment, and hardware evidence must remain explicitly distinct.

The full project rules are intentionally not copied into generated files as a second divergent source. If a project rule changes, update the project repository and this shared contract when the behavior is global, then run `agent-dotfiles push` to re-render all runners.
