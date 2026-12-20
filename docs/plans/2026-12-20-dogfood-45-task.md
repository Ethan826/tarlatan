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
   Add no outcome, event, field or command; the log format does not
   change.
3. (coordinator) A clean editor run without the marker stays `Success`,
   byte for byte in every recorded event. A marker inside a fence or a
   quote, or with a blank reason, is not a marker.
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
   ("When a launch fails"), the Features and Format layer READMEs, and a
   `CHANGELOG.md` "Unreleased" entry. On the roadmap, mark Heald item 3
   done by dogfood-45.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a Claude implement whose final result holds `Work incomplete: proofs failed` on its own line records `Unclassified`, and `tl next` then refuses `review` | the marker ignored, the attempt `Success` |
| 2 | the same for a Codex implement (its last message) and for a correct of each client | only one client or one role handled |
| 3 | the marker inside a fenced block, an indented block or a `>` quote, and `Work incomplete:` with a blank reason, leave the attempt `Success` | a quoted brief or an empty marker read as a stop |
| 4 | a clean editor run with no marker records exactly the events it records today | any event or field changed for the ordinary case |
| 5 | `Review incomplete:` in an editor's message does not stop it, and `Work incomplete:` in a reviewer's message does not stop the review | the two markers confused |
| 6 | each of the four editing briefs (both roles for both clients) holds the ruling-4 paragraph exactly once; the test compares each whole brief with an expected text it writes out, and every other byte matches today's goldens | a substring check, or the paragraph built by the code under test |
| 7 | review and task-review briefs are byte-identical to today's | the marker paragraph leaking into a reviewer's brief |
| 8 | the scanner is shared: one function decides both markers, called with the marker word | a copied scanner that can drift |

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
