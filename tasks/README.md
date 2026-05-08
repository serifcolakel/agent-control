# Tasks Board

Kanban for the office.py → Tauri migration.

## Folders
- `todo/` — pending phases.
- `in-progress/` — phase currently being executed (max one at a time).
- `done/` — completed phases.

## Workflow
1. Pick the lowest-numbered file in `todo/` and move it to `in-progress/`.
2. Execute the phase as described in the file. Update the **Status notes** section as work proceeds.
3. When all acceptance criteria are met, move the file to `done/` and start the next phase.

## Conventions
- Filename: `phase-NN-short-slug.md`.
- Each file has these sections: Goal, Inputs, Steps, Acceptance, Verification, Status notes.
- Plan reference: `~/.claude/plans/sprightly-meandering-waterfall.md`.
