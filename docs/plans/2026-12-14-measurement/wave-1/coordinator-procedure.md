# Wave 1 procedure for coordinators

This is the procedure a target's tarlatan coordinator follows for live
role draws (amendment 1, `../amendment-1-live-roles.md`). The rules it
applies are `compatibility.md`, `launch.md`, and `scoring.md` in this
folder, and the scripts are frozen as `frozen-scripts.md` records.

## Which tasks are drawn

Draw roles for code tasks on every target except Skills: tasks that
change code, tests, checks, or proofs. Do not draw releases,
record-only commits, prose-only tasks, or tasks whose acceptance rests
on the owner's own judgment rather than frozen check commands; the
owner would know which client did the work, so that result cannot be
scored fairly. Screen those with `"ordinary": false` and the reason, or
set their roles as before. A tl session already open keeps its roles.

Before a target's first draw, ask the owner in that session to confirm
that its code tasks are enrolled and that the study may push anchors
for them to the `measurement-anchors` branch of the tarlatan
repository.

## Steps for each task

The commands run from `/Users/ethan/Desktop/tarlatan-runs/measurement`,
each with one JSON object on stdin. The wave is `"w1"`.

1. Run tl's task review and make the edits it leads to. The task file
   is then frozen. Its SHA-256 is the task ID.
2. `python3 -m scripts.enroll intake` with `{"role": "implementer",
   "wave": "w1", "task_id": <ID>}`.
3. `python3 -m scripts.enroll screen` with the same fields plus
   `"target"`, `"criteria"` (the task's criterion kinds in task order,
   such as `["runtime"]`, `["parsing"]`, `["tests"]`, or `["proof"]`),
   `"ordinary"`, `"compatible"` and `"checks_runnable"` (true only if
   tl's preflight and the check commands work for both clients at the
   target's pins), and `"frozen": {"task": <ID>, "checks": <SHA-256 of
   the target config's checkCommands JSON>}`.
4. `python3 -m scripts.enroll draw` with `{"role", "wave", "task_id"}`.
   The output's `client` implements. The other client, its `reviewer`,
   runs every review: the first, those between corrections, and the
   gate, each in a fresh process. The output's `hash` is the receipt.
   Save the output beside the task file as `<task file>.live-draw.json`;
   never write it into the task file, whose hash must not change.
5. Open the tl session with those roles, and name the receipt in its
   opening note or first ruling. The top section of
   `/Users/ethan/Desktop/tarlatan-feedback/RELEASES.md` gives the review
   flags and the close command for enrolled sessions.
6. After the implementer's first attempt is checked, run
   `python3 -m scripts.enroll outcome` with `{"receipt", "committed",
   "required", "regression"}`: whether the attempt was committed, one
   true or false per acceptance check, one per other check, and null for
   a missing record. "Committed" means that tl kept the attempt's end
   tree and recorded the attempt as usable. A git commit is not needed,
   since targets commit only at landing (owner, 2026-12-19, as
   fourth-out's V01 outcomes were already recorded).

The first correction gets its own draw: intake with `"role":
"corrector"` and `"parent_receipt"` set to the implementer's receipt,
screen with `frozen` also holding the `tree`, `packet`, `witnesses`,
and `roundAllowance` hashes, then draw. Compute each the same way on
every target (owner, 2026-12-20): `tree` is the SHA-256 of the output of
`git ls-tree -r <tree>`, where `<tree>` is the session's current tree in
`tl status`; `packet` and `witnesses` are the SHA-256 of the findings
file's bytes and of the witness script's bytes; `roundAllowance` is the
SHA-256 of compact JSON such as `{"allowed":2,"used":0}`. That corrector makes every
later correction in the session, including rounds granted after the
gate.

## Rules

- A draw binds. If the drawn client has no usage left, the task waits.
- Only the owner may opt a task out, change Codex's share (1/2 or 1/3),
  or pause draws, and only before a draw. Log his reason with the
  `opt-out` or `period` command.
- If roles change after a draw anyway, log it with the `deviation`
  command and tell the owner.
- Never open, list, or copy anything under `sealed/` in the measurement
  repository. The scripts read it; agents must not.
- Before each draw, check that `scripts/enroll.py` matches the hash in
  the latest section of `frozen-scripts.md`.
- When you write a correction's packet and witnesses, make each witness
  test only what the packet states. If a witness needs an exact string
  or name, write that into the packet. Once you freeze the witnesses at
  the screen, the scoring script scores each one as written. If you
  later judge a witness narrower than its finding, record the outcome by
  the witness's own wording. Then write a note beside the run with the
  witness, the packet wording, and your reasons, so the report can list
  that outcome (owner, 2026-12-16).
- If a command fails with "live log rolled back" or an anchor error,
  stop and tell the owner. Do not retry around it.
