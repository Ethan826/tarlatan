# Dogfood-40 and 41: a diff the owner can explain, and a loop that stops (design draft)

Draft, 2026-12-13, revision 3 (the account revised after a second adversarial review). Builds on the adopted design
(`2026-12-09-review-convergence-design.md`, "Owner rulings") and the
owner's framing of 2026-12-12 (roadmap, item 2's note). Revision 1 was
attacked by an adversarial review
(`~/Desktop/tarlatan-runs/dogfood-40/design-review.md`: 9 blocking, 7
improve, checked against `ab2273c` and the live logs); the coordinator
confirmed B1, B2 and B3 against the code. The owner then recut the work
(2026-12-13): dogfood-40 is the account alone, with no log format
change; the loop's rules move to dogfood-41, which needs one.

## Why

The owner supervises work too large to hold in his head, as an
engineering manager supervises a team. Two failures cost him most, and he
has met both at work: a diff he cannot explain because scope grew across
a loop's rounds, and a review loop that does not stop.

Evidence for the loop, as verified by the review:

- Skills, semver-gate (session `mxkqmh2h-vqtfgb`, tl 0.3.9): 5
  corrections and 11 reviews; every finding after the first review was
  minor, each a narrower test gap than the last; it stopped when the
  owner overruled the last gate's three findings.
- Dogfood-38: three Codex gates after the first review, the third with
  two minors the owner overruled.
- Dogfood-39 (open at this writing): its fixed test-strength finding
  stayed open until a Claude review ran, and close is refused
  `GateReviewOwed` after a correction the owner exempted from a gate.
- In the adopted design's data every closing review's findings were
  overruled or carried by hand: 22 of 22 findings, over 8 closing
  reviews, 5 of which held majors the owner overruled.

## Dogfood-40: `tl account`, and a findings file it can read

Revision 3, after a second adversarial review of the account
(`~/Desktop/tarlatan-runs/dogfood-40/design-review-2.md`: 5 blocking, 8
improve, measured on the live logs, the findings copies and the kept
trees; the coordinator confirmed its count of draft-shaped copies, 99
of 245). No new event and no log format change. The owner ruled
(2026-12-13) that every landed slice's record includes the account.

### The findings file is a contract (owner, 2026-12-13)

Only 99 of 245 findings copies follow the draft's headings; the rest are
free-form notes, and those notes are often the corrector's real
instructions ("fix R1 and R3", "do not edit docs/progress.md", "change
only test/lint/"). So `correct --findings <file>` requires the draft's
shape, and refuses any other file before launch:

- `# Findings`, then one `## <reviewOpId>:<findingId> (<severity>)`
  heading per finding the correction must answer, each id a finding the
  log records for that review or, after a stopped review (dogfood-34),
  one its kept incomplete-findings file holds, since a stopped review
  records no findings (a heading naming any other id, such as
  `coordinator:C1`, is refused; review 2 I4), with the body as rendered
  (`File:` line, summary), which may be edited;
- at most one `## Owner's notes` section, free text: what to fix and
  how, what not to touch. The corrector's brief and the account both
  show it verbatim.

`tl` writes the draft in this shape already, so the owner's usual edit
(delete what is deferred, add notes) keeps it valid. A finding the owner
leaves out is not answered by the correction, and the account says so.
Every coordinator and target is told before the release (RELEASES note),
since today's free-form files stop working. The skills repository's
`tl-coordinator` skill says today that any Markdown file holding the
findings block is accepted, with notes on top (`SKILL.md:210-214`); it
is updated in the same piece of work (AGENTS.md, "Lift the rule into its
skill"), landing with the release.

### What it prints

`tl account [--session <id>] [--to <rev>]` (review 2 I3), for the named
session, the open one, or the last closed one. It walks one chain: every
event that sets the tree, in log order (each kept start and end tree,
each logged change, each restore by a retry or a back-up), and prints
each difference between two consecutive trees as rows, one per path
(review 2 B2). It then checks that the rows compose exactly to the
session's base-to-final diff and prints the check's result; a mismatch
is printed, never hidden. Dogfood-25's change logged, backed up over and
logged again (`mxddt3jd`) is a test case.

| Row | From the chain |
|---|---|
| present at open | base commit to `KeptAtOpen`, naming the session or commit that left it when one can be found |
| implementer | an implement attempt's start to end |
| correction N | a correction's start to end |
| change by owner or coordinator | a logged change |
| restored by back-up or retry | the tree before the restore to the restored tree |
| changed during review R | a review's start to end (none so far in the logs) |
| between steps, unlogged | one link's end to the next link's start |
| tree missing | a kept tree git no longer has (printed as missing, never as an empty diff; review 2 I2: a finished close deletes kept refs, and tarlatan is near git's auto-gc threshold) |
| after close | with `--to <rev>`: the landed commit's own diff (`rev^..rev`), path by path, against the session's final tree; a path the commit changes that the session did not, or changed differently, is "landed, not in the session" (review 2 B3: comparing the final tree with `rev` blamed 16 paths of other commits on dogfood-38) |

Each path shows its rows in order, so a path the implementer and two
corrections changed shows all three, and a path whose net diff is empty
still shows its history. Renames are shown as `git diff-tree -M` finds
them within one row, with the empty blob never paired (review 2 I5).
Submodules, symbolic links and mode changes are shown as `git` reports
them. Ignored files and anything outside the snapshots are not covered,
and the account says so in its header, as do a change in exclude rules
(none in the logs so far) and a case-only rename on a case-insensitive
file system (review 2 I6).

### What justified each step

- Implementer: the task, by path and digest.
- Correction: the findings copy its `HandoffApproved` digest names,
  found by digest among the state directory's copies (review 2 I7: most
  "missing" copies exist under older names), verified, and parsed by
  the contract above: each finding's qualified id and severity as
  recorded, then the owner's notes verbatim. A copy written before the
  contract is printed whole, labelled "free-form, before 0.3.x". After a
  stopped review, the copy is read the same way, never the
  incomplete-findings file (review 2 I1).
- A finding a correction answered is shown as "answered by correction N;
  not overruled; no settlement recorded" until dogfood-41 records
  settlement (review 2 B4); never as "open".
- Logged change: its note, and beside any finding whose qualified id
  the note names.
- Every other row: nothing justifies it, and the account says so.

### Paths and findings, without an alarm (owner, 2026-12-13)

As specified in revision 2, the scope alarm fired on 77 of 99
measurable corrections, and in dogfood-39 every one of its 11 flagged
paths was false; in semver-gate it never fired on the growth it was
meant to catch. So dogfood-40 prints, per correction, which answered
finding ids name each path it changed (a finding's `file` with a trailing
`:<digits>` removed; a directory as a prefix), and nothing else: no
alarm in the account, `status` or `next`. The alarm is redesigned with
dogfood-41's scope field, against these numbers.

### Read-only

The account reads the log, the state directory and git objects only,
through the same lock-free read path as `status`: no settling, no
snapshot, no ref, no lock that blocks a running session (review 2 I8).
For an open session it says the worktree was not compared, and shows a
running step as running.

## Dogfood-41: the loop's rules (outline, to be designed and re-reviewed)

One log format raise, shared by all of these; designed as one note,
attacked again before approval, possibly built in two sessions.

- **What a gate is** (review B1). Under the default policy the code
  counts the first review as a gate review (`isGateReview`: the gate
  client on the whole tree, `src/features/standing-gate.ts`); every rule
  below is stated against one definition, with retries, back-ups,
  unusable reviews and `--reason` departures counted explicitly (I5).
- **Severity** (owner, 2026-12-13, revising the strict ruling after B3).
  The brief names `major` and `minor` and what each means. A recorded
  finding keeps the reviewer's label; any value other than `minor`
  counts as blocking, and `status` and `next` flag a label outside the
  two. Nothing is refused for its label, so a `blocker` (in the data: a
  failing suite, an unimplemented ruling, two security bugs) is never
  lost to a rerun. The check lives in the reply's reading, not in the
  `Finding` schema that decodes recorded events (B2).
- **The minor exit and the gate budget**, recorded per session at open
  so a configuration edit cannot change a running session (B6), with an
  override that the log records as what it is (B5), a close-only
  predicate (I4), and an explicit answer to findings of earlier reviews
  and of back-ups (B8). Two gates by default; a minor-only gate after the
  first closes, its minors carried (owner, 2026-12-13).
- **Settlement**: a correction's fix settled by evidence, and
  `change --settles <op>:<F>` (Pinnule, 2026-12-12), each recorded as
  what it is, never as an overrule (B4: today a correction always
  unseats the gate). Until then, the account shows changes whose note
  names a finding's qualified id beside that finding (I6).
- **Urgency, scope and proof** (owner, 2026-12-12): a finding's urgency
  and its scope are separate; "urgent, out of scope: open its own fix";
  small findings become tech-debt entries or are dropped; a blocking
  finding is major, in scope and carries proof. B9's evidence (a third of
  minors cite a ruling or a contradiction; ruling violations labelled
  minor in semver-gate and dogfood-39) is why the label alone is a weak
  exit, and why proof and scope come with the exit, not after it.

Then cause tags (dogfood-42) and the Codex probe (dogfood-43).

## Owner rulings

2026-12-13, first set (on revision 1): severity read strictly; a
minor-only gate after the first closes; a budget of two gates; the
account is `tl account`, in every landed record; the scope alarm is a
signal; order dogfood-40 then 41 then 42 then 43.

2026-12-13, after the first adversarial review: an out-of-set severity is
recorded as given and counts as blocking, flagged, never refused
(superseding "read strictly"); dogfood-40 is `tl account` and the alarm
only, no format change; the loop's rules, settlement, and urgency, scope
and proof are dogfood-41 with one format raise.

2026-12-13, after the second adversarial review: `correct --findings`
requires the draft's shape with one `## Owner's notes` section, refused
otherwise before launch; no scope alarm in dogfood-40, only the mapping
of paths to finding ids inside the account.

2026-12-13, at the task draft: dogfood-40 runs as two sessions,
dogfood-40a (the findings file contract,
`2026-12-13-dogfood-40a-task.md`) and then dogfood-40b (`tl account`,
`2026-12-13-dogfood-40b-task.md`).
