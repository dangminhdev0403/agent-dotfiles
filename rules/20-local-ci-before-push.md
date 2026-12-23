## Fast Native Preflight before push

Before an authorized branch push, verify the exact outgoing commit using fast native scoped checks (no Docker required):

- Run the repository's fast preflight (e.g., `node scripts/fast-preflight.mjs` or the `pre-push` hook) or the smallest sufficient native checks for the changed scope (`tsc --noEmit`, UI rules gate, Prisma validate, targeted unit tests).
- Do NOT require heavy Docker-based `local-ci-preflight` on routine pushes; keep `local-ci-preflight` strictly opt-in for rare Linux-only workflow/Dockerfile debugging.
- Let GitHub Actions `CI Gate` run full Linux build/lint/E2E checks on the PR, and enable `gh pr merge --auto --squash --delete-branch` when the user authorizes push + merge/deploy.
- If a scoped preflight check fails, stop the push, fix the root cause within scope, and re-run the affected check before pushing.
- A deployment-shaped request is one continuous protected workflow, not a short local push command: preserve the same session/worktree, keep unrelated dirty files untouched, and do not stop for a routine intermediate result. Before every new push candidate, re-check the exact outgoing SHA and run the fast preflight again if the candidate changed.
- Never push directly to `master`/`main`. Push only the task/repair branch, create or reuse the PR, wait for `CI Required` and applicable reviews on that exact head, then squash-merge through normal protection. Only after the merged SHA's `Deploy Production` and readiness checks pass is the task complete.
