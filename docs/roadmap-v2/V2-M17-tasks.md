# V2-M17 — Editable window nudge prompt

Goal: let the user edit the prompt sent to the selected harness on each scheduled run. Design: [ARCHITECTURE.md](ARCHITECTURE.md) §3 decision 17.

## T1 — Persist and deliver the configured prompt
- Add an append-only migration adding a prompt column with the original instruction as its default; persist and return it in window nudge settings. Validate non-empty text up to 4,000 characters; preserve newlines and whitespace.
- Include the prompt in the atomic due-occurrence claim so edits after claim do not alter that run. Deliver the captured text unchanged through the shared session command service.
- **Tests:** U: service defaulting/validation and prompt delivery; I: PostgreSQL settings round trip, legacy default, and claim snapshot.
- **E2E:** extend the authenticated window nudge API scenario to save/read a custom multiline prompt.

## T2 — Editable dialog
- Add a labeled multiline prompt field, prefilled from saved settings or the original default, and include it on save (including enable confirmation).
- **Tests:** U: dialog edits and submits a multiline prompt and restores saved text when reopened; I: n/a (existing API persistence); E: extend desktop and phone configuration scenarios to edit and save custom text.
- **E2E:** extend existing Window nudge UI scenarios; type-check only.

## T3 — Docs, verification and deploy
- Update README, architecture, roadmap and acceptance. Run `make lint test`, E2E TypeScript check, `make gitleaks`, deploy and check loopback health. E2E browser run remains on demand.
- **Tests:** U/I: T1/T2; E: T1/T2 type-check.
- **E2E:** none added; T1/T2 own scenarios.

## T4 — Safe Docker cleanup
- Follow v2 roadmap cleanup rules after deploy. **Skipped:** hostbud production, toolbox and warm test target containers are active; no Docker cleanup was run.
- **Tests:** n/a (cleanup only; health and volume checks if cleanup runs).
- **E2E:** none (no product behavior).
