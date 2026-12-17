## Fast Native Preflight before push

Before an authorized branch push, verify the exact outgoing commit using fast native scoped checks (no Docker required):

- Run the repository's fast preflight (e.g., `node scripts/fast-preflight.mjs` or the `pre-push` hook) or the smallest sufficient native checks for the changed scope (`tsc --noEmit`, UI rules gate, Prisma validate, targeted unit tests).
- Do NOT require heavy Docker-based `local-ci-preflight` on routine pushes; keep `local-ci-preflight` strictly opt-in for rare Linux-only workflow/Dockerfile debugging.
- Let GitHub Actions `CI Gate` run full Linux build/lint/E2E checks on the PR, and enable `gh pr merge --auto --squash --delete-branch` when the user authorizes push + merge/deploy.
- If a scoped preflight check fails, stop the push, fix the root cause within scope, and re-run the affected check before pushing.
