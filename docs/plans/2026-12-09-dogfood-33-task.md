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
  on every exit once it is made, as the Codex editor's will be
  (`admittedCodexEditing`, `src/program/codex-editing-launch.ts:132`;
  ruling 2);
- has `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX` (zsh's here-documents) and
  `XDG_CACHE_HOME` pointing into it, plus each variable the
  configuration's `reviewerCacheVariables` names;
- runs under the inline profile in place of `--sandbox read-only`;
- has a brief whose stop rule names the temporary directory: put
  temporary files and caches under `$TMPDIR`; a write refused there is
  not expected, and a write refused elsewhere is a denial.

The Claude reviewer is unchanged.

### Input domain

Session reviews (Codex and Claude) and task reviews (Codex only); a
scratch root present or absent (`HOME` unset); `reviewerCacheVariables`
absent, empty, one or several names, a malformed name (empty, lower
case, a bad first or later character, too long, not a string, a
reserved name, a reserved prefix, a duplicate at any index) or a
non-array value; the temporary directory made, failing to be made
(including after `mkdtemp` succeeds), or failing to be removed; the
client failing to start, the recording after exit failing, an
interruption; a review that ends in each outcome.

Out of scope (do not build): keeping an incomplete review's findings
(dogfood-34); the Claude reviewer; any change to the editing profile or
argv (the editor's cleanup becoming a finalizer, ruling 2, is the only
change the editor sees); a writable path other than the temporary
directory; moving admission after scratch creation (ruling 2).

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
   `ProfilePathUnsafe` before launch). **Checked as the editor checks
   (task review F3, coordinator):** both commands pass the full
   recorded git identity (worktree, git directory, common directory),
   not the worktree alone (`src/program/task-review-checks.ts:56`);
   overlap is refused in both directions (the temporary directory
   inside a protected path, or a protected path inside it), by
   `liesInByTextOrIdentity` (`src/domain/path-containment.ts:145`):
   case-folded text and, for existing paths and their ancestors, device
   and inode, so a symlink alias (`/var`, `/private/var`) and a macOS
   firmlink, which `realpath` leaves in place
   (`src/domain/path-containment.ts:12`), cannot slip past (task review
   2, F2). A sibling that only shares a prefix (`<wt>-x`) is allowed.
   The check runs twice: on a stand-in path under the prepared scratch
   root, as the editor's `profile-check` stand-in does, before the
   directory is made; and on the made directory itself, by identity,
   before the client starts. On a refusal no temporary directory is
   made (or the made one is removed) and no client starts; preparing
   the scratch root may already have made the root and its `removed/`,
   as the editor's preparation does.
   **Layers (F9):** Format renders the inline TOML and owns
   `ProfilePathUnsafe`; Program passes the rendered arguments into the
   Domain argv builder, and Domain imports nothing from Format. The
   review argv's tests compare both captured production argvs to
   independently written expected bytes, the three arguments inserted
   immediately before the model flags.
2. **The temporary directory.** Made after admission, under the
   prepared scratch root (`preparedScratchRoot`), named
   `<sessionId>.<opId>.` for a session review and `task-review.<opId>.`
   for a task review, mode 0700, with the editor's `removedScratch`
   behavior on a failed removal. **No root (owner, 2026-12-09, F2):** as
   the editor does: with `HOME` unset the launch is refused with the
   editor's `homeUnset` error before the client starts; there is no
   system-temporary fallback. Only a launch that reaches scratch
   preparation can be refused so: in production, with neither `HOME`
   nor `ledgerDir`, setup already refuses `ConfigUndecodable`
   (`src/format/config-paths.ts:51`); the `homeUnset` fixture sets
   `ledgerDir`. **Cleanup on every exit (owner, F4; owner, task review
   2, F1):** once `mkdtemp` succeeds, the removal runs as a finalizer
   (`Effect.acquireRelease` or `Effect.ensuring`) whenever the client
   never started or is known to have exited: success, a preparation
   step failing after the directory is made (launch files, profile), the
   client failing to start, and a failure after its exit is observed
   (recording, settling). When the client may still be running (an
   interruption or a failure after spawn and before its exit is
   observed, such as the `Launched` append), the directory is left in
   place and one line on stderr names it; the client is detached by
   design and nothing signals it or waits for it
   (`src/runtime/spawn.ts:9`). The same rule replaces the shared
   success-only hook (`src/program/attempt.ts:158`) for all its users:
   the Codex editor, Claude editing with test commands
   (`src/program/test-launch-admitted.ts:144`) and the reviews.
   Sweeping left directories is a roadmap item. If `chmod` or `lstat`
   fails after `mkdtemp`
   (`src/runtime/test-launch-files.ts:126`), the step removes the empty
   directory it made before failing, and names a failed removal in its
   reason. **A failed creation (owner, F4):** for a session review,
   admission is already recorded and any waiver used, as for the editor
   today; the failure is the existing `TestLaunchFilesFailed` naming the
   path, so the owner sees the cause. Moving admission after creation
   is its own slice. A task review has no pacing admission or waiver
   (task review 2, F3): its directory is made after the brief is
   published and before `TaskReviewIntended` and the launcher record
   are appended (`src/program/task-review.ts:128`), named from the
   intended op id, so a failed creation appends nothing; if the append
   fails, the client never started and the directory is removed.
   Under dogfood-28's presumed set, preparing the root and making the
   directory are preparation, as for the editor.
3. **The environment.** `TMPDIR`, `TMP`, `TEMP` set to it;
   `TMPPREFIX` to `<tmp>/zsh`; `XDG_CACHE_HOME` to `<tmp>/cache`; and
   each name in `reviewerCacheVariables` to `<tmp>/cache/<NAME>`.
4. **`reviewerCacheVariables` (owner, 2026-12-09: a configured list,
   empty by default).** An optional list of environment variable names
   (`[A-Z_][A-Z0-9_]*`, 1 to 64 characters), no duplicates, none of
   `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX`, `XDG_CACHE_HOME`, `HOME`,
   `CODEX_HOME` or `PATH`, and none starting `GIT_`, `CODEX_` or
   `OPENAI_` (owner, 2026-12-09, F10: the reviewer's environment strips
   those prefixes, `src/features/client-environment.ts:26`, and
   configuration may not put them back); otherwise `ConfigUndecodable`
   naming the index. Not part of the target binding: changing only the
   list leaves the binding's bytes unchanged. Example in the docs:
   `["GOCACHE", "GOLANGCI_LINT_CACHE"]`.
5. **The brief.** The Codex review brief's and the task review brief's
   sandbox sentence names `$TMPDIR` as writable and the stop rule's
   exception becomes: temporary files and caches go under `$TMPDIR`; a
   write refused anywhere else is a denial. **Placement (task review 2,
   F5):** in a Codex session review brief the new sentence and exception
   are the Codex review variant of the "Denials" section's text
   (`src/format/brief.ts`, `texts.denials`); in the task review brief,
   the `$TMPDIR` permission is in "Where you read" and the exception in
   "If something is denied" (`src/format/task-review-brief.ts:142`).
   Each launch's test asserts that the launch selects its variant.
   **The task review's read
   scope (F5):** its "Read only inside it and the include files ...
   Change nothing." passage (`src/format/task-review-brief.ts:164`)
   becomes: read only inside the worktree and the include files; you
   may create, write and read temporary files under `$TMPDIR` and
   nowhere else; change nothing else. A write refused under `$TMPDIR`
   is a denial under the shared rule (stop, report it, end with the
   incomplete marker), not a reason to write elsewhere. Read routing,
   the marker and the sections keep their place. The denial rules stay
   defined in one place (`src/format/denials.ts`): the Codex briefs
   share the new variant and Claude's keeps its bytes. Claude's review
   brief is unchanged.
6. **No new pin, no new event.** The review profile changes, so the
   coordinator records the probes as its E1 and E2 (done). The log, the
   status output and the target binding are unchanged; a patch.
   **What the probes show (F6):** probe P2 used the profile name `tlr`
   and the verified model, and recorded the containment results and the
   unchanged tool inventory. They did not record a network attempt, a
   configured Go cache variable reaching a tool, or production's
   `--output-last-message` and rollout collection under the profile.
   The fake-client tests cover the argv and the client's environment.
   **Live acceptance before close (owner, task review 2, F4):** the
   editing design requires one exec run of a new review argv before it
   ships (`docs/plans/2026-12-07-codex-editing-design.md:482`). Before
   `close --finished`, the coordinator makes two live Codex runs from
   the slice's build: a task review of this task file (the task review's
   staging output, `--output-last-message` and rollout), and the
   captured production session-review argv run through `codex exec` on a
   scratch copy (the session output path, `src/program/attempt-files.ts`,
   and rollout), each recording that the scratch variables reached a
   tool and that a write outside `$TMPDIR` was denied. The loop's own
   reviews run `tl` from the main checkout and do not exercise the
   slice.
7. **Who runs what** as dogfood-32 ruling 5 (prerequisites included:
   `node_modules`, Bun 1.4.5, `python3`, Node 26, usable temporary
   directories, readable git metadata, writable `src/`, `test/`,
   `docs/`, `README.md`, `CHANGELOG.md` and `site/`). **Base (F1):**
   fe5c0d1, dogfood-32's slice (main 37926df adds only its record); the
   task was reviewed at a720c4d. The handoff names, per new file, the
   expected result at the base. No live run beyond the probes already
   made and ruling 6's two acceptance runs.
8. **Existing tests (F8)** as dogfood-32 ruling 6. New cases in new
   files. Allowed surgical updates, each listed with its line: the
   review argv goldens (Codex session review and task review) and the
   Codex review brief goldens, by the listed parts only; the argv
   call-site fixtures (`test/program/assisted-cycle-fixtures.ts:54`);
   the exact environment assertions gain the scratch variables and keep
   every filtering check
   (`test/program/review-environment-launch.test.ts:67`,
   `test/program/test-launch-review-commands.test.ts:59`); the
   shared-denial test asserts the rules are defined centrally, the Codex
   briefs share the new variant and Claude keeps its bytes
   (`test/format/denials.test.ts:147`); the decoded-config equality
   gains the empty default (`test/format/tarlatan-config.test.ts:35`);
   harnesses get explicit scratch roots where needed
   (`test/program/session-harness-git.ts:147`). **Also (task review 2,
   F6):** the direct argv callers gain the rendered-profile input
   (`test/domain/codex-model-argv.test.ts:32`,
   `test/program/codex-home-config-toml.test.ts:60`); the v0.3.1
   captured-argv comparison accounts for the profile delta and keeps
   its model-only assertion (`test/program/codex-model-review.test.ts:73`);
   `test/program/production-review.test.ts:84` derives its expectation
   from the production builder, so the independent argv oracle lives in
   a new test; the production CLI harness gets a fixture-local `HOME`
   (`test/program/production-harness-run.ts:69`); the task read-scope
   golden changes by the new sentence only
   (`test/format/task-review-brief.test.ts:44`). **Size (F9):**
   `task-review.ts` is at 250 lines and the config decoder, review brief
   and profiles modules are close; focused extractions are allowed; new
   exports are TSDoc'd and TypeDoc-clean.
9. **Effect style** as dogfood-31 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The review argv, session and task review, each captured from production wiring: equal to independently written expected bytes, with no `--sandbox` and the three `-c` profile arguments immediately before the model flags. Refusals, each failing `ProfilePathUnsafe` naming the offending path, with zero reviewer starts and no temporary directory: a relative or malformed path; the temporary directory inside the worktree, the git directory, the common directory or the Codex home, and each of those inside it, in a different letter case; a protected path reached through a symlink alias (resolved by `realpath`) and one by identity only (a fixture where text differs and device and inode match). A sibling sharing a prefix (`<wt>-x`) is allowed. | `--sandbox read-only` left in (it overrides the profile); the worktree granted `write`; overlap checked in one direction only; a task review checked against the worktree alone. |
| Through Program with a fake Codex that records its environment and argv: the directory exists during the launch, is 0700 and lies under the scratch root with the launch's prefix; two launches get distinct paths, including after the first is removed; `TMPDIR`, `TMP`, `TEMP` equal it exactly, `TMPPREFIX` and `XDG_CACHE_HOME` equal their exact paths, overriding inherited values; two configured cache variables, set through the production config wiring for both a session review and a task review, equal exactly `<tmp>/cache/<NAME>`, overriding inherited values. | A shared directory across launches; an inherited `TMPDIR` winning; a cache variable unset or two sharing a path. |
| Lifecycle, for a review, the Codex editor and Claude editing with tests: the directory is gone (and not left under `removed/`) after each outcome, after a preparation step fails once it is made, after the client fails to start, and after the recording after exit fails. With a fake client held live, an interruption leaves the directory in place with the stderr line naming it, and the client still sees it; the directory is never removed before the client's exit is observed. A failure before `mkdtemp`, a `chmod` and an `lstat` failure after it, and a failed removal of the partly made directory each fail naming the path and cause, with zero starts and no directory; for a session review the admission and waiver state match today's, for a task review the log gains nothing. A failed removal gives the editor's warning. With `ledgerDir` set and `HOME` unset the launch is refused `homeUnset` and no client starts. | Removal on the success path only; removal while the client runs; the partly made directory left behind; a task review appending before creation; a fallback to the system temporary directory. |
| Decoding `reviewerCacheVariables`: absent and `[]` decode to empty; `["GOCACHE"]` and valid names of 1 and 64 characters decode; each refuses naming its index: a lower-case and a mixed-case name, a bad first character (`1A`), a bad later character (`A-B`), an empty name, a 65-character name, a non-string element, every reserved name, `GIT_DIR`, `CODEX_X`, `OPENAI_KEY`, and a duplicate at a later index, each placed after a valid name as well as first, with the exact `reviewerCacheVariables[i]` diagnostic; a non-array value refuses. | Any string accepted; a reserved name or prefix accepted; only the first element checked. |
| The briefs: the rendered Codex session review and task review briefs equal their full expected text, with the marker, read routing and sections in place and the new text where ruling 5 places it; each launch selects its variant; the task review's scope allows `$TMPDIR` only. | The Claude brief changed; the old exception left beside the new; "Change nothing" kept unqualified. |
| Claude unchanged: a Claude review with a configured cache list and a scratch root that would refuse a Codex launch runs with argv, environment and brief equal to independently written base expectations, and makes no scratch-preparation call or write. | The Codex profile or variables applied to Claude; Claude sharing the Codex preparation step. |
| *Guard:* the existing review, task review and brief tests keep their assertions (checked by diff against fe5c0d1) and pass at the base, with ruling 8's updates only; changing only `reviewerCacheVariables` leaves the target binding's bytes unchanged; with a non-empty `config.toml` seeded, a review makes no write to it during the launch (observed, not only its final bytes). | An existing assertion weakened; the cache list entering the binding; the review writing Codex's shared config. |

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
5. The coordinator: the full suite, the base run, the mutations, each
   with the assertion that kills it named in the handoff: `--sandbox`
   kept; the worktree writable; overlap checked one way only; the task
   review checked against the worktree alone; the directory shared;
   removal on the success path only; removal while the client may run;
   a task review appending before creation; a cache variable unset; a reserved
   name or prefix accepted; only the first list element checked; the
   Claude brief changed; the task review's "Change nothing" left
   unqualified.

### Rules

As dogfood-32's Rules.

### Done when

As dogfood-32's.

### Owner answers (2026-12-09)

Work-losing issues first; the probes authorized and run; the extra
cache variables come from a configured list, empty by default.

### Task review (2026-12-09)

Run `task-review.mxgby4em-u9t3m7` (`2026-12-09-dogfood-33-task-review.md`):
ten findings, seven major. The owner ruled F2 (no fallback: refuse as
the editor does), F4 (cleanup as a finalizer on every exit, the editor
included; a failed creation costs the admission as today, the error
naming the cause) and F10 (the `GIT_`, `CODEX_` and `OPENAI_` prefixes
refused). The coordinator answered F1 and F6 (rulings 6 and 7), F3 and
F9 (rulings 1 and 8), F5 (ruling 5), F7 (the tests table and step 5)
and F8 (ruling 8).

Run `task-review.mxgcq7s0-wl5gk1` (`2026-12-09-dogfood-33-task-review-2.md`):
six major findings. The owner ruled F1 (remove only when the client
never started or has exited; otherwise leave the directory and name it;
no signal, no wait; one rule for every user of the shared hook) and F4
(two live acceptance runs from the slice's build before close). The
coordinator answered F2 (ruling 1), F3 (ruling 2), F5 (ruling 5 and the
tests table) and F6 (ruling 8).
