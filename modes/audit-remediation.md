# Shared Audit & Remediation Tracking

Use a single lightweight register only when an audit+fix queue spans multiple independent root causes or delegated workers. Small single-issue reviews/fixes need no separate ledger.

## Register Fields

For each deduplicated finding, record:
- `ID`: Stable short identifier (e.g., `F-01`)
- `Status`: `VIOLATION | GAP | FIXED | VERIFIED | BLOCKED`
- `Impact`: `Blocking | Non-blocking`
- `Location`: Exact file path(s) and line range / endpoint / table
- `Invariant`: The contract, security, data, or UX rule violated
- `Pre-change Evidence`: Exact observed code/log/query proof before editing
- `Fix & Verification`: Minimal correction applied and exact command/runtime proof confirming resolution

## Discipline

- Deduplicate symptoms that share one root cause under a single finding ID.
- Preserve pre-change evidence when marking a finding `VERIFIED`.
- Do not create duplicate summary artifacts after completion.
