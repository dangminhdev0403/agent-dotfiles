## Local CI before push

This pre-push rule applies to every project. Before an authorized branch push, verify the exact outgoing commit or commits. For compatible GitHub Actions jobs, run `local-ci-preflight .github/workflows/<ci-workflow>.yml <job-id> [job-id...]` on the outgoing commit, or use a repository pre-push hook that validates the outgoing refs. Select relevant Linux CI jobs and their dependencies. For a project with no compatible GitHub Actions jobs, run the project's documented local checks. Report which jobs still require GitHub Actions, including Windows runner jobs.

If validation fails, stop the push. Diagnose and fix the root cause within the authorized scope, then validate the resulting outgoing commit again. A passing result for an older commit or an uncommitted change does not count. Push only after the required local checks pass and the push is authorized. When the runner is unavailable or a fix is blocked, report the blocker and leave the push pending.

Use CI test configuration for local runs. Keep deploy, environment secrets, notifications, and commit-status publishing out of local runs. The Windows launcher uses Docker Desktop's Linux daemon and validates an isolated snapshot of the commit.

For an authorized push retry after a transport or DNS failure, check whether the previous push reached the remote and wait for any in-flight attempt to finish. Use the normal pre-push hook. The local runner can reuse a fresh PASS for the same commit, repository, workflow, job set and runner images. Keep the hook enabled and use `local-ci-preflight --fresh` when a new run is explicitly needed. Keep using fresh evidence when the SHA or required checks change.
