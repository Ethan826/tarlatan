# Review of the `tl task review` design (2026-12-02)

A fresh Opus review agent read the first draft against the code,
read-only, with one experiment (Effect Schema ignores unknown keys)
(121,454 tokens).

Blocking: B1, the yes-or-no `raisesLogFormat` would stamp a log 3 on an
ordinary v0.2 event, so v0.2.x would refuse readable logs; B2, rulings
keyed by digest are lost at the first edit, the normal flow; B3, the
attempt machinery needs an open session, so a task review needs its own
launch protocol. Important: I1, quota and `--waive` contradicted "no
grant"; I2, the command's rules; I3, "at HEAD" was in name only (Codex
reads the working tree; HEAD moves); I4, the digest must be of the
published copy, and `TaskRulingAdded` needs the path; I5, the copied
rulings' order, ids and supersedes, and a silently dropped field in
v0.2.x; I6, only a usable review counts; I7, Claude has no read-only
profile; I8, includes embedded in one argv element pass Linux's 128 KiB.
Minor: M1 to M8 (flat state files, usage undefined, crash visibility,
binding `required`, the denial wording for reviewers, no task
`overrule`, the refusal's exit code, identical files).

Owner rulings (2026-12-02): rulings carry forward by path (B2); no
pacing, no `--waive` (I1); Codex only in v0.3.0 (I7); task reviews may
run while a session is open. Coordinator's call: `required` not bound
(M4). The rest are folded into the design.
