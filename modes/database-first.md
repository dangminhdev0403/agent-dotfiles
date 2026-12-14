## Database-First and End-to-End Optimization

Apply whenever a task involves queries, status/date/overdue/conflict filtering, multi-entity aggregation, dashboard counts, operational queues, or slow list endpoints.

1. **Trace the full data path first**: Follow `DB schema & indexes` -> `repository/ORM query` -> `backend orchestration` -> `API payload` -> `frontend consumption`. Do not patch a slow query on the client by pulling entire tables, adding redundant requests, or introducing arbitrary lookback windows.
2. **Inspect schema & queries directly**:
   - Check composite indexes (`@@index` / SQL indexes) against `WHERE`, `JOIN`, and `ORDER BY` predicates.
   - Eliminate N+1 queries, over-fetching (`select`/`include` bloat), and redundant round trips.
   - Use `Promise.all` only for truly independent queries that do not overload connection pools or break transactional consistency.
3. **Fix at the true bottleneck**: Optimize at the layer causing the root bottleneck without shifting cost silently to another layer or breaking correctness/tenant isolation.
4. **Proof over guesses**:
   - Any performance improvement claim requires comparable before/after runtime or `EXPLAIN` evidence.
   - Typechecks, builds, or unit mocks do NOT prove database performance; record missing runtime/DB proof explicitly as `GAP`.
   - Schema migrations and data backfills still require explicit user authorization.
