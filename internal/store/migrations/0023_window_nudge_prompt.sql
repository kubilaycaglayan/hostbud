-- V2-M17 adds the editable user-authored provider prompt. Existing schedules
-- retain the original instruction.

-- +goose Up
ALTER TABLE window_nudge_settings
    ADD COLUMN prompt TEXT NOT NULL DEFAULT 'hi, please kill this tmux session window-nudge-chore'
    CHECK (prompt <> '' AND length(prompt) <= 4000);

-- +goose Down
-- Intentionally empty. Production migrations are append-only.
