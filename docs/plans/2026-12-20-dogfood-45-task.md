# dogfood-45: an editor that stops early is not a success

Owner request (2026-12-20): the queue's item 3, and the owner's choice of
design ("Marker, like reviewers"). Reported by Heald's coordinator as
feedback item 3 (`~/Desktop/tarlatan-feedback/heald.md`, session
P-a0b on tarlatan 0.3.12): tl recorded a stopped implement as `Success`
and usable, and allowed the review, although its handoff opened
"Stopped when `bun run proofs` failed before reaching the identity
fixtures" (op `mxqzy1m7-bky5pm`).

## The problem, as the code stands (b40e6b8)

- `src/features/role-verdict.ts`: `roleVerdict` gives every role but the
  reviewer `Success` on a clean run. An implementer's or corrector's
  handoff is never read for the outcome.
- `src/program/editing-plan.ts:53-63`: `editorRun`'s `decode` sets
  `findings` to none, so `classifyAttempt`
  (`src/features/step-outcome.ts:147-159`) reaches `roleVerdict` with
  nothing from the handoff.
- A reviewer that stops early already has a marker: the line
  `Review incomplete: <reason>` in its final message, outside any fence
  or quote (dogfood-26 ruling 11). `src/format/review-incomplete.ts`
  reads it (`incompleteReason`, with markdown-it 14.3.3's CommonMark
  parse setting fenced, indented and quoted lines aside), and
  `src/program/review-findings.ts:78-95` turns it into malformed findings,
  so the review is `Unclassified` and not usable. The reviewer's briefs
  teach the marker (`src/format/reviewer-denials.ts:36-47`, `:104`).
- So a stopped implement or correction is usable: tl allows a review of
  unfinished work, the review spends a launch finding what the editor
  already said, and in the live arm the attempt counts as committed.

## The task

Give implementers and correctors the reviewer's mechanism: the editing
briefs teach a marker `Work incomplete: <reason>`, and an editor's final
message that holds it outside a fence or a quote makes the attempt
`Unclassified`, so it is not usable and no review runs on it.

## Input domain

- An implement or correct attempt, of either client, whose run ended
  cleanly (the client's own verdict is a success). Its final message
  holds the marker or does not; the message may also quote the marker
  inside a fence or a `>` quote, which does not count.
- Outside the change: reviewer, task-review and gate behavior; attempts
  the client itself already classifies (crashes, rate limits, turn
  limits); the log's events and format.

## Rulings (settled)

1. (owner, 2026-12-20) The marker is the line `Work incomplete: <reason>`
   with a reason that is not blank, read exactly as `Review incomplete:`
   is: the trimmed line matches, outside fenced and indented code and
   `>` quotes, by the same markdown-it parse. Share the scanning code
   with `review-incomplete.ts` (one module both markers use); do not copy
   it.
2. (owner, 2026-12-20) An implement or correct attempt whose final
   message holds the marker is `Unclassified`: not usable, so `review`
   and `correct` are refused as for any unusable attempt, and the
   recovery is the existing one (`back-up`, `ruling add`, `rounds grant`,
   `close --abandoned`, and `retry` where its rules already allow it).
   Add no outcome, event, persisted field or command; the log format
   does not change. A transient decoded fact (the marker's reason, or
   whether one was found) may pass from Program to the Features
   decision, as the reviewer's findings already do; it is never
   written to the log.
3. (coordinator) A clean editor run without the marker records the same
   events, in the same order, with the same contents as today, except
   `BriefRecorded.briefSha256`, which changes because the brief gains
   ruling 4's paragraph. A marker inside a fence or a quote, or with a
   blank reason, is not a marker. Only the attempt's final message is
   read (the handoff tl publishes); a marker in earlier output of the
   run does not count, and an absent or empty final message never
   counts as marked.
3a. (owner, 2026-12-20, task review F2) Precedence. What the client
   itself reports still comes first: a crash, rate limit or turn limit keeps
   its outcome whatever the message says. On a clean run, the
   protected-path check (Codex editing design D2) and deletion
   reporting (D3) run on every editing attempt, marked or not; a
   protected-path violation keeps its outcome `ProtectedPathChanged`;
   otherwise a marked attempt is `Unclassified`. Deletions are reported
   in either case. So `needsProtectedCheck`
   (`src/features/protected-paths.ts:64-67`) judges a clean editing
   run before the marker is weighed, rather than its final outcome.
4. (coordinator) The implement and correct briefs, for Claude and for
   Codex, gain one paragraph in their "Your reply" (or handoff)
   instructions, worded alike for both clients: if you stop before the
   task is done, write the line `Work incomplete: <reason>` on its own
   line, outside any code block or quote, then say what you finished and
   what stopped you. Every other byte of those briefs is unchanged.
   Review and task-review briefs are unchanged.
5. (coordinator) `tl status` and `tl next` need no new field: they
   already show an `Unclassified` attempt. The handoff file keeps the
   reason.
6. (coordinator) Documentation in the same change: README (the outcomes
   paragraph), `docs/how-it-works.md` (outcomes), `docs/coordinating.md`
   ("When a launch fails"), the layer READMEs of Features, Format and
   Program (including `src/program/README.md:70` on classification and
   the classification contract AC6 it cites), and a `CHANGELOG.md`
   "Unreleased" entry. On the roadmap, record that dogfood-45 answered
   the stopped-editor report (Heald's P-a0b, op `mxqzy1m7-bky5pm`); do
   not close the unrelated Heald P-a0 item 3 on rulings
   (`docs/plans/2026-11-24-robustness-roadmap.md:2059-2061`).
7. (coordinator, task review F6) Historical brief fixtures stay as
   stored. Where a test compares a whole editing brief with a
   historical golden (`test/program/window-briefs-baseline.test.ts:67-88`,
   `test/program/test-brief-launch-pass-as.test.ts:220-225`), insert
   ruling 4's paragraph at comparison time from a text written out in
   the test, and assert it is inserted exactly once, as
   `expectedBrief` already does for dogfood-39 ruling 5. Current
   goldens and handoff-adjacency assertions change only by that
   paragraph.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a Claude implement whose final result holds `Work incomplete: proofs failed` on its own line records `Unclassified`, keeps its handoff, and `review` and `correct` are then refused without launching anything | the marker ignored, the attempt `Success`, or a launch started |
| 2 | the same for a Codex implement (its last message) and for a correct of each client | only one client or one role handled |
| 3 | the marker inside a fenced, nested-fence or indented block, a `>` or lazy-continued quote, and `Work incomplete:` with a blank reason leave the attempt `Success`; CRLF line ends read as LF do; the same controls give the same answers for `Review incomplete:` | a quoted brief or an empty marker read as a stop, or the two markers parsed differently |
| 4 | a clean editor run with no marker records the same events as today except `briefSha256`; a marker only in earlier output, with a clean unmarked final message, leaves it `Success`; an absent or empty final message never counts as marked | any other event content changed, or output other than the final message read |
| 5 | `Review incomplete:` in an editor's message does not stop it, and `Work incomplete:` in a reviewer's message does not stop the review | the two markers confused |
| 6 | each of the four editing briefs (both roles for both clients) holds the ruling-4 paragraph exactly once; the test compares each whole brief with an expected text it writes out, and every other byte matches today's goldens; historical baselines pass with ruling 7's counted insertion | a substring check, the paragraph built by the code under test, or a historical fixture edited |
| 7 | review and task-review briefs are byte-identical to today's | the marker paragraph leaking into a reviewer's brief |
| 8 | the scanner is shared: one function decides both markers, called with the marker word | a copied scanner that can drift |
| 9 | a marked clean attempt that changed a protected path records `ProtectedPathChanged`; a marked clean attempt that deleted files records `Unclassified` and reports the deletions; a marked crash, rate limit and turn limit keep those outcomes | the marker skipping the safety check, deletions lost, or the client's own outcome overridden |

## Rules

- Do not loosen, delete or skip an existing test. The editing-brief
  goldens change only by the ruling-4 paragraph; name each test you
  change in the handoff, with why.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json` or `bun.lock`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes;
  where the implementer cannot run the suite, the handoff says so and
  lists the tests it wrote or changed.
- The handoff lists every file changed and why, and which test covers
  each row.

## Task review

Codex task review `mxvzuf54-d08gyg` (2026-12-20, at 8c80c0d) requested
changes with seven findings, each checked against the code. F1: ruling 3
allows the brief digest to change. F2 (owner): ruling 3a sets the
precedence, protected-path check first, row 9. F3: ruling 6 names the
incident and leaves the unrelated roadmap item open. F4: rows 1 and 9
cover refusals and the client's own failures. F5: ruling 3 and rows 3
and 4 cover the final message only and the scanner's controls. F6:
ruling 7. F7: ruling 2 allows a transient decoded fact; ruling 6 adds
the Program README.

### Session record (mxw1hoav-lvdyk2, 2026-12-20)

Opened on `ccc7814` with task rulings T1 to T7, the owner's precedence
ruling (3a) among them. Live draws, wave w1, period 2: implementer
`69e710d6`, Codex (`gpt-6.2-sol`); corrector `9018c143`, Codex; Claude
(Opus 5.5) ran every review, so no client reviewed its own work. Claude
cost $1.42 (reviews $0.86 and $0.56); Codex used its plan. Tarlatan's
first session on Bun 1.5.0 with `tl check` gating every step.

- Implement (Codex): `tl check` `mxw23fja-czf358` passed every command on
  the first attempt. Live outcome: required [check, docs, suite] all
  true, success true (`168fde07`), tarlatan's first live success.
- Review 1 (Claude, whole): 2 minor (the README paragraph in the wrong
  section; the event baseline pinned only a Claude implement), 3 nits.
  Before the corrector draw the coordinator froze the incoming tree
  `0afd755f` (`git ls-tree -r` digest), a packet stating each
  requirement exactly, five witnesses (one per requirement) and the
  round allowance (`~/Desktop/tarlatan-runs/dogfood-45/`). All five
  failed on the incoming tree, and four passed on a copy that met their
  requirements; the fifth reads test results by title.
- Correction 1 (Codex): `tl check` `mxw2q59r-4lhylz` passed; all five
  witnesses pass on `5108f9be`. Live outcome: required [5 witnesses] and
  regression [check, docs, suite] all true, success true (`2c68190a`).
- Review 2 (Claude): clean, standing as the gate. Closed finished by the
  owner: 1 built-in round, no grants, no overrules.
