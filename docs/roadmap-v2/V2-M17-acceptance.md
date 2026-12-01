# V2-M17 — Editable window nudge prompt: acceptance checklist

## Criteria

- [x] **1. Prompt configuration is durable and backward compatible.** Existing settings receive the original instruction, custom multiline text round-trips, and over-limit prompts are rejected. — U: T1; I: T1 (PostgreSQL migration and round trip); E: T1 API scenario (written/type-checked; on-demand run open).
- [x] **2. Scheduled runs send the prompt captured at claim time.** The exact saved text is sent unchanged; a later settings edit cannot change an already claimed run. — U: T1; I: T1 (`test/sshd` prompt delivery and PostgreSQL claim snapshot); E: n/a (timer side effect is verified in integration; the API configuration is covered by T1).
- [x] **3. The dialog edits and saves multiline prompt text.** Saved text is loaded on open, the original wording is the fallback, and custom text is submitted through enable confirmation. — U: T2 (Vitest); I: n/a (same API path as criterion 1); E: T2 desktop and phone scenarios (written/type-checked; on-demand run open).
- [x] **4. Delivery and documentation checks pass.** README and architecture describe the setting; `make lint test`, E2E TypeScript check, gitleaks, deploy and `/api/health` pass. — U/I: T3; E: T3 type-check.

## Manual checks (owner; backlog, not blockers)

- [ ] Review and try the custom prompt in the deployed dialog with a real harness (open; never run by automated tests).
- [ ] E2E scenarios are written/type-checked; on-demand browser run remains open.
- [x] Docker cleanup skipped because production, toolbox and warm test target containers are active (T4); production health verified after deploy.

## Definition of done

- [x] All four criteria pass; migration is append-only; no real tmux session was touched.
- [x] Verification and deploy complete; no new environment variables are needed.
- [x] Summary lists changes, manual steps and open owner items.
