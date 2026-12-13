# Adversarial review 2: dogfood-40 `tl account` (design revision 2)

Reviewed: the section "Dogfood-40: `tl account`" of
`docs/plans/2026-12-13-dogfood-40-convergence-design.md` (revision 2,
uncommitted), against the code at `ab2273c` (branch `assisted`), every
`*-state/log.sqlite` opened read-only, the state directories' findings
copies, and the kept trees in the target repositories (read-only `git -C`).
Scripts used for the counts live in the reviewer's scratchpad. They are not
part of the record.

Findings are listed most severe first. B = BLOCKING, I = IMPROVE.

---

## B1. The strict parse fails on most real findings copies, and where it succeeds it drops the owner's instructions

**Claim attacked.** "Correction: the findings it answered … read from the
findings copy …, verified against that digest, and parsed strictly by the
draft's own headings (`## <op>:<id> (<severity>)`)."

**Facts.**

- Corrections in all logs: 301 `HandoffApproved` to the corrector. Of
  these, 242 have a copy under the hash name. Only 98 parse into strict
  headings naming the awaited review. Another 123 have no strict heading
  at all, 20 hold only the reviewer's ```` ```json ```` block, and 1 has
  headings for other ids.
- By target:
  - durable-effect: 14 of 14 parse.
  - skills: 5 of 5 parse.
  - tarlatan: 79 of 134 parse.
  - pinnule: 0 of 76.
  - waxwing: 0 of 12.
- In tarlatan, every correction of dogfood-37 (`mxjib97h-6ifsj3`) and
  dogfood-38 (`mxjtndol-5l90pi`) is in the form "coordinator's notes,
  then the reviewer's JSON block". Under the design, all of them would
  print "does not parse", and so would every pinnule and waxwing
  correction.
- Where the copy does parse, or would parse under a looser reading, the
  prose around the headings often carries the real instruction:
  - waxwing `mxhmnhcl-juycwp.mxhvg65x-5tpbce…`: the block holds F1 and F2,
    and the prose says "Fix F1. F2 is the coordinator's record: do not edit
    `docs/progress.md`."
  - pinnule `mxji9d4e-8kgzrp.mxkqa5kd-9stqx5…`: it quotes F1–F4 under
    `## F1 (major, src/…)` headings, and the prose says "F3 and F4 … were
    overruled … do not work on them."
  - tarlatan `mxddt3jd-8m53gc.mxdgizrc-u04zr5…` (strict headings F1–F10)
    ends with `## Also`: "fix R1 and R3 in this correction". R3 is a doc
    sweep of ten stale sentences, in files no finding names.
  - tarlatan `mx5hmabz-x4eb0.mx5im1zn-ujc9gb…` has `## Ruling R1
    (coordinator)` carrying instructions for F2 and F5.
  - skills `mxkr0leq-x8raop` (strict): the prose before `# Findings` says
    "Do not edit scripts/semver.py", and it asks for the changelog entry
    as well as the README for F6.
  - dogfood-39 `mxksspmz-7gh8p1` (strict): the body of F1 holds "change
    only `test/lint/`".
- The design does not say whether a `## ` line that is not a finding
  heading makes a copy "not parse" (12 tarlatan copies are mixed this
  way) or is skipped. If skipped, the rulings and exclusions above vanish
  without notice.

**Counterexample.** Run `tl account` on dogfood-38, the slice before the
current one. All three corrections print "findings copy does not parse",
so the account explains no correction, and the scope alarm cannot run.
On waxwing-11 correction 2, any reading that falls back to the JSON block
says F2 was answered, which is the confident wrong attribution B7 warned
about.

**Why it matters.** The account's core claim, "why each path changed", is
unavailable for most real corrections. Where it is available, it can omit
the owner's own scope directives, which are the most relevant justification.

**Smallest fix.**

- Going forward, make the draft form the contract for `correct
  --findings`. Each finding is a `## <op>:<id> (<severity>)` heading, and
  all free text goes under one fixed heading such as `## Owner's notes`.
  Check this at launch: a refusal, or at least a printed warning, which is
  a rule and not a format change. Update the tl-coordinator skill to match.
- The account prints the notes section verbatim as "owner's notes (not
  interpreted)". Any other `## ` line makes the copy "not in draft form".
- For existing copies, print "not in draft form: read `<path>`". Never
  fall back to the JSON block.
- State in the design the share of today's copies the account can read
  (about 40%).

---

## B2. The walk is not a partition: rows use each step's own endpoints, the table has no restore row, and changes have no place on the "current line"

**Claim attacked.** "Walks the session's current line in order …. Each
difference between two consecutive trees is one row per path." "Withdrawn
attempts … do not appear; a back-up's restore appears as its own row."

**Facts.**

- The current line holds attempts only (`currentLine`,
  `session-line-walk.ts`). A `ChangeRecorded` is on no line; it is kept
  with its log position (`CountedChange.attemptsBefore`).
- A change's `from` is the session's current tree (`change.ts:141`).
  Reviews never move that tree (`currentTreeStep`: "A review … change[s]
  nothing"), so `from` is the last correction's end, not the review's end.
- A back-up to a review restores the review's start. A back-up to the
  parent of the last attempt restores that attempt's start, so changes
  logged before it survive (`backUpKept`, dogfood-25 ruling 4). Any other
  back-up restores the target's own tree, which discards changes logged
  after it.
- The table lists nine row kinds and none is a restore, although the text
  promises one.

**Counterexamples.**

1. **Real log: dogfood-25, `mxddt3jd-8m53gc`, positions 3802–3836.**
   - Correction 1 ends at `20615bdb`.
   - Change X1 (`mxdhyobz`) goes `20615bdb → 7fbba7e8`.
   - Review 2 (`mxdi6yvb`) runs.
   - A back-up to correction 1 restores `20615bdb` (`BackUpRequested.tree`),
     which undoes X1.
   - Change X2 (`mxdic6k0`) goes `20615bdb → 7fbba7e8`: "R5's one-line test
     fix re-applied after the back-up".
   - Review 3 starts at `7fbba7e8`.

   On the current line (impl, review 1, correction 1, review 3, …),
   neither change has a defined place. "Include a change whose `from` is
   the chain's tree" admits X1 (the undone one), rejects X2 (the surviving
   one), and credits the test-file edit to X1's note. "Include changes by
   log position" admits both. X2's `from` then does not chain from X1's
   `to`, so a row "between steps, unlogged" (`7fbba7e8 → 20615bdb`) shows
   a reversal that a logged back-up performed.
2. **Double count.** An edit made while a review runs gives review end
   T1′ ≠ start T1. That is allowed ("may differ … with no refusal").
   `correct` then refuses `Drift` until the edit is logged. The `tl change`
   goes from the current tree T1 to T1′. The table prints "changed during
   review R" (T1→T1′) and the change row (T1→T1′): the same edit twice,
   once as unexplained. This has not happened in the logs (0 reviews with
   end ≠ start), but the code allows it and the design does not handle it.
3. **"Exclude rules changed."** When the digest differs between an
   implementer's start and end, the same pair of trees is both an
   "implementer" row and an "exclude rules changed" row. The design does
   not say which one wins.
4. **Default `--to`.** "The last kept tree" by log order is not the
   current tree after a restore. Example: c2 ends T3 (kept), a back-up
   goes to r1 (T1), and the session closes abandoned. The last kept tree
   is T3, a tree that was discarded.

**Why it matters.** When rows double count, or credit an undone change,
the owner gets a precise-looking account that is wrong.

**Smallest fix.**

- Build one chain of every tree-setting event in log order: open, start,
  end, change `to`, and completed restore (the request's `tree`).
- Make each row the diff of two consecutive chain trees. Label it by the
  event that produced the later tree. Use a step's own recorded `from` or
  `to` only as a cross-check. When they disagree, print the disagreement.
- Show superseded and withdrawn steps marked as such, and restores as
  rows carrying the request's note. Telescoping then makes the partition
  hold by construction.
- End the chain at the session's resolved current tree, not the last kept
  tree.
- Add a self-check: per path, the composed rows must equal base→final.
  If not, print "account inconsistent" and no attributions.
- If the owner prefers the current-line view, he needs a written rule
  that places changes and restores. It must reproduce the dogfood-25 case
  correctly, as a test.

Measured: with restores and change `to`s in the chain, every kept tree
in all five logs chains exactly. The only gaps left are real unlogged
edits (31, all from tl versions before `tl change`, or pinnule and
waxwing).

---

## B3. `--to <rev>` calls other people's commits "after close: unexplained"

**Claim attacked.** "… and then to `<rev>` …: after close: unexplained
(review I1: a release-commit edit)."

**Facts.**

- dogfood-38 has base `efbcd4f` and last kept tree `1bbc4c73`. Its slice
  commit `eec0031` landed on `e1d98c9` (release 0.3.8), after main had
  moved by five commits, including the owner's `2e1699e` ("every Claude
  launch names its model").
- `git diff-tree 1bbc4c73 eec0031` gives 16 paths, among them
  `src/domain/profiles.ts`, `src/facade/cli-arguments.ts` and six test
  files. None comes from the slice. The slice's own diff (`eec0031^..eec0031`)
  has 31 paths, the same count as base→last kept.
- `--to d02ae89` (release 0.3.9) gives 17 paths. Only `CHANGELOG.md`
  holds the post-close edit to the slice ("F1 fixed in the 0.3.9 release
  commit"), and it is mixed with the release's own changelog lines.

**Counterexample.** `tl account --to eec0031` on the slice's own commit
marks 16 paths "after close: unexplained", although every one has a
commit and an author.

**Why it matters.** The one row meant to catch post-close edits is
dominated by false alarms on every slice landed onto a moved branch, which
is the normal case in tarlatan. If the 3-way merge changes the content of
a path the slice touched, that path is mixed with the other commit's edits
and shows as an unexplained slice edit.

**Smallest fix.**

- Compare per path against the landed commit's own diff (`<rev>^..<rev>`),
  not against `<rev>`'s tree. A path whose landed patch matches the
  session's base→final patch (patch-id) is "landed as recorded". A path
  that differs is "landed differently", with the hunk. A path only in the
  landed diff is "after close: unexplained".
- For a range (slice commit through release), name the commit that
  changed each path after the slice commit, so the release edit reads as
  "`d02ae89` release: 0.3.9".

---

## B4. The account prints answered findings as "open"

**Claim attacked.** "No settlement …: the account shows a fixed finding as
open or overruled, as the log records it, until dogfood-41."

**Facts.** The account already reads, per correction, the answered
qualified ids (B7's fix). Review 1 had asked for "open" to be defined
apart from that set. Revision 2 skips the definition and prints "open".

**Counterexample.**

- dogfood-38 review `mxjvnw55` F2 (major) was answered by correction 1.
  The Claude review after it passed, and no later review re-flagged it.
  The account handed to a third party says "F2 (major): open".
- semver-gate's first-review F4 (major) gets the same.

**Why it matters.** This states something false with confidence, the
failure the owner ranks worst. A reader takes "open major" as an unfixed
defect in landed code.

**Smallest fix.** Print the facts, not a status: "answered by correction N
(per the findings copy); not overruled; no settlement recorded". Reserve
"open" for a finding that is neither overruled nor in any answered set,
and say that "answered" means "given to a corrector", not "verified
fixed".

---

## B5. The scope alarm fires on 78% of corrections, mostly falsely, and is put on every `status` and `next`

**Claim attacked.** That the alarm is a useful signal ("Known false
positives …: a test added for a fix …, and a helper changed"), shown "in
`status` and `next` before the next review", with the rate to be measured
before shipping.

**Measured now** (strict rule as written, implementer files included, on
the 99 corrections with a strict copy and both kept trees):

- 77 corrections alarm (78%).
- 674 of 987 changed paths fall "outside the findings":
  - 300 tests;
  - 127 markdown;
  - 34 `CHANGELOG.md`;
  - 213 other.
- With every test and every markdown file excluded, 50 of 99 still alarm.

**Counterexamples.**

- **dogfood-39** (the latest slice):
  - Correction 1 (`mxks003b`) changed 12 paths, 10 of them flagged: six
    new `lint-fixtures/scripts/*.js`, test files and `CHANGELOG.md`. All
    are what F1 asked for ("apply both protections to the JavaScript files
    … and verify them").
  - Correction 2 (`mxksxa0g`) flags `test/lint/fixture-reports.test.ts`.
    The finding names `test/lint/fixture-reports.ts`, and the owner's note
    says "change only `test/lint/`".
  - Both corrections alarm, and all 11 flagged paths are false alarms.
- **semver-gate, the motivating case:**
  - 1 of 5 corrections alarms, on `CHANGELOG.md`, which the coordinator's
    note asked for (false).
  - The growth that motivated the alarm, tests added round after round to
    `scripts/test_changelog_gate.py`, sits in named files and never
    alarms.

**Why it matters.** A signal that is false most of the time and shown on
every `status` and `next` gets ignored, together with the account next to
it. It also cannot run at all on the copies B1 cannot parse.

**Smallest fix.**

- Ship the alarm inside `tl account` only.
- Leave it out of `status` and `next` until the owner has seen these
  numbers and a revised rule. Candidate refinements: a path under a
  directory the owner's notes name; the changelog; a test whose stem
  matches a named file.
- Put this measurement in the design in place of "measures before it
  ships".

---

## I1. The stopped-review case reads the wrong file, which no digest covers

**Claim attacked.** "After a stopped review (dogfood-34), the
incomplete-findings file is read the same way."

**Facts.**

- `correct` after a stopped review still takes `--findings`. Its copy is
  published and its SHA-256 is recorded in `HandoffApproved`, exactly as
  for any correction (`correct.ts`, `findings-file.ts`).
- The incomplete-findings file is the reviewer's report, written at mode
  0600 with "the outcome and the log … unchanged" (`program/README.md`).
  No digest of it is in the log.
- In all the logs there is one such file
  (`mxgdmkz3-a8uy3x.mxgjtfmf-6hf7lo`), and no correction followed it.

**Smallest fix.** Read the copy named by `HandoffApproved`, as for every
correction. Use the incomplete-findings file at most to cross-check ids,
labelled "unverified, no digest in the log".

---

## I2. Kept trees of a closed session are unreferenced and will be pruned

**Facts.**

- A finished close deletes every ref of the session (`removeSessionRefs`,
  called from `handoff.ts:241`).
- skills and waxwing have no `refs/tarlatan/*` left. tarlatan has 48
  refs, for three sessions.
- All 1,590 kept trees in the five logs still exist as objects today, but
  only as unreachable objects.
- tarlatan has 6,304 loose objects, against the default `gc.auto` of
  6,700. The next auto gc prunes unreachable objects older than two weeks.

**Counterexample.** Run `tl account` on semver-gate after skills' next
auto gc. `diff-tree` fails on a missing tree. If the implementation reads
that failure as an empty diff, the account is silently wrong.

**Smallest fix.**

- State the window.
- Treat a missing object as "tree no longer in the repository", never as
  an empty diff.
- Have the coordinator produce the record's account at close, before
  landing, as part of the landing routine.

---

## I3. Only "the open or the last closed session" can be accounted

**Facts.**

- Once the next session is open, `tl account` describes it, not the slice
  just landed.
- A slice can span sessions. pinnule P2-T04b's `KeptAtOpen` differs from
  its base by a previous session's output. The account labels that
  "present at open" with no pointer.

**Smallest fix.**

- Add `--session <id>`.
- For "present at open", name the earlier session whose last kept tree
  equals this `KeptAtOpen`, if one does.

---

## I4. Qualified ids are not checked against the log

**Facts.**

- tarlatan `mxffh10h-igst73.mxfjxt04-87h492…` contains `## coordinator:C1
  (minor)`, an owner-written finding that the strict pattern accepts.
- A copy can carry another review's ids, a severity the owner edited, or
  an edited `File:` line.
- The design does not say whether the alarm takes `file` from the copy or
  from `FindingsRecorded`.

**Smallest fix.**

- Check each id against `FindingsRecorded`. Label the result "owner-written",
  "from review X" or "severity recorded as Y, given as Z".
- Use the copy's `File:` line for the alarm, since that is what the
  corrector saw, and print any difference from the recorded one.

---

## I5. Rename pairing by identical blob

**Facts.** The empty blob (`.gitkeep`, `__init__.py`) and duplicated
fixtures make "a deletion and an addition of the same blob" ambiguous.

**Counterexample.** A correction deletes `tests/old/.gitkeep`, which a
finding names, and adds an empty `src/new/__init__.py`. The pairing shows
a rename and also suppresses a true alarm on `src/new/`.

**Smallest fix.** Pair only when exactly one deletion and one addition in
the step share a blob, and never for the empty blob.

---

## I6. What the snapshot cannot see, and how it shows up

**Facts.**

- A snapshot is `read-tree <base>` plus `add -A`
  (`runtime/snapshot.ts`), so ignored files never appear.
- If a step adds a `.gitignore` line covering an untracked file that an
  earlier snapshot held, the account shows "deleted by the implementer"
  while the file is still on disk. The same happens through
  `.git/info/exclude`, which the B2 conflict compounds.
- A submodule shows only its gitlink commit.
- A symlink shows its target text.
- On macOS, a rename that changes only letter case may not reach the
  tree.
- The implementer's row includes anything anyone did in the worktree
  during the run.

**Smallest fix.**

- State these blind spots in the docs.
- Mark a deletion "possibly hidden by an ignore rule" when the end
  tree's `.gitignore`, or a changed exclude digest, covers it.

---

## I7. Copies under older names are reported missing

**Facts.** Of 59 corrections with no copy under the hash name, 53 have a
file with the recorded digest under the pre-hash name:

- `<sessionId>.<reviewOpId>.findings.md`;
- `findings-N.md`;
- `de2-findings-N.md`.

**Smallest fix.** Look the copy up by digest among the state directory's
findings files, and report "missing" only when none matches.

---

## I8. Read-only holds only on status's path; say so

**Facts.**

- `status` opens the log read-only with no lock and writes nothing
  (`production-status.ts:3`, `state-read-open.ts`).
- The command path settles the ledger, which writes.
- `diff-tree`, `cat-file` and `rev-parse` write nothing.

**Gaps.**

- For an open session, the account says nothing about unlogged edits in
  the worktree. Covering them would need a snapshot, which writes objects
  and a temporary index.
- A running step would be shown as "end tree not kept".

**Smallest fix.**

- State that the account is built on status's lock-free read path, with
  no settle step and no snapshot.
- Print "worktree not compared" for an open session, and "running" for an
  unfinished step.
- Resolve `<rev>` with `rev-parse --verify --end-of-options`.

---

## Fixed from review 1

- **B7 (answered findings): partly.**
  - Fixed:
    - "Answered" is now the digest-named copy.
    - Digests hold: 239 of 239 copies hash to their names.
    - The pruned-draft case works: dogfood-39's copy for gate `mxksspmz`
      holds F1 only.
  - Open:
    - The parse cannot read about 60% of real copies, and it drops the
      owner's notes (B1).
    - "Open" is still undefined and is printed for answered findings (B4).
    - The stopped-review source is wrong (I1).
- **I1 (endpoints): partly.**
  - Fixed: "present at open" works. Base equals `KeptAtOpen` in 73 of 75
    sessions, and the two that differ are real uncommitted work.
  - Open: `--to` attributes other people's commits on a moved branch
    (B3).
- **I2 (gap rows): partly.**
  - Fixed: the gap rows were added.
  - Open: rows are defined by each step's own endpoints rather than by
    consecutive chain trees, there is no restore row, and changes are not
    placed on the line (B2).
- **I3 (scope alarm): fixed as asked, but not useful as specified.**
  - Fixed: implementer files are included, the normalization is strict
    and renames are paired.
  - Open: the measured rate is 78%, with false alarms on dogfood-39 and on
    semver-gate (B5).

## Claims verified true

- `SnapshotKept` is written at the open, at each attempt's start and end,
  and at each change, with `excludeDigest`. A review keeps both its start
  and end trees, as in dogfood-38.
- `ChangeRecorded` holds `from`, `to`, the paths and the patch digest, and
  its tree is kept at `KeptAtChange` (format 5).
- `HandoffApproved.findingsSha256` and the copy path
  `<sessionId>.<reviewOpId>.<sha256>.findings.md` work as described.
- `renderFindingsDraft` writes `## <op>:<id> (<severity>)`, then
  ``File: `…` ``, then the summary.
- Finding `file` values: 1,290 session findings, of which 342 (26.5%) are
  `path:N` and 52 (4%) have none. Every other value is a plain path, so
  the `:<digits>` strip covers every form in use. No summary holds a
  line-start `#`.
- In no session did the exclude digest change, or a review's end tree
  differ from its start.
- A back-up to a review restores its start, and a back-up to an
  implementation or correction restores its end. A back-up to the parent
  of the last attempt restores that attempt's start.
- `tl account` can be read-only, as `status` is.
