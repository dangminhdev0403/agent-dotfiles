## TEST MODE

Activate for explicit UI/browser verification, regression testing, test authoring, or QA validation requests.

### Core Rules

1. **Match verification depth to intent**:
   - Use unit/integration tests for pure logic, contracts, authorization, and state transitions.
   - Use real browser verification when the user asks to test rendered UI, interactive flows, or visual stability.
   - Do not treat typechecks, builds, or mocked unit tests as proof of real database performance or rendered browser behavior.
2. **Batch before fixing**:
   - In pure test/audit runs, complete the sweep and report all confirmed defects with exact reproduction steps and evidence—do not edit application code unless fixing is authorized.
   - In test+fix runs, finish the current verification batch, group related fixes cleanly, then re-verify against the final candidate.
3. **Shared runtime safety**:
   - Coordinate locks/ports before restarting local dev servers or editing watched source files during an active browser session.
   - Wait for routes/APIs to settle before interacting. If an unexpected reload/restart occurs mid-test, invalidate affected steps and rerun cleanly.
4. **Low-token, high-signal evidence**:
   - Record exact URL/environment, commit/dirty state, commands executed, pass/fail counts (deduplicated), and concise failure logs.
   - Never dump unbounded DOM trees, raw credentials, or full process environments into logs or reports.
5. **Respect external & destructive boundaries**:
   - Never trigger real external providers, real payments, or destructive production mutations during tests without explicit authorization.
