# Wave 1 compatibility rules

A task on an enrolled target is compatible, and the coordinator may
screen it as eligible, when all of these hold before its draw:

1. Its target is not in `liveExcludedTargets` in `study.json` (Skills).
2. It is ordinary work: it changes the target's code, tests, or checks,
   and it is not a release, a record-only commit, or a task that only
   edits prose.
3. Its task file, acceptance criteria, and check commands are frozen,
   and the coordinator has recorded their SHA-256 hashes at screening.
4. Both clients can run its checks on this Mac: tl's preflight passes
   for each client at the pins in the target's tl configuration.
5. The wave's models and effort, below in `launch.md`, are unchanged.
