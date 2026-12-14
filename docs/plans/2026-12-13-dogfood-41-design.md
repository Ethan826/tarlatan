# Dogfood-41: every finding disposed of, and a loop that stops (design draft, 0.4.0)

**Owner ruling, 2026-12-13, after the second adversarial review**
(`~/Desktop/tarlatan-runs/dogfood-41/design-review-2.md`: 7 blocking, 11
improve; paper review of these rules is not converging). The design is
re-cut:

- **The reviewer's unifying fix is adopted.** `overrule` may name any
  finding of the set (a superseded review's, a stopped review's, an
  earlier review's), and it is the only way to dismiss a finding;
  superseded findings block until disposed of; settlement and assessment
  never dismiss anything by themselves.
- **41a is the finding ledger alone:** the set, its dispositions,
  overrule of any finding, settlement recorded (by correction with
  evidence, by change with evidence), shown by `status`, `next` and
  `tl account`. It changes neither the close rules nor the schedule.
- **41b, the exit and the budget, is designed against a small
  executable model** of the session's command rules and the ledger,
  checked exhaustively on bounded command sequences (the
  adversarial-procedure-review method: stated properties such as "every
  finding has exactly one disposition", "close implies no blocking
  finding", "no state with no way to close"), instead of further paper
  rounds. The hand practice keeps stopping loops meanwhile.

The sections below are revision 2, kept as input to that work; where
they disagree with this ruling, the ruling wins.

Draft revision 2, 2026-12-13. Revision 1 judged "the latest gate" and was
broken by an adversarial review
(`~/Desktop/tarlatan-runs/dogfood-41/design-review.md`: 8 blocking, 12
improve, checked by the coordinator against the code). Most of its
blocking findings had one cause: no single notion of an open finding. The
owner chose to rebuild the design around one (2026-12-13). Inputs, all
in `~/Desktop/tarlatan-runs/dogfood-41/`: `inventory-schedule.md` (the
review schedule's state space, cited), `format-raise.md` (format
mechanics), `findings-evidence.md` and its scripts (six targets' logs).

The log format is raised to 6, with new events only, so this is 0.4.0.

## Why

The owner's goals: the loop must stop, and every changed file must be
explainable (2026-12-12 and 13). Today a finding is either overruled or,
implicitly, answered by the next correction; nothing says whether every
finding of the session has been dealt with, so the rules judge whichever
review happens to be last, and a fix can be recorded only as an
overrule. Evidence (the evidence report's numbers, corrected by the
review): the skills repository's semver-gate (5 corrections, 11
reviews, every finding after the first review minor, each a narrower
test gap); exact-and-total (18 rulings, 4 gates by the human count);
fourth-out T01 (38 rulings, 23 of them the session's own, 7 grants, one
for a nit); dogfood-39 and 40a, where a fix settled by evidence still
needed a review before close.

## The core: the session's findings, each with one disposition

**The set.** Every finding of every usable review the session ran, on
any line (a back-up's superseded reviews included), and every finding a
stopped review reported in its handoff at the recorded digest. Each is
known by its qualified id, `<reviewOpId>:<findingId>`.

**The disposition** of each, derived from the log, exactly one of:

| Disposition | When | Blocks close |
|---|---|---|
| open | none of the below | if blocking (below) |
| answered, unreviewed | a usable correction on the current line answered it (its findings copy holds its section, dogfood-40a's contract) and no usable review of a later tree has run | if blocking, unless settled |
| answered, reviewed | answered, and a usable review of a tree after that correction ran (it had the chance to report it again) | no |
| settled | `FindingSettled` on the current line (below) | no |
| overruled | `FindingOverruled`, with its ruling, as today | no |
| superseded | its review is on a superseded line | no; see "the exit" |
| carried | recorded at close, `FindingsCarried` | no (session closed) |

Precedence, when several apply: overruled, then settled, then answered
(reviewed, then unreviewed), then superseded, then open. A settlement
whose cause (a correction or a change) a back-up supersedes lapses, and
the finding returns to what the rest of the log says.

**Blocking**, defined once: a finding blocks when its severity is not
`minor` (owner, 2026-12-13: an out-of-set label is recorded as given,
counts as blocking and is flagged; **owner decision 1** on the low
labels), and its assessment (below) does not say out of scope or
pre-existing, and it has not been ruled unproven. Nothing else makes a
finding non-blocking; missing or malformed evidence never does.

Everything below is a predicate over this set. `next`, `status` and
`tl account` print it, finding by finding, with what would dispose of
each open one.

## Gates and the budget

**A gate**, defined once: a review by the policy's gate client of the
whole tree that is not the session's first usable review (counted over
every line, so a review after a back-up to the open is not "first"
again), whatever slot or departure launched it; this is the evidence's
human count (D1). Under a plain or legacy policy, where the gate client
reviews everything, the same rule applies. No new event records slots:
the definition reads what the log already records (client, scope,
order). Revision 1's `ReviewSlotted` is dropped.

**The budget** (`review.gateBudget`, recorded per session) counts gates
over every line whose outcome is usable or stopped by the reviewer
(review I1: a reviewer that stops every round is charged); a crash, a
rate limit or max turns is not charged. A back-up never refunds a gate;
to discard a wrong gate's findings, overrule them, never back up over
them (review I6). With the budget spent, `review` as a gate is refused
`GateBudgetSpent` unless the owner grants more with
`tl gates grant <n> --note <reason>`, recorded as `GatesGranted` (format
6, with the actor). `close --without-gate` stays the owner's only other
way out, as today. **Owner decision 2**: two gates or three.

## The exit

`close --finished` is allowed, by a new close-only admission path that
leaves every other command's rules as they are (review B2), when:

1. a gate stands on the current tree: its tree is the current tree, it
   was launched after the session's last restore and after its last
   usable correction (review B3: a gate revived by a back-up does not
   stand), and it finished usable;
2. no finding of the set blocks (any review, not only the gate; review
   B1, I10);
3. **owner decision 3**, the dogfood-27 guard, if adopted: a usable
   Claude since-last review after the last correction found nothing
   blocking.

Its open, non-blocking findings are then carried: `FindingsCarried` is
appended with the close (format 6), and `status`, the record and
`tl account` list them. Answered-unreviewed findings that block are the
case of dogfood-39 and 40a: they need a settlement, or a review, before
the exit; nothing closes over a correction no review saw unless each
blocking finding it answered was settled by evidence (below).

## Settlement

`FindingSettled` (format 6) records a finding fixed, with its cause and
actor, never as an overrule:

- **By a correction, with evidence:**
  `tl settle <op>:<F> --by-correction <opId> --evidence <text>`. Refused
  unless that correction answered the finding (its findings copy holds
  the finding's section) and is on the current line (review B5). The
  evidence is text: a check, a mutant killed at an assertion, a review.
  By the convergence practice's guard, a settlement may stand in for a
  review of the correction only when the correction's diff is confined to
  `test/` and `docs/`; otherwise the correction is reviewed as today.
  **Owner decision 4** (this replaces dogfood-25 ruling 1 for that case
  only).
- **By a logged change:** `tl change --settles <op>:<F> --evidence
  <text>` (Pinnule, 2026-12-12); the change is the cause.

A settlement lapses when its cause is superseded (above). The actor is
the configured owner or the coordinator, recorded on the event (review
I5).

## Assessment: scope, proof and urgency

The reviewer states, per finding, in its findings block: `scope`
(`in-scope`, `pre-existing`, `out-of-scope`), `proof` (the failing
input, failing test or quoted contradiction, as text) and `urgency`
(`urgent` or `normal`). They are recorded in `FindingsAssessed` (format
6), beside `FindingsRecorded`, which is unchanged. A value out of
vocabulary is recorded as given, flagged, and treated as not stated; a
missing field is not stated; neither ever makes the review malformed, so
no finding is lost to them (review B6). Not stated means in scope and
blocking as its severity says: missing evidence never loosens the loop.

A finding with no proof stated still blocks; it shows as "major, no
proof stated", and stops blocking only when the owner or coordinator
rules it unproven with `tl assess <op>:<F> --unproven --ruling <text>`,
which records the ruling and keeps the reviewer's values beside the new
ones (review B8: no reassessment without a ruling, nothing erased). An
`urgent` finding out of scope blocks nothing in the slice, and `next`,
`status` and close print it as "urgent, out of scope: open its own fix"
(owner, 2026-12-12). Task reviews keep today's block: their brief does
not ask for the fields and nothing records them (review I8).

## The policy, recorded at open

`session open` records `ReviewPolicyRecorded` (format 6): the gate
budget, the low-label rule, the guard. A configuration edit never
changes a running session. A session opened by 0.3.x has no such event,
keeps 0.3.x's rules to its close, and the new commands (`settle`,
`gates grant`, `assess`, `change --settles`) are refused there with
`LegacySession` (review I7). New configuration keys make the
configuration unreadable to 0.3.x (`src/format/config-fields.ts:36`);
the release note says so. No development build writes format 6 to a
live log before the shapes are final: the coordinator runs 41a and 41b
on scratch state directories until 0.4.0 is released.

## What the coordinator sees

`next` and `status`: the findings set with dispositions and what would
dispose of each open one; gates used of the budget; urgent out-of-scope
findings apart; the session's own rulings counted apart from those copied
from task rulings, with a notice above about ten (the owner's practice,
a signal only); a recurrence prompt when a finding shares a file and two
rare words with an earlier review's (a prompt, not a sweep).

## Format 6, in all

`ReviewPolicyRecorded`, `GatesGranted`, `FindingSettled`,
`FindingsAssessed`, `FindingsCarried`: new events only, each classified
in `formatNeeded`; no new key on any existing event; the ledger stays at
1.

## Not in this slice

The scoped re-gate; slice size at task review; exit and budget for task
review; restores and owner-ended steps in the account; cause tags
(dogfood-42); carried and urgent findings surviving into later sessions
beyond the record and the account (review I9: a project-level list is a
later slice).

## The back-up trap today (review B3)

Independently of this design, today's `tl` accepts: G1 (minor only),
correction, between review, G2 (majors), `back-up` to G1, overrule G1's
minors, close. G1 stands again, and the session closes over G2's majors.
It needs the owner's overrule, so no agent can do it alone. The exit
above closes it (a gate revived by a back-up does not stand); until
0.4.0 it is on the roadmap.

## Owner decisions

1. **Low labels**: any label but `minor` blocks (the ruling), or
   `nit`, `low`, `info`, `moderate` count as minor. In the data, 9 low
   labels in session findings, one of them `moderate` at a first gate
   (dogfood-6e).
2. **Budget**: two gates (the ruling) or three. Budget 2 asks for a
   grant in 10 of the 21 sessions that reached a second gate, budget 3 in
   5 (the evidence's numbers for the exit and budget together).
3. **The dogfood-27 guard**: dogfood-27's and waxwing-8's minor-only
   gates were each followed by majors later fixed.
4. **Settlement for test-only corrections**: may an evidence settlement
   stand in for a review of a correction confined to `test/` and
   `docs/`? It is today's practice; it replaces dogfood-25 ruling 1 for
   that case.
5. **Build**: 41a (the set, dispositions, gates, budget, exit,
   settlement, policy) then 41b (assessment, what the coordinator sees),
   both before 0.4.0.
