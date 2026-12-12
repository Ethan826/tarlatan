# Synthesis review (FINAL)

Review of "From the Fable drafts and audit (owner, 2026-12-11)",
`docs/plans/2026-11-24-robustness-roadmap.md:1261-1334` at e1e6cee,
against its six sources, AGENTS.md and the rest of the roadmap.
Read-only; nothing was run except greps, `sed` reads and one read of the
configurations' `projectId` and state directory. "Roadmap" below is that
file. Findings are ranked by consequence.

## Where I agree

- Every `file:line` the synthesis cites is right at e1e6cee:
  `eslint.limits.rules.js:164` is the only `noInlineConfig`;
  `src/format/denials.ts:75-76` holds the sentence;
  `src/format/brief-changes.ts:91-107` and
  `test/features/changes-in-tree.test.ts:76-79` are K1's text and K2's
  pin; `src/features/settle.ts:172`, `src/program/codex-home-judged.ts:50`
  and `src/program/codex-home.ts:132-145` read as described. No module
  in `src/` sets `synchronous` or `fullfsync`, and none has `denyRead`.
- Harness first, Stryker trial after it: as the mutation design
  recommends (Decision 1, open questions 1 and 2).
- The phase table last, after an independent adversarial review: the
  design itself says that review is owed before approval
  (`2026-12-11-shared-phase-table-design.md:372-374`).
- Holding by content before the phase table is the right way round: the
  per-path comparison adds a read at launch, and the table's need list
  should be drawn after it.
- `denyRead` for the six probed paths needs no new launch: probe 1
  passed it (`research/live/agent-run-tests-probe-2026-11-30.md:39`,
  `:113`).
- Audit F2's "no configuration does that today" holds on this machine:
  every configuration under `~/.config/tarlatan/` pairs one `projectId`
  with one state directory (the two tarlatan files share both). The work
  machine was not checked by anyone.
- Dogfood-38 in the convergence check's six-step order, and the
  provenance amendment for the accepted set.

## Findings

### 1. The practice dropped the guards its source attached

Roadmap `:1310-1315` against
`research/review-convergence-check-2026-12-11.md` section 3. The source
rule has conditions the synthesis leaves out, and each is what stops a
product defect:

- "A correction that changes no product path **and answers only such
  findings**" (source lines 247-249). The synthesis keeps the first half
  only.
- The since-last review is dropped "when the evidence of section 3 is
  recorded" (question 4). The synthesis drops it unconditionally.
- Test-only is "computed from the trees" (evidence item 1), not the
  handoff's word.
- "A strengthened test that then fails on the real code is a product
  finding from that moment, and the ordinary rules take over"
  (lines 290-292). The source calls this "the path by which this rule
  can still catch a product defect". Absent.
- "Default to product when the finding names a product path or when in
  doubt; the coordinator sets the tag" (blind spots). Absent.
- Evidence items 4 to 6: the whole mutant list rerun (the only check
  that a correction did not weaken another test), the base-run
  conditions, the golden rules. The synthesis names three of six.
- Fixture findings are settled by a check run, strength findings by a
  mutant (section 4, step 1). The synthesis's parenthesis merges them.

Two gaps are in the source too:

- "Product path" is `src/`. Tarlatan's gates live outside it:
  `eslint.config.js`, `eslint.rules*.js`, `.github/workflows/`,
  `tools/`, `lint-fixtures/`, `package.json`. Slice 1 (lint), audit F4
  (`check.yml`) and slice 4 (`tools/mutation/`, all of it) are made of
  such paths, so every correction in those slices would get no review,
  and one of them builds the instrument the practice relies on.
- A coverage finding with no stated wrong implementation (dogfood-36
  gate F1 was one). The coordinator invents the mutant; if the real
  defect is a different one, the new test kills the mutant, passes on
  the defective code, and nothing looks at the product again.

How a defect gets through: an S finding hides a real defect; the
corrector, who can now run tests, meets the failing strengthened test
and weakens it; no since-last review and no gate follow; the
coordinator's one mutant is killed. Guard: the items above.

Smallest fix: replace the practice paragraph with the source's rule in
full, and add: (a) test-only means the diff from the gated tree touches
only `test/` and `docs/`, computed from the trees; a gate or tooling
file counts as product; (b) the coordinator records the tag with a
reason, product when in doubt or when a product path is named; (c) the
whole mutant list and the base run are rerun after the correction; (d)
an S finding with no stated wrong implementation gets the test checked
against the task's fact, or is tagged product; (e) a strengthened test
that fails on real code reopens the ordinary rules; (f) the close
records which findings were settled by evidence.

### 2. The order puts the one work-loss finding third

Audit F1 is the only item of severity "work-loss"
(`research/fable-audit-2026-12-11.md:59`). The owner's standing rule is
"issues that lose work come first" (roadmap `:1062-1063`). The synthesis
puts a gate fix first and a security fix second, with no reason given.
Two suspicions that belong to the same question sit under "check or
carry":

- `fsyncSync` may not be `F_FULLFSYNC` on macOS (audit `:239-243`). If
  slice 3 sets `fullfsync` on SQLite and the state files stay on plain
  `fsync`, the order inverts: after a power loss the log can hold a
  durable `ReportRecorded` naming a handoff whose bytes never reached
  the disk. Today the record is the weaker side; after slice 3 alone
  the file is.
- A failed `Launched` append after the client started (`:219-223`): a
  running client with no process group in the log is a lost run, which
  the owner's rule also covers.

Smallest fix: SQLite durability first, with the `fsyncSync` question
and the `Launched` test inside it, and one sentence in
`docs/how-it-works.md` stating the durability rule (the audit notes
none exists). If the owner wants lint first because it guards the
implementer of every later slice, say that in the text; it is a fair
reason, and the slice is small.

Also: the audit left `fullfsync` as "the owner's call, since it costs
time on every append" (`:101-103`). The synthesis sets it. The owner
approved the section, so this is decided, but the latency check should
have a stated threshold before the slice, or it decides nothing.

### 3. "A free check ... in the editing sandbox" does not exist

Roadmap `:1304-1308`. The command-set draft's free check is
`codex sandbox -P tl`, which replays the Codex sandbox only (slice 0,
`2026-12-11-agent-command-set-design.md:422-424`). The three hazards
(Bun's shim in `/private/tmp`, Vitest's token under `HOME`, tests that
call `ps`) are "UNVERIFIED in the Claude editing sandbox" (`:187-207`),
and the draft settles them with one owner-authorized Claude launch
(slice 1, `:425-427`). Probe 1 already found plain `/private/tmp` not
writable in Claude's sandbox, so hazard 1 is likely real. Tarlatan's
editors are Claude by default. As written, the tasks drop the
no-tests rule on a check that cannot show the tests run; editors would
then chase sandbox failures as test failures.

Dropped with it: question 3 (`HOME` for test runs, "the owner's call",
a code change and the draft's slice 4), the fallback command form, and
"the task should name" the `ps` tests.

Smallest fix: "after the free Codex replay and one authorized Claude
editing probe (the draft's slices 0 and 1)"; the rule is dropped only
when the probe shows a named test file passing through `tl-test`. Note
that `tarlatan-d33.json` is a second tarlatan configuration and needs
the same entry or a line saying it is retired.

### 4. Slice 2 is underspecified and ahead of its evidence

- The brief wording rests on the same probe: "Whether the sentence also
  names file redirects waits on the probe" (draft `:287-288`); its
  provenance row is "invented wording; the live probe is its evidence"
  (`:384`); "the live probe is part of the change" (`:320-321`). The
  synthesis orders the wording with no probe.
- "Programs outside the set" is not in the draft's sentence, and the
  set is the client's own, UNVERIFIED (`:83-85`). The draft names
  shell variables, command substitution, loops and here-documents.
- The sentence being replaced is "the owner's wording" by two rulings
  (`src/format/denials.ts:64-72`); the draft offers its text "for the
  owner to edit". The synthesis does not say the owner writes it.
- Codex: the synthesis says "Codex reads from the root" and then
  changes nothing for Codex. The roadmap's own item asks for "both
  profiles" (`:732-741`), and the Codex profile already takes a `deny`
  entry (`src/format/codex-editing-config.ts:132`). The draft is silent
  here; the synthesis inherited the gap. The item's second half, a
  snapshot-time refusal of key-like files, is also unaddressed.
- Paths: question 5 adds `~/.codex`, `~/.claude` and
  `~/.config/tarlatan` to probe 1's six, the last "needs a check that
  no check command reads it". None of the three was probed. The
  synthesis says only "credential paths".

Smallest fix: split it. 2a: `denyRead` for the six probed paths in both
Claude profiles and the matching `deny` entries for Codex, with the
set-equality gate; no launch needed. 2b, after the probe: the brief
sentence (owner's wording), the three unprobed paths, the reviewer's
three git commands and the review launch that verifies them. This is
the draft's own "before or with slice 2" (`:306-308`).

### 5. The practice's instruments arrive after its trial

The trial is "the next three sessions", judged "on those sessions'
cause tags". The harness is slice 4 and the tags are slice 6, so all
three sessions run on hand evidence and hand tags. The mutation design
says what hand evidence was worth: the throw-kill of mutant 8 "was seen
because the verifier read the message", and two tests that could not
fail were found because "a reader noticed"
(`2026-12-11-mutation-testing-design.md:53-62`). The coordinator sets
the tag, supplies the evidence and benefits from the gate not being
owed. The same design recommends "reports only" and no gate until two
sessions have used the harness (question 7); the practice makes hand
mutation evidence stand in for a gate at once. The drafts disagree here
and the synthesis does not say so.

The trial is also confounded: editors start running tests in the same
sessions, which the convergence check says saves "more than any
stopping rule does" (question 3).

Smallest fix: move the harness's first slice (the classifier and
`bun run mutants`) ahead of the first session that uses the practice,
or state that until it lands the coordinator reads `failureMessages`
for every kill and records the reading. Record per session whether the
editor ran tests, and keep each finding's tag and reason in the task
record so the owner can audit the tags, since the judge and the judged
are the same agent.

### 6. Two slices rebaseline a golden whose generator is known broken

Slices 2 and 5 both change brief text, so both regenerate
`test/fixtures/briefs/v036-window-briefs.json` (command-set draft
`:354-358`). The section directly below the synthesis records that the
documented regeneration command returns `rm`'s status and can leave a
mix of fresh and stale entries (roadmap `:1338-1344`). The convergence
check adds that the coordinator always writes a golden (question 6).
Smallest fix: one line: fix the generator before slice 2b, and the
coordinator writes both baselines.

### 7. Holding by content is treated as designed; it is one paragraph

Dossier question 2 is a recommendation with a cost line, not a design.
Open points the synthesis skips:

- Direction of error. Today's rule over-holds (K2: "Keep it" of a
  reverted change). Per-path identity with the change's `to`
  under-holds: a path the corrector rightly edited further reads as
  not had (the dossier's own challenge R7, "one path edited twice").
  If the brief then says less than "keep", an owner's or coordinator's
  edit can be undone, which is the work-loss direction. The wording for
  a differing path needs the owner.
- What becomes of D9. The dossier says "at most an ordering aid"; its
  property test, mutants and K1 and K5 pins (section 8, question 5) are
  conditional on D9 staying. The synthesis keeps "K1 as a fixture"
  (question 3's remedy "if D9 stays") without saying whether D9 stays.
- "Fixes K1" overstates: K1 is fixed only if the "on no chain" remark
  goes.
- The dossier's citations are "from memory and need checking against
  the sources before the statements are approved"
  (`2026-12-11-accepted-set-dossier.md:83-85`); its approvals line reads
  "none yet". The synthesis amends a provenance row to "published" on
  them.

Smallest fix: "design note first, with the owner's wording for a path
that differs", a line on D9's fate, and "citations checked" before the
provenance amendment.

### 8. "Each draft's open questions are answered by its own recommendations" is not true of all of them

Some recommendations are "the owner decides" or are conditional:
convergence question 8 (is dogfood-38 a minor release; a log field
needs one by AGENTS.md "Releases", so the real choice is where the
cause lives); command-set question 3 (`HOME`, owner's call) and 2
("after slice 0 shows which command form runs"); audit F1's
`fullfsync`; mutation question 2 (the trial needs its own approval, a
network install); phase-table question 5 (below); dossier question 5.
Smallest fix: list these as still open.

### 9. Smaller items that should move up or be reworded

- The findings decoder taking the last `json` block (a trailing `[]`
  records a pass) is a gate that passes when it should not, the audit's
  second priority, and one fixture confirms or clears it. It should be
  a test now, not "check or carry".
- Audit F4 is a one-line fix to a gate and fits slice 1. Slice 1 also
  omits the audit's note that the same line belongs in the reference
  config in the owner's skills repository (AGENTS.md, "Lift the rule
  into its skill").
- The fifteenth gap: the design says "Read from the code; not run" and
  recommends fixing it with slice 3 "unless a target meets it"
  (question 5). The synthesis states it as fact and drops the
  condition. The work machine is Codex-only (roadmap `:1190-1196`), so
  a first Codex `implement` there may meet it. Ask before leaving it
  for v0.4.
- The iCloud suspicion: `~/Library/Mobile Documents/com~apple~CloudDocs/Desktop`
  does not exist on this Mac, which suggests Desktop is not synced.
  `brctl status` was not run. A one-line record would close it.
- The convergence check's "stop restating evidence" (a correction that
  takes a failed check or a ruling as input, lines 325-330) is not an
  open question, so the blanket sentence does not adopt it, and it is
  absent.
- Slice 1 can be turned on safely: no file under `src/`, `tools/` or
  the configs has an `eslint-disable` or `@ts-expect-error` comment
  today (grep; only `test/lint/limits.test.ts` names one).

### 10. The section does not say how it relates to the standing order

Roadmap `:1056-1073` orders dogfood-38 (cause tags) and dogfood-39
(`tl codex probe`); the Waxwing-10 items and the load-sensitive tests
were next. The synthesis inserts five slices ahead of dogfood-38 and
names none of the others. The load-sensitive tests matter here: the
`testCommands` entry keeps Vitest's 5,000 ms default (draft
`:179-183`), and the harness stops before any mutant when the
unmutated list is not green, so both new tools inherit those timeouts.
Smallest fix: one sentence placing dogfood-39, the Waxwing-10 items and
the timeout decision relative to the seven slices.

## What the drafts disagree on

- Mutation evidence as a gate: the mutation design says reports only
  for two sessions; the convergence practice uses it in place of a gate
  now (finding 5).
- The saving from editors running tests: the command-set draft "cannot
  show it would have removed a whole review round" (`:367-369`); the
  convergence check says it "removes one whole round of 37". They count
  different rounds (check 1 against round 2) and both can hold, but the
  configuration step should cite the smaller claim.
- K1's remedy: the dossier gives it under "if D9 stays" and the
  synthesis adopts it together with the alternative (finding 7).
- The audit did not examine `tl-test`, the briefs, `next` or the Codex
  home (`:290-292`), the areas three of the other drafts change. Its
  "found sound" list gives them no cover.

## Proposed order

1. SQLite durability, with the `fsyncSync` check, the `Launched` append
   test and a stated latency threshold (work loss; the owner's rule).
2. Lint inline configuration, `bun run docs` in `check.yml`, the skills
   repository's reference config, and the decoder fixture (gates; all
   small). Swap 1 and 2 only with the reason written down.
3. `denyRead` for the six probed paths, Claude and Codex (no launch).
4. Free: the owner's `testCommands` entry and the Codex replay. Then
   the one authorized Claude editing probe; then the tasks drop the
   no-tests rule; the timeout decision for the load-sensitive tests
   with it.
5. The harness, at least `bun run mutants`, and the golden generator
   fix. It is repository tooling and is what the practice measures
   with.
6. The brief sentence (owner's wording), the three further paths and
   the reviewer's git commands, with the review launch.
7. Holding by content, design note first.
8. Dogfood-38, cause tags.
9. The shared phase table, after its adversarial review; the fifteenth
   gap earlier if the work machine meets it.

The practice starts with the guards of finding 1 from the first
session, by hand until step 5.
