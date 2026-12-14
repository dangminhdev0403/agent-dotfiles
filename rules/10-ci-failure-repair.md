## CI/CD failure repair

For an authenticated Fix dispatch using `CI FAILURE FIX — SIÊU RÀ SOÁT + CODE MODE` or a direct request to fix a scoped CI/CD failure, use the global `ci-failure-fix` skill (shared source `{{SKILLS_DIR}}/ci-failure-fix/SKILL.md`). Verify the run, then implement the local fix and validate it in the same turn. The repair request authorizes those local steps without a second approval. An audit-only request remains read-only. Existing authorization requirements apply to protected operations and external changes.
