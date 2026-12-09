# Dogfood-33: a writable temporary directory for the Codex reviewer

## Task

The Codex reviewer runs `codex exec --sandbox read-only
--ignore-user-config ...` (`codexReviewArgv`, `src/domain/profiles.ts`),
so every write is refused, the system temporary directory included. A
check that makes a temporary directory, a zsh here-document or a tool
that writes a cache cannot run; the reviewer applies the stop rule,
writes `Review incomplete:`, and the review is `Unclassified` with its
findings discarded. Pinnule lost two of three Codex gate runs in one
tranche this way; the owner's work machine lost a review (GitHub #7).
The owner made work-losing issues first (2026-12-09).

The design (`2026-12-09-reviewer-tmpdir-design.md`) and its probes
(`research/live/reviewer-tmpdir-probe-2026-12-09.md`, six Codex runs on
0.170.0 and 0.174.0) settled the mechanism: an inline permission profile
passed with `-c`, keeping `--ignore-user-config`, granting `write` on a
per-launch temporary directory only, with the temporary variables
pointing into it. Containment held (worktree, `AGENTS.md`, `.git`, the
common dir, `git commit`, `/tmp`, a sibling directory DENIED;
`apply_patch` rejected), the tool inventory is unchanged, and the
profile also denies `CODEX_HOME`, which today's read-only review can
list (it holds the login).

After this task, a Codex review (session review and task review):

- runs with a fresh temporary directory made for the launch and removed
  after it settles, as the Codex editor's is (`admittedCodexEditing`,
  `src/program/codex-editing-launch.ts:132`);
- has `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX` (zsh's here-documents) and
  `XDG_CACHE_HOME` pointing into it, plus each variable the
  configuration's `reviewerCacheVariables` names;
- runs under the inline profile in place of `--sandbox read-only`;
- has a brief whose stop rule names the temporary directory: put
  temporary files and caches under `$TMPDIR`; a write refused there is
  not expected, and a write refused elsewhere is a denial.

The Claude reviewer is unchanged.

### Input domain

Session reviews and task reviews, Codex and Claude; a scratch root
configured or not; `reviewerCacheVariables` absent, empty, one or
several names, a malformed name (empty, lower case only where the rule
forbids, a name tarlatan already sets such as `TMPDIR`, a duplicate);
the temporary directory made, failing to be made, or failing to be
removed; a review that ends in each outcome.

Out of scope (do not build): keeping an incomplete review's findings
(dogfood-34); the Claude reviewer; any change to the editing profile or
argv; a writable path other than the temporary directory.

### Rulings for this task (do not reopen)

1. **The profile (probe P2).** The review argv drops
   `--sandbox read-only` and adds, before the model flags,
   `-c default_permissions="tl-review"`,
   `-c permissions.tl-review.filesystem={":root"="read","<codex home>"="deny","<tmp>"="write"}`
   and `-c permissions.tl-review.network.enabled=false`, keeping
   `--ignore-user-config`, `--strict-config` and every other flag. The
   paths are checked as the editing profile checks its own (plain
   absolute paths; the temporary directory outside the worktree, both
   git directories and the Codex home, ignoring letter case; refused
   `ProfilePathUnsafe` before launch). The rendering lives in Domain or
   Format beside `codexReviewArgv`; the review argv's tests compare it
   byte for byte.
2. **The temporary directory.** Made after admission, under the scratch
   root (or the system default the editor uses), named
   `<sessionId>.<opId>.` for a session review and `task-review.<opId>.`
   for a task review, mode 0700, and removed after the launch settles,
   with the editor's `removedScratch` behavior on a failed removal.
3. **The environment.** `TMPDIR`, `TMP`, `TEMP` set to it;
   `TMPPREFIX` to `<tmp>/zsh`; `XDG_CACHE_HOME` to `<tmp>/cache`; and
   each name in `reviewerCacheVariables` to `<tmp>/cache/<NAME>`.
4. **`reviewerCacheVariables` (owner, 2026-12-09: a configured list,
   empty by default).** An optional list of environment variable names
   (`[A-Z_][A-Z0-9_]*`, 1 to 64 characters), no duplicates, none of
   `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX`, `XDG_CACHE_HOME`, `HOME`,
   `CODEX_HOME` or `PATH`; otherwise `ConfigUndecodable` naming the
   index. Not part of the target binding. Example in the docs:
   `["GOCACHE", "GOLANGCI_LINT_CACHE"]`.
5. **The brief.** The Codex review brief's and the task review brief's
   sandbox sentence names `$TMPDIR` as writable and the stop rule's
   exception becomes: temporary files and caches go under `$TMPDIR`; a
   write refused anywhere else is a denial. Claude's review brief is
   unchanged.
6. **No new pin, no new event.** The review profile changes, so the
   coordinator records the probes as its E1 and E2 (done). The log, the
   status output and the target binding are unchanged; a patch.
7. **Who runs what** as dogfood-32 ruling 5 (prerequisites included);
   the base is the commit that lands dogfood-32; no live run beyond the
   probes already made.
8. **Existing tests** as dogfood-32 ruling 6: the review argv goldens
   (Codex session review and task review) and the Codex review brief
   goldens change by the listed parts only; each listed with its line.
9. **Effect style** as dogfood-31 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The review argv, session and task review: no `--sandbox`; the three `-c` profile arguments in order with the launch's paths; every other argument equal to the base's; a path the check refuses fails `ProfilePathUnsafe` before anything is launched. | `--sandbox read-only` left in (which overrides the profile); the worktree granted `write`. |
| Through Program with a fake Codex that records its environment and argv: the temporary directory exists during the launch, is 0700 and lies under the scratch root; the five variables and each configured cache variable point into it; it is gone after the launch settles, for each outcome; a failed removal is reported as the editor's is. | A shared directory across launches; the directory left behind; a cache variable unset. |
| Decoding `reviewerCacheVariables`: absent and `[]` decode to empty; `["GOCACHE"]` decodes; a lower-case name, an empty name, a 65-character name, `TMPDIR`, `PATH` and a duplicate each refuse naming the index. | Any string accepted; a reserved name accepted. |
| The brief: the Codex session review and task review briefs name `$TMPDIR` and the new stop-rule exception; Claude's review brief is byte for byte the base's. | The Claude brief changed; the old exception left beside the new. |
| Claude reviewer unchanged: argv, environment and brief equal the base's. | The Codex profile applied to Claude. |
| *Guard:* every existing review, task review and brief test keeps its assertions, with ruling 8's updates only. | A regression elsewhere. |

### Steps

1. Read `AGENTS.md`; load the vendored skills. Do not edit `AGENTS.md`,
   `CLAUDE.md`, the lint configuration or `.claude/`.
2. Read the design, the probe record and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`.
4. Documentation: `README.md` (`reviewerCacheVariables`),
   `docs/how-it-works.md` (the review profile, the temporary directory,
   the brief), `docs/codex-only-target.md` (Go caches), the layer
   READMEs, the CHANGELOG under "Unreleased" (crediting Pinnule's report
   and #7; noting the review can no longer read `CODEX_HOME`).
5. The coordinator: the full suite, the base run, the mutations
   (`--sandbox` kept; the worktree writable; the directory shared or
   left behind; a cache variable unset; a reserved name accepted; the
   Claude brief changed), each with its killing test.

### Rules

As dogfood-32's Rules.

### Done when

As dogfood-32's.

### Owner answers (2026-12-09)

Work-losing issues first; the probes authorized and run; the extra
cache variables come from a configured list, empty by default.
