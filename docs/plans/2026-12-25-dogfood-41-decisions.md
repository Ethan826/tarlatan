# Dogfood-41: where it stands, and what the owner decides (2026-12-25)

Status: decided. The owner accepted every recommendation below on
2026-12-25: A1 to A3, B1 to B5, the order, and running tarlatan's own
sessions from the v0.3.16 release folder until 0.4.0. Where the two
designs leave these open or say otherwise, this note holds.

Written by the coordinator. It checks the two designs of 2026-12-13 and 2026-12-14 against
today's code and recommends an answer to each question they left open.

- 41a, the finding ledger: `2026-12-13-dogfood-41a-design.md`.
- 41b, the close rules and the gate budget:
  `2026-12-13-dogfood-41-design.md` (rule set R8).

## Still true

Checked at 5b7029b: the log is still at format 5, so the new events still
make format 6; `formatNeeded`, `isGateReview`, `standingGateOf` and
`GateReviewOwed` are where the designs use them; and no later slice
changed the close rules. The model still runs, and in a short search
(depth 5) R8 still refuses the back-up trap. The full search to depth 8
was not repeated.

## What changed since

- `tl account` shipped (dogfood-40b1, 40b2 and 46). 41a adds
  dispositions to it.
- An editor that stops early is now `Unclassified` (dogfood-45), so its
  correction answers no finding. The ledger gets that from "usable
  correction" with no new rule.
- Dogfood-50 is a fresh example. Its gate's two findings, one major and
  one minor, were both overruled by hand. The log cannot say that the
  minor was real and carried to the roadmap.
- The owner's rule of 2026-12-13 already practices 41b by hand: after the
  first gate, minors alone are overruled and carried, and a nit never
  earns a round.

## A risk to settle first

Tarlatan's own sessions run its working checkout. Once 41a lands there,
one use of a new command would raise tarlatan's live log to format 6,
which no released version can read. **Recommended:** from 41a's landing
to the release of 0.4.0, tarlatan's own sessions run from the v0.3.16
release folder, like every other target.

## Decisions for 41a

| # | Question | Recommendation |
|---|---|---|
| A1 | Keep a command to settle a finding by a correction? | No. The model shows it never changes a finding's state. |
| A2 | When a hand edit settles a finding, must it touch the file the finding names? | Yes. A finding that names no file is answered by a correction or overruled. |
| A3 | May the coordinator settle a finding, or only the owner? | The coordinator may, recorded as the coordinator. It counts only after a review has seen the edit, so it cannot close anything alone. |

The name of the event for overruling an earlier review's finding is a
coding choice, left to the task.

## Decisions for 41b

| # | Question | Recommendation |
|---|---|---|
| B1 | Which severities block a close? | Everything except `minor`, `nit`, `low` and `info`. This follows the rule that a nit never earns a round. `moderate` and any unknown label block. |
| B2 | How many gate reviews before the owner must grant more: two or three? | Two, as ruled on 2026-12-13. In the old sessions with mixed clients, 10 of the 21 that reached a second gate would have needed a grant, against 5 with three. Where Codex did every review it was 41 of 61, against 18. |
| B3 | Before closing on minors, require a clean between-rounds review after the last correction? | Yes, where the policy has one. The normal schedule already runs it, and two past minor-only gates were followed by real majors. |
| B4 | Stop a session that alternates reviews and back-ups forever? | No rule yet. It cannot close anything wrongly, and the owner can end it. |
| B5 | Include urgency, scope and proof now? | Later, as its own slice. It would be a second way to dismiss a finding, and it has not been modeled. |

B5 postpones two things the owner asked for on 2026-12-12: "urgent, but
belongs elsewhere", and a flag on corrections that touch files no finding
names. The first version of that flag was wrong most of the time: it
fired on 77 of 99 corrections.

One effect of rule 1 is worth knowing: `close --without-gate` would no
longer close over a major finding. The owner would overrule the finding
first, which records why.

## Order

1. 41a, probably two sessions: the ledger and what `status` and `next`
   show, then `change --settles` and overruling any finding.
2. 41b: the close rules, the budget, and a carried-findings record at
   every close. Each of the model's counterexamples becomes a test.
3. Release 0.4.0 with both, so that logs change format once.
