# Dogfood-40b2: `tl account`, what justified each step

## Task

Dogfood-40b1 made `tl account` walk a session's tree events and print,
for every path, each event that changed it. This task adds why: for the
implementer, the task; for a correction, the findings it answered, the
ones the owner left out, and the owner's notes; for a logged change, its
note and the findings it names; and, with `--to <rev>`, what a landing
commit changed beyond the session. With it the owner can hand someone the
diff and the reason for every file in it (owner, 2026-12-12 and 13).

Design: `docs/plans/2026-12-13-dogfood-40-convergence-design.md`,
revision 3, "What justified each step", with its two adversarial reviews
in `docs/plans/2026-12-13-dogfood-40/`. This half answers dogfood-40b's
task review (`mxmf88w4-l0iaoq`) F3, F4, F5, F9 and F10.

Read those, dogfood-40b1's task and its code; then
`src/program/findings-file.ts` (`findingsCopyPath`, `ownerFindings`),
dogfood-40a's contract (`findingsFileParts` in
`src/format/findings-file.ts`, `src/features/findings-file-judged.ts`),
`src/domain/session-events.ts` (`HandoffApproved`, its findings digest),
`src/program/stopped-review-judged.ts` and
`src/features/stopped-review-fact.ts` (a stopped review's reported
findings), `src/domain/findings.ts` (a recorded finding's `file`), and
the overrule and ruling events.

### Input domain

Corrections given: a copy satisfying dogfood-40a's contract; a free-form
copy written before 0.3.11; a copy under a legacy name (in the state
directories today: `<sid>.<op>.findings.md`, `<sid>.findings-<n>.md`,
`<sid>.round1-findings.md`, beside the current
`<sid>.<op>.<sha256>.findings.md`); a copy whose file name names another
digest; no copy at all. Corrections after a usable review and after a
stopped review. A copy whose `File:` line differs from the recorded
finding's `file`, or omits it. Findings answered, left out, overruled.
Logged changes whose notes name qualified finding ids. Landings with
`--to` on a branch that moved (dogfood-38 landed `eec0031` after others'
commits).

Out of scope (do not build): settlement of findings (dogfood-41); any
new event or log format change; anything written by `tl account`; a
scope alarm.

### Carried from dogfood-40b1 (owner, 2026-12-13)

Overruled there and carried here, each to be fixed with its test:

- The walk caches a `KeptAtChange` without checking that a
  `ChangeRecorded` consumes it, so a malformed log with an unmatched
  change snapshot passes without reading that tree; stop on it (re-gate
  `mxmniwkq-g2b3o1` F1).
- The rename-then-edit-then-delete case and the two Unicode spellings are
  tested below the CLI only; drive them through the CLI (re-gate F2).
- `test/program/production-account-reads.test.ts` does not wrap
  `node:fs`, so a direct read of the worktree, the ledger or a client
  home goes undetected (review `mxmngsce-r5cvar` F1; the verifier's
  m16b).
- Full 40-character ids are enforced only by git's arguments, not by the
  decoder (m10b).
- Review `mxml0ey0-tof2hb` F1's op-id matching has no test of an
  interleaving (one op's end tree kept while another's is awaited)
  (f1-adjacency).

### Rulings for this task (do not reopen)

1. **Finding the copy (task review F3).** A correction's copy is the
   file in the state directory whose SHA-256 equals the findings digest
   its `HandoffApproved` records, searched among every file whose name
   holds `findings` and ends `.md` (the drafts and incomplete-findings
   files included). A file's name is never trusted: a copy named for one
   digest but holding another bytes is not that copy. Whether a copy
   satisfies the contract is decided by applying dogfood-40a's contract
   to it, never by its age or name; one that does not is printed whole,
   labeled "free-form", and is not incomplete on that account. No copy
   with that digest is a row "findings copy missing", which makes the
   account incomplete (exit as dogfood-40b1 ruling 7).
2. **Which findings, and their paths (F4).** The findings a correction
   could answer are, after a usable review, those its `FindingsRecorded`
   holds; after a stopped review, those its handoff reports at the
   recorded digest, never the editable copy. The path a finding names is
   the recorded finding's `file`, with a trailing `:<digits>` removed; a
   copy's edited `File:` line, when it differs or is missing, is shown
   beside it as edited, never in its place.
3. **What is shown (F5).** For the implementer: the task's path and
   recorded digest, and the session's "present at open" paths as prior
   work. For a correction: each answered finding by qualified id and
   recorded severity; each finding of the corrected review the copy left
   out, as "left out"; the owner's notes verbatim; and per path the
   answered findings whose path names it (a directory as a prefix). For
   a logged change: its note, and each qualified finding id the note
   names, shown beside that finding. A finding answered and not
   overruled reads "answered by correction N; not overruled; no
   settlement recorded", an overruled one "overruled" with its ruling;
   none reads "open". Dogfood-40b1's net-zero and exclude rows are kept.
4. **`--to <rev>` (design; F9).** The landed commit's own diff
   (`rev^..rev`, through dogfood-40b1's raw read) is compared with the
   session's final tree path by path and by content: a path the commit
   changes that the session did not, or to other content, is "landed,
   not in the session"; nothing else is.
5. **Landing (F10).** `docs/coordinating.md` states that the landing
   coordinator runs `tl account --to <landed rev>` and puts its output
   in the slice's record, and that an incomplete account lands only with
   the owner's OK, recorded there.
6. **Documentation and who runs what.** As dogfood-40b1's rulings 8 and
   9, with the live-log run covering corrections given legacy-named and
   free-form copies.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A copy under each legacy name is found by digest; a file named for the right digest but holding other bytes is not taken; no match is "findings copy missing" and exit nonzero. | A lookup by name; a copy trusted by its file name. |
| A contract-satisfying copy shows answered and left-out findings and the notes verbatim; a free-form copy is printed whole and the account is not incomplete for it. | Left-out findings dropped; notes summarized; free-form treated as incomplete. |
| After a stopped review, an id added to the editable copy is not shown as answered. | The copy as its own authority. |
| A finding's path is its recorded `file`; an edited or missing `File:` line is shown beside it. | The edited line replacing the recorded path. |
| The implementer row shows the task's path and digest; a logged change naming `<op>:F2` appears beside F2. | A task row with no digest; a note's id ignored. |
| An answered, not overruled finding never reads "open"; an overruled one shows its ruling. | "open" for an answered finding. |
| `--to` on a landing whose parent is not the session's base marks only that commit's extra paths, and a path both changed to different content. | Other commits on the branch blamed; a same-path, other-content change missed. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the design note, both reviews, dogfood-40b1's task and code,
   and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines.
4. Documentation (ruling 6).
5. The coordinator, with mutations: a copy found by name; a file name
   trusted; the editable copy as a stopped review's authority; the
   edited `File:` line used as the path; left-out findings dropped;
   "open" for an answered finding; `--to` comparing whole trees or paths
   only; free-form counted as incomplete.

### Rules

As dogfood-40b1's Rules.

### Done when

- Every fact has its test, written before its code, labeled new
  behavior or regression guard, with any base stub listed.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Practice for this session (owner, 2026-12-13)

As dogfood-40b1's.
