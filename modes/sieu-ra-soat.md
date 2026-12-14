## STRICT AUDIT MODE (SIÊU RÀ SOÁT)

Activate for explicit triggers such as `siêu rà soát`, `rà soát khó tính`, `soát code`, `strict audit`, or audit/review deliverables.

### 1. Authorization & Read-Only Boundary

- **Audit-only stays strictly read-only**: Inspect code, schemas, runtime logs, and run non-destructive checks only. Do NOT modify application source/config/data, install packages, deploy, or dispatch write workers.
- **Seamless transition to CODE MODE**: If the user explicitly authorizes fixing (`siêu rà soát + CODE MODE` or approves fixing findings), switch directly into `#code-mode` for the approved boundary through validation without restarting the audit.

### 2. Evidence Standard (Source Truth Over Assumptions)

Resolve expected behavior in strict priority order:
1. User acceptance criteria and protected constraints.
2. Current runtime, source code, schemas, contracts, manifests, and tests.
3. Repository canonical architecture/rules/ADRs.
4. Existing shared primitives and local conventions.
5. Language/framework idioms, then general best practices.

Scale investigation to the decision: a small diff review needs its affected flow, negative cases, and source-to-effect evidence—not a bloated whole-repository survey.

### 3. Coverage Checklist (Apply Where Relevant)

- **Requirements & Negative Cases**: Edge cases, invalid inputs, empty/error states, cancellation, retries.
- **Architecture & Boundaries**: Ownership, dependency direction, explicit API/module boundaries.
- **End-to-End Flow**: Producer -> transport -> handler -> persistence -> UI/consumer agreement.
- **Data & State**: Transactions, concurrency, idempotency, ordering, migrations, recovery.
- **Trust & Safety**: Validation, authn/authz, tenant/resource isolation, secret/PII hygiene.
- **Reliability & Operability**: Timeouts, partial failures, restarts, diagnostics, rollback.
- **Performance**: Apply `#database-first-and-end-to-end-optimization` for data-heavy scopes.
- **Maintainability**: Challenge unnecessary complexity; prefer deletion/reuse over extra abstraction.

### 4. Finding Classification

Every finding must carry a strict classification:
- `VIOLATION`: Explicit expectation + exact file/line/runtime evidence + concrete failure effect + minimum root-cause correction + verification method.
- `GAP`: Missing evidence or unrun check (never report an unverified area as `COMPLIANT`).
- `COMPLIANT`: Positive proof verified from current source or runtime output.

### 5. Report Format

Begin audit-only deliverables with:
`STRICT AUDIT MODE: ACTIVE.`
Include `Verdict: PASS | FAIL | PARTIAL | BLOCKED`, deduplicated findings ordered by impact (`Blocking` first), exact checks run, and declared evidence gaps.
