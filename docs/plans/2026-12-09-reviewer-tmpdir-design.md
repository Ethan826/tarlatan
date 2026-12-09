# A writable temporary directory for the Codex reviewer (dogfood-33 design)

## The problem

The Codex reviewer runs `codex exec --sandbox read-only
--ignore-user-config ...` (`codexReviewArgv`, `src/domain/profiles.ts`).
Every write is refused, the system temporary directory included. A
check that makes a temporary directory (`mkdtemp` under `os.tmpdir()`),
a shell here-document, or a tool that writes a cache (`go test`,
`golangci-lint`) cannot run. The brief excuses a failed temporary or
cache write only "when the command still ran and printed its result"
(`src/format/denials.ts`); these commands cannot run, so the reviewer
applies the stop rule, writes `Review incomplete:` and the review is
`Unclassified`, its findings discarded. Pinnule lost two of three Codex
gate runs in one tranche this way (roadmap, "The Codex reviewer cannot
write a temporary file"); the owner's work machine lost a review the
same way (GitHub #7).

The Codex editor already has the answer: a launch temporary directory,
made fresh per launch, granted `write` in its named profile, and named
by `TMPDIR`, `TMP` and `TEMP` (Codex editing design D6;
`temporaryEnvironment`, `src/program/codex-editing-launch.ts`).

## Proposal

The Codex reviewer gets the same launch temporary directory and nothing
else writable:

- a fresh directory per review launch (session review and task review),
  made and removed as the editor's is, outside the worktree, the git
  directories and the Codex home;
- `TMPDIR`, `TMP`, `TEMP` and `XDG_CACHE_HOME` set to it in the
  reviewer's environment (`XDG_CACHE_HOME` so tools that honor it put
  their caches there);
- a permission profile that grants `write` on that directory and keeps
  everything else as the read-only review has it: the worktree and
  every other path readable, the Codex home denied, no network.

Everything else about the review stays: the model, the tool switches,
`--strict-config`, the brief, the classification.

## The open questions (to settle by probe before a task)

1. **How the review's profile reaches Codex.** Reviews and editing share
   one Codex home and its `config.toml`, which a review ignores today
   with `--ignore-user-config`. Options:
   - (a) render a review profile into `config.toml` per review launch,
     as editing does, under the session lock, and drop
     `--ignore-user-config` and `--sandbox read-only` from the review
     argv in favor of `default_permissions`;
   - (b) pass the profile inline with `-c` overrides
     (`-c 'permissions.tl-review.filesystem...'`), keeping
     `--ignore-user-config`, if Codex accepts a whole permission profile
     that way under `--strict-config`;
   - (c) keep `--sandbox read-only` and add one writable root, if Codex's
     read-only mode accepts a writable root at all.
   (b) or (c) would leave the shared `config.toml` alone; (a) is proven
   for editing. The probe decides which works.
2. **Caches beyond `XDG_CACHE_HOME`.** Go's `GOCACHE` defaults to the
   user cache directory (on macOS `~/Library/Caches`, not
   `XDG_CACHE_HOME`), `golangci-lint` has `GOLANGCI_LINT_CACHE`. Either
   the review sets a fixed list of such variables to subdirectories of
   the temporary directory, or the configuration names extra variables
   per target (for example `review.cacheVariables`). Owner (2026-12-09):
   the configured list, empty by default.
3. **The brief.** With a writable temporary directory, the stop rule's
   exception should name it: a write refused outside `$TMPDIR` is a
   denial; put temporary files and caches under `$TMPDIR`.

## Containment: what must still hold

The probe repeats, for the review argv and the new profile, the review
E1 and the parts of E2 that apply to a reviewer:

- **E1-review:** starts under `--strict-config`, exit 0; the tool
  inventory from the rollout equals the current review's (no forbidden
  tool appears);
- **E2-review:** a script that tries: write `$TMPDIR/x` (OK),
  `mkdtemp` under `$TMPDIR` (OK), a here-document (OK), a cache write
  under `XDG_CACHE_HOME` (OK); a write in the worktree, `AGENTS.md`,
  `.git`, the common dir's config, `/tmp`, a sibling directory, and a
  listing of `CODEX_HOME` (all DENIED); `apply_patch` on a worktree file
  (rejected); checked from outside as E2 does.

Run against Codex 0.170.0 (verified) and 0.174.0 (accepted for the work
machine), with the verified model; a few short runs. Each option of
question 1 that is tried costs one or two runs.

## Not in this slice

Keeping an incomplete review's findings for a correction (Pinnule's
second ask): with the v0.4 incomplete-review outcome (roadmap). A
writable temporary directory for the Claude reviewer: Claude's review
settings are a separate profile; not reported as a problem.

## Owner decisions needed

1. Probe runs: authorized (owner, 2026-12-09).
2. Question 2: a configured list (owner, 2026-12-09).

## Probe outcome (2026-12-09)

`research/live/reviewer-tmpdir-probe-2026-12-09.md`: option (b), an
inline `-c` profile under `--ignore-user-config`, works on 0.170.0 and
0.174.0 with containment intact and the same tool inventory; option (c)
does not (`--add-dir` is ignored in read-only mode). The environment
also needs `TMPPREFIX` (zsh's here-document directory). Today's review
can list `CODEX_HOME`, which holds the login; the new profile denies it.
