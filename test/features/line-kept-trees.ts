// Shared batches of events for the session-line tests that keep trees: the
// open's, each attempt's batch I and kept end, its brief and round, and the
// approvals and waivers around them.
import { Revision, TrancheId, WaiverId } from "../../src/domain/ids.ts"
import {
  SnapshotKept,
  Approved,
  BriefRecorded,
  Intended,
  SnapshotTaken,
  ReviewChecked,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  sessionId,
  opId,
  hash,
  base,
  opened,
  intended,
  approved,
} from "./session-fixtures.ts"
import { KeptAtEnd, KeptRefSegments } from "../../src/domain/kept-points.ts"
import { Option } from "effect"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { endTree, keptAtOpen, keptRef, reviewTree } from "./line-requests.ts"

/**
 * The `SnapshotKept(KeptAtEnd)` of attempt n on `tree`, by default
 * {@link endTree}, appended last in its batch F. A review is read-only, so
 * production keeps its end on the tree it was handed ({@link attemptEndTree}).
 */
export const keptAtEnd = (n: number, tree: Revision = endTree(n)) =>
  new SnapshotKept({
    sessionId,
    point: new KeptAtEnd({ opId: opId(n) }),
    tree,
    ref: keptRef(`${opId(n)}/${KeptRefSegments.End}`),
    excludeDigest: hash,
  })

/**
 * The tranche's `Approved` that `session open` appends last in its batch, on
 * the base revision.
 */
export const approvedAtOpen = new Approved({
  tranche: TrancheId.make("t-1"),
  revision: base,
  permits: [],
  base: Option.none(),
})

/**
 * The batch `session open` appends (`src/program/session.ts`):
 * `SessionOpened`, the open tree kept, `Approved`.
 */
export const openBatch: ReadonlyArray<ProjectEvent> = [
  opened(),
  keptAtOpen,
  approvedAtOpen,
]

/**
 * The tree attempt n in `role` leaves in the work tree when it finishes,
 * having started on `start`: a review is read-only, so it leaves the tree
 * it was handed; the implementation and a correction leave
 * {@link endTree}.
 */
export const attemptEndTree = (
  n: number,
  role: Role,
  start: Revision,
): Revision => (role === Roles.Reviewer ? start : endTree(n))

/** Attempt n's brief, recorded in its batch I. */
export const brief = (n: number) =>
  new BriefRecorded({
    sessionId,
    opId: opId(n),
    briefPath: `/state/op-${String(n)}.brief.md`,
    briefSha256: hash,
  })

/**
 * Batch I of attempt n in `role`, launched while attempt `from` awaits its
 * handoff (none for the implementation), as the launch commands append it:
 * a review's snapshot and handoff carry the review's own tree
 * ({@link reviewTree} of n), a correction's check and handoff the tree of
 * the review it corrects ({@link reviewTree} of `from`). `intent` is the
 * attempt's `Intended`; by default the shared fixture's, at round 0 with
 * no waiver ({@link admittedLaunch} gives the real ones).
 */
export const batchI = (
  n: number,
  role: Role,
  from: Option.Option<number>,
  intent: Intended = intended(n, role),
): ReadonlyArray<ProjectEvent> =>
  Option.match(from, {
    onNone: () => [intent, brief(n)],
    onSome: (m) =>
      handedOffBatchI(
        n,
        role,
        m,
        intent,
        role === Roles.Reviewer ? reviewTree(n) : reviewTree(m),
      ),
  })

/**
 * Batch I of attempt n in `role` launched while attempt m awaits its
 * handoff, with `tree` in the work tree: a review snapshots `tree` and is
 * handed it; a correction's check finds `tree` both reviewed and current
 * (the rules refuse it otherwise) and is handed it.
 */
export const handedOffBatchI = (
  n: number,
  role: Role,
  m: number,
  intent: Intended,
  tree: Revision,
): ReadonlyArray<ProjectEvent> =>
  role === Roles.Reviewer
    ? [
        new SnapshotTaken({ sessionId, forOpId: opId(m), tree }),
        approved(m, Roles.Reviewer, tree),
        intent,
        brief(n),
      ]
    : [
        new ReviewChecked({
          sessionId,
          reviewOpId: opId(m),
          reviewedTree: tree,
          currentTree: tree,
        }),
        approved(m, Roles.Corrector, tree),
        intent,
        brief(n),
      ]

/** The waiver review n is admitted with: `w-n`. */
export const reviewWaiver = (n: number) => WaiverId.make(`w-${String(n)}`)

/**
 * The correction round attempt n's `Intended` records, as the launch
 * commands decide it from the corrections counted before it: 0 for the
 * implementation, the count for a review, the count plus one for a
 * correction (`src/program/review.ts`, `src/program/correct.ts`).
 */
export const roundOf = (role: Role, counted: number): number =>
  role === Roles.Implementer
    ? 0
    : role === Roles.Reviewer
      ? counted
      : counted + 1
