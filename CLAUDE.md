# esconsole

## Development workflow (always applies in this project)

Every development iteration runs through the quality flow below. The **main session orchestrates** (subagents can't call subagents) and must not skip steps. This is the same flow as the `/iterar` command, but here it applies automatically.

0. **Record the goal** → append the iteration goal to `OBJECTIVES.md` (create it if missing) with the date, so every requested objective is logged.
1. **`architect`** → ordered task list, each task with explicit, testable acceptance criteria.
2. **`qa`** validates the criteria — **gate**: missing/ambiguous criteria block development until fixed.
3. **`node-dev`** implements each task (minimal, focused changes).
4. **`qa`** writes/runs the e2e tests and reports real results + which criteria pass.
5. Failures → `node-dev` fixes → back to step 4, until all criteria pass.

Done = every acceptance criterion covered by passing tests.

**Rules:** never skip the criteria gate · never mark done on unverified claims (QA must run tests with real output) · never commit/push unless asked · follow existing conventions.
