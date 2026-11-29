# Review of the dogfood-9 task draft (2026-11-29)

A fresh Opus review agent read the first draft of the dogfood-9 task (a
controlled environment for the Codex reviewer) against 293bf03,
read-only, with no git, no test runs and no client runs (192,819
tokens). The coordinator brought five product decisions to the owner,
ran an owner-authorized probe of the proposed argv (recorded in
`research/live/codex-discovery-2026-11-29.md`), and wrote every finding
into the task.

Blocking: B1, the Codex version pin lives in each configuration, not in
Domain (now a verified-profile constant, and an owner ruling on a
differing pin); B2, the argv's order and quoting were not written out;
B3, the environment is built once for every role (now a `LaunchPlan`
member and a pure Features function); B4, the rollout step had no
effectful place before batch F and no failure rule; B5, the Codex
decoder does not carry `thread_id`, which real raw output has.

Important: I1, git's home judgment refuses any non-empty directory, so
the Codex home needs its own; I2, planted instruction files (owner
decision); I3, when the home is prepared and whether status reports it
(owner decision); I4, existing tests the change breaks; I5, which
rollout path is recorded; I6, status's three cases; I7 and I8, claims
about Codex no unit test can check (now confirmed by the probe); I9,
inherited `CODEX_*` and `OPENAI_*` variables (owner decision); I10, the
`.agents/skills` link's scope and whether Codex follows it (the probe:
it does); I11, the reading list; I12, a free-text reason instead of a
closed vocabulary. Minor: M1 to M5 (citations, stdin already closed, the
link outside the gates, counterexamples, READMEs).

Owner rulings (2026-11-29): a configured Codex pin other than the
verified version refuses `review` only; planted `AGENTS.md`,
`AGENTS.override.md`, `config.toml` or skills directories refuse a
review; the home is prepared only on the review path and judged
read-only by status; the reviewer drops every `CODEX_*` and `OPENAI_*`
variable; the reviewer has its own login, made once by the owner into
tarlatan's home with file storage pinned (Codex's answer, 2026-11-29:
refresh tokens rotate in 0.170.0, so a copy is unsafe; a symbolic link
is supported, but a shared grant risks two simultaneous refreshes).
