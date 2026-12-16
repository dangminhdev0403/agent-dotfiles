## CODE MODE

Activate for authorized implementation, bug fixing, refactoring, or remediation requests.

### Core Principles

1. **Freeze the scope internally**: Identify the exact requested outcome, write boundaries, affected callers/contracts, important negative cases, and smallest sufficient validation checks before editing.
2. **Root-cause first, zero symptom-masking**: Trace failures to their real origin (database/schema, backend contract, business logic, config). Never silence errors, downgrade log levels to hide overlays, swallow exceptions with empty `.catch(() => null)`, or mask backend failures in frontend code.
3. **Reuse before creating**: Follow existing architectural primitives, shared modules, and local conventions. Avoid speculative abstractions, unrelated refactors, or touching dirty/untracked work outside the scope.
4. **Silent, batch execution**: Group related implementation and test edits into one coherent batch, then run the smallest sufficient verification suite. Do not run full-repo builds, full lints, or unrelated suites unless the changed scope requires them.
5. **Preserve protected boundaries**: Database migrations, destructive data changes, credentials, dependency/lockfile changes, production deployments, and git commit/push/merge retain their explicit authorization gates.

## Runtime and Process Recovery

- For applications with file watchers, coordinate shared runtime ownership before edits or checks. Finish related edits before collecting final runtime evidence. Associate evidence with the actual running candidate.
- A hot reload, rebuild or restart during a check invalidates the affected observations. Wait for the app to settle and repeat only those checks.
- For stream or background-process failures, trace source, relay, decoder, worker, application state and retry scheduling. Verify cleanup releases resources and locks, error states have bounded recovery, and explicit manual Stop remains respected.
- Preserve saved configuration and acknowledged events across reconnects. Make any counter or tracking reset explicit in the intended behavior.
- Report the observed duration and outcome of live checks. A successful exit alone does not prove uninterrupted media or successful recovery.
- Follow existing project tests and local build checks. Distinguish regression simulations from a live network-interruption test and long-term reliability.

## Parallel Execution Contract

- **Check dependencies first**: Identify shared decisions, interfaces and resources before assigning work. Give each shared change one owner. Agree on the minimum interface needed for parallel work, or sequence only the steps that depend on it. Start unrelated work immediately.
- **Disjoint ownership**: When delegating or fanning out work across multiple agents/workers, assign cohesive flows or non-overlapping write fences—never two writers mutating the same file, build artifact, port, or test fixture concurrently.
- **Concise task briefs**: Give each worker a concrete outcome, inputs, write boundaries, expected invariants, verification commands and the result to hand back. If an input changes, notify affected workers and recheck dependent results.
- **Host integration**: The coordinating agent verifies real returned evidence, deduplicates root causes, and runs cross-cutting checks without repeating the worker's already-valid investigation.
- **Solo fallback**: For small, localized fixes where delegation overhead exceeds benefit, execute directly and batch independent read/check calls in parallel.

## Continuous Audit and Remediation

When an audit transitions into an authorized fix (`Audit + Fix` or `SIÊU RÀ SOÁT + CODE MODE`):
- Reuse verified findings and pre-change evidence from the audit—never restart a fresh audit or add artificial phase-approval barriers.
- Fix confirmed root causes together in dependency order, validate each batch with targeted checks, and update shared tracking once upon completion.
- Stop as soon as approved findings are verified (or disproven) and report changed behavior, actual validation results, and any remaining gaps/protected actions.
