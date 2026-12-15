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
- The decoder accepts two abbreviated ids of equal length: its only
  abbreviated-id test pairs a 7-digit id with a 40-digit one, which
  "ids of different lengths" refuses first, so the full-width rule is
  never exercised (the verifier's surviving m10b; task review F7). Add
  equal-length invalid-width cases for each side, keeping the 40- and
  64-character contract.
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
   account incomplete (exit as dogfood-40b1 ruling 7). Only regular
   files directly in the configured state directory are candidates,
   judged by `lstat` (as `src/program/status-context.ts:67`): a link,
   a FIFO or anything else is skipped unread. A failure to list the
   directory or read a candidate is a row naming the path and the error,
   and makes the account incomplete (task review F2).
2. **Which findings, and their paths (F4).** The findings a correction
   could answer are, after a usable review, those its `FindingsRecorded`
   holds; after a stopped review, those its handoff reports at the
   recorded digest, never the editable copy. When that handoff is
   missing, or its bytes do not match the recorded digest, or its
   findings cannot be read, the row is "handoff unreadable: <op>" and the
   account is incomplete; nothing falls back to the editable copy or to
   a free-form reading (task review F1). The path a finding names is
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
   A row with no justification reads "no justification recorded" and
   does not make the account incomplete; the design's attribution of
   prior work to an earlier session is deferred to the roadmap (owner,
   2026-12-14; task review F3).
4. **`--to <rev>` (design; F9).** The landed commit's own diff
   (`rev^..rev`, through dogfood-40b1's raw read) is compared with the
   session's final tree path by path and by content: a path the commit
   changes that the session did not, or to other content, is "landed,
   not in the session"; nothing else is. `<rev>` is resolved by git to
   one full commit id, printed in the output; anything that does not
   resolve to a commit is refused. Two states of a path are equal when
   mode and object id both match; absent is a state, so a deletion
   equals a deletion. A path the session changed and restored (net zero)
   is not in the session's diff, so the commit changing it is "landed,
   not in the session". With no verified final tree (the account already
   incomplete), the comparison is not made: the row is "landing not
   compared" and the exit stays nonzero (task review F4).
5. **Landing (F10; task review F5).** `docs/coordinating.md`, "Accounting
   for the diff", is revised to this order: commit the slice locally on
   the landing branch; run `tl account --session <id> --to <that
   commit>`, the session named explicitly; put its output in the slice's
   record; then push. An account that exits nonzero blocks the push
   until the owner's OK, recorded in the record beside the output.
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
| `--to`: a mode-only difference is marked; a deletion in both is not; a net-zero path the commit changes is marked; an incomplete account prints "landing not compared" and exits nonzero; a revision that is not a commit is refused. | Comparison by object id alone; absence treated as a difference; a comparison made on an unverified tree. |
| A stopped review's missing, altered or unreadable handoff is "handoff unreadable: <op>" and exit nonzero. | A complete account; the editable copy used instead. |
| A link and a FIFO in the state directory whose names qualify are skipped unread; an unreadable candidate is a row and exit nonzero. | Following the link; blocking on the FIFO; a read failure ignored. |
| Positively: after a stopped review the account attributes each reported finding to the correction; each correction is paired with the copy of its own digest; qualified ids and per-path associations are exact; an overruled finding's ruling text appears in both the text and `--json` output, with the exit code asserted (task review F6). | A renderer that attributes nothing; a status that omits the ruling; text checked and JSON not. |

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
   only; free-form counted as incomplete. And the carried guards (task
   review F8): an unmatched `KeptAtChange` not stopped on (the stop
   position and retained rows checked), a wrong-op snapshot consumed, the
   CLI's rename and Unicode output changed, a direct `node:fs` read of
   the worktree on a new read path (the path-aware spy must see it), the
   equal-length abbreviated id accepted, and the interleaved op-id match
   broken.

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

### Task review (2026-12-14)

`mxmpivaj-gmqwga` (5 major, 3 minor), answered by the owner (2026-12-14).
F1: an unreadable handoff (ruling 2). F2: regular files only, read
failures (ruling 1). F3: the no-justification row; prior-work
attribution deferred (ruling 3). F4: revisions, equality, net zero, no
final tree (ruling 4). F5: commit, account, then push (ruling 5). F6 and
the further `--to` cases: the Tests rows. F7: the carried decoder item
restated. F8: the carried guards in step 5's mutations.

### Session record (mxn999hj-u5lza5, 2026-12-14)

Opened on `05888f3`, task ruling T1 in force. Claude implemented and
corrected; Codex ran the first review and the gates; Claude ran the
reviews between. Claude cost $51.34 (implement $35.22; corrections
$5.61, $3.47, $3.97, $1.36; reviews $0.56, $0.80, $0.35).

- Implement: 72 paths. Check 1: one test compared a Buffer with a
  Uint8Array (R2).
- Review 1 (Codex, `mxnbusg2-bevhyn`) stopped on a denied `$TMPDIR`
  write with 4 major and 4 minor findings; correction 1 answered them.
  Check 2 green (R3).
- Review 2 (Codex, `mxncve6r-hqjbjs`, the first usable review): 2 major,
  3 minor; correction 2. Check 3 failed one test: the fake git recorded
  a command when its effect was built. The owner approved a test-only
  fix by the coordinator (R4, logged change); check 4 green (R5).
- Review 3 (Claude): one minor, the changelog's `--to` entry; fixed by
  an owner-approved coordinator change and overruled as fixed (R6).
- Gate 1 (Codex, `mxnuzell-xkvex0`): 4 major, 1 minor. The owner granted
  a round with two rulings that end two hand-written parsers: `--to`
  takes only a full commit id (R7), and a note names a finding only by an
  exact whitespace-separated token (R8). Correction 3; check 5 green
  (R9). Review 4 (Claude): one minor, `--to`'s `<rev>` placeholder,
  overruled and carried into the issue-9 task (R10).
- Gate 2 (Codex, `mxnw35x3-77oa45`): 1 major, 2 minor. The owner granted
  a round sweeping the change-snapshot pairing class, its third instance
  (R11); the minors were overruled and carried (R12, R13). Correction 4;
  check 6 green (R14); review 5 (Claude) clean.
- Gate 3 (Codex, `mxnx51fi-ue99gl`): 1 major, 2 minor. The owner
  overruled the major, a rejected duplicate record's note still
  attributed, because the duplicate already stops the walk with exit 3
  (R15); the minors under the round rule (R16, R17). All three are
  carried to the roadmap.
- Closed finished by the owner. Rulings: 16 of the session's own (R2 to
  R17), past the owner's threshold of about ten; 4 correction rounds,
  2 of them granted.

What converged it, as in heald's T02a: rulings that replace a
hand-written parser of a large syntax (git revisions, finding ids in
prose) with a fail-closed rule, and a class sweep at a cause's third
instance.

Landed as `c1d7df9` after the final check on `assisted` (867 files;
7185 passed, 1 skipped). `tl account --session mxn999hj-u5lza5 --to
c1d7df9c69f5c5847a280d0399426286280336ba` exited 0 with no path landed outside the session; its output is
`2026-12-14-dogfood-40b2-account.md`.
