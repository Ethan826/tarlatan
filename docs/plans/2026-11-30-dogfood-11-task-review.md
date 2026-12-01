# Review of the dogfood-11 task draft (2026-11-30)

A fresh Opus review agent read the first draft of the dogfood-11 task
(test commands in the configuration, the profile, the launch and the
briefs) against 08511e3, read-only, with no git, no test runs and no
client runs, with experiments in a scratch directory (about 194k
tokens).

Blocking: B1, a step's op id is minted at admission, after the profile
and the brief are written, so per-op launcher paths cannot appear in the
allow rule (the plan's Task 2.2 had the same flaw; owner decision); B2,
the draft's removal by `/bin/rm -rf` rests on a false premise: with a
writer swapping a subdirectory for a link to a sentinel, macOS `rm`
emptied the sentinel in 58 of 60 runs (controls: none lost), while Bun's
`rmSync` and Python's `shutil.rmtree` lost nothing; only
`shutil.rmtree.avoids_symlink_attacks` documents a guarantee (owner
decision). The coordinator reran the reviewer's experiment: 10 of 10
runs lost the sentinel, and `/usr/bin/python3` 3.9.6 reports
`avoids_symlink_attacks` True. B3, a removal warning "in the step's
outcome" would change a log schema.

Important: I1, `clientEnvironment` also feeds the reviewer and the
version reads, and an inherited `BASH_MAX_TIMEOUT_MS` could undercut the
raised default; I2, the draft barred every `NODE_*` name in `env`, but the
design's "Network reach" names `NODE_USE_ENV_PROXY`; I3, Node's version
cannot be read without starting a process (owner decision), and paths
must come from the parent environment and the module's own location; I4,
the new typed errors must join `AttemptStop` and be classified; I5, the
process gate and the two-argument `claudeEditingSettings` callers;
I6, removal timing, and the leak after a crash or interruption (owner
decision); I7, brief items the design requires, and the review brief's
sentence following the attempt, not the configuration; I8, the
sandbox's `TMPDIR`, and fixtures produced by the new code; I9, the
profile's second guard and a worktree inside the state directory.

Minor: M1, the scratch root's creation and judgment; M2, Format may not
import Features (the glob options move to Domain), non-empty `files`, an
exact `name` pattern; M3, the `TestLaunch` name already exists; M4, a
working launcher form under macOS `/bin/sh`; M5, the Bash tool's `PATH`
may differ from the client environment's.

The owner's decisions (B1 fixed files per state directory, B2
`shutil.rmtree`, I3 `node --version`, I6 the leak stated) and the
coordinator's text fixes are in the task.
