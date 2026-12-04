// Shared log events for the session line and the restore hold tests
// (dogfood-8b): the requests and results of retry and back-up, the tree
// each review is handed, and the batches tarlatan's launches append.
// Attempt n has opId op-n and grant g-n, as in session-fixtures.ts.
import { Option, Schema, String as Str } from "effect"
import {
  Approved,
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
  BriefRecorded,
  HoldCreated,
  Intended,
  type ProjectEvent,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  ReviewChecked,
  SnapshotKept,
  SnapshotTaken,
  StepRetried,
  BackUpUnverified,
  Waived,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Quota } from "../../src/domain/holds.ts"
import {
  LedgerSeq,
  Revision,
  TrancheId,
  WaiverId,
} from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  KeptRefSegments,
  sessionRefPrefix,
} from "../../src/domain/kept-snapshots.ts"
import {
  ChangesRequested,
  type StepOutcome,
} from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { usable } from "../../src/features/step-outcome.ts"
import { recorded } from "./rulings-fixtures.ts"
import {
  approved,
  base,
  endedByOwner,
  finished,
  grantId,
  hash,
  intended,
  launched,
  opened,
  opId,
  reported,
  sessionId,
  treeA,
  treeB,
} from "./session-fixtures.ts"

/** The width of a revision in hexadecimal digits. */
const revisionDigits = 40

/** The tree review n is handed: n in decimal, padded with zeros to a revision. */
export const reviewTree = (n: number) =>
  Revision.make(Str.padStart(revisionDigits, "0")(String(n)))

/** The back-up target of the open. */
export const toOpen = new BackUpToOpen()

/** The back-up target of attempt n. */
export const toAttempt = (n: number) => new BackUpToAttempt({ opId: opId(n) })

/** `retry` of attempt n, requested. */
export const retryRequested = (n: number) =>
  new RetryRequested({
    sessionId,
    endedOpId: opId(n),
    tree: treeA,
    excludeDigest: hash,
    note: "Run it again.",
  })

/** The retry of attempt n restored its start tree. */
export const stepRetried = (n: number) =>
  new StepRetried({ sessionId, endedOpId: opId(n) })

/** The retry of attempt n left `greeting.txt` different. */
export const retryIncomplete = (n: number) =>
  new RetryIncomplete({
    sessionId,
    endedOpId: opId(n),
    paths: ["greeting.txt"],
    messages: ["git clean -fd exited 1"],
  })

/** The retry of attempt n could not be verified. */
export const retryUnverified = (n: number) =>
  new RetryUnverified({
    sessionId,
    endedOpId: opId(n),
    reason: "the fresh snapshot could not be taken",
  })

/** `back-up` to `target`, requested, keeping superseded corrections counted when `keepCount`. */
export const backUpRequested = (target: BackUpTarget, keepCount = false) =>
  new BackUpRequested({
    sessionId,
    target,
    tree: treeA,
    excludeDigest: hash,
    keepCount,
    note: "Back up.",
  })

/** The back-up to `target` restored its tree. */
export const backedUp = (target: BackUpTarget) =>
  new BackedUp({ sessionId, target })

/** The back-up to `target` left `greeting.txt` different. */
export const backUpIncomplete = (target: BackUpTarget) =>
  new BackUpIncomplete({
    sessionId,
    target,
    paths: ["greeting.txt"],
    messages: [],
  })

/** The back-up to `target` could not be verified. */
export const backUpUnverified = (target: BackUpTarget) =>
  new BackUpUnverified({
    sessionId,
    target,
    reason: "the differing paths could not be read",
  })

/** A whole back-up to `target` that completed. */
export const backUp = (
  target: BackUpTarget,
  keepCount = false,
): ReadonlyArray<ProjectEvent> => [
  backUpRequested(target, keepCount),
  backedUp(target),
]

/** A whole retry of attempt n that completed. */
export const retried = (n: number): ReadonlyArray<ProjectEvent> => [
  retryRequested(n),
  stepRetried(n),
]

/** The tree the session opened on, as `session open` keeps it. */
export const openTree = treeB

/** The tree attempt n left when it finished: n in decimal, padded with `e` to a revision. */
export const endTree = (n: number) =>
  Revision.make(Str.padStart(revisionDigits, "e")(String(n)))

/** The ref a point of the fixtures' session is kept on, as `keptRefName` names it. */
const keptRef = (path: string) => `${sessionRefPrefix(sessionId)}${path}`

/** The `SnapshotKept(KeptAtOpen)` `session open` appends, on {@link openTree}. */
export const keptAtOpen = new SnapshotKept({
  sessionId,
  point: new KeptAtOpen(),
  tree: openTree,
  ref: keptRef(KeptRefSegments.Open),
  excludeDigest: hash,
})

/** The `SnapshotKept(KeptAtStart)` of attempt n, on `tree`, appended last in its batch I. */
export const keptAtStart = (n: number, tree: Revision) =>
  new SnapshotKept({
    sessionId,
    point: new KeptAtStart({ opId: opId(n) }),
    tree,
    ref: keptRef(`${opId(n)}/${KeptRefSegments.Start}`),
    excludeDigest: hash,
  })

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

/** The tranche's `Approved` that `session open` appends last in its batch, on the base revision. */
export const approvedAtOpen = new Approved({
  tranche: TrancheId.make("t-1"),
  revision: base,
  permits: [],
  base: Option.none(),
})

/** The batch `session open` appends (`src/program/session.ts`): `SessionOpened`, the open tree kept, `Approved`. */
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
const brief = (n: number) =>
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
const handedOffBatchI = (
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

/**
 * Attempt n's `Intended` in `role` with `counted` corrections counted
 * before it: its round by {@link roundOf}, and, for a review, the waiver
 * batch W armed ({@link reviewWaiver}); none for the other roles.
 */
export const launchIntent = (n: number, role: Role, counted: number) =>
  new Intended({
    opId: opId(n),
    tranche: TrancheId.make("t-1"),
    step: { role, round: roundOf(role, counted) },
    baseRevision: base,
    grantId: grantId(n),
    client: role === Roles.Reviewer ? Clients.Codex : Clients.Claude,
    waiverId:
      role === Roles.Reviewer ? Option.some(reviewWaiver(n)) : Option.none(),
  })

/**
 * Batches Q and W before review n's batch I: the Codex policy refuses a
 * review without a waiver, so pacing appends a quota hold of Codex and
 * `--waive` the `Waived` that releases it (`src/program/attempt-admission.ts`).
 */
const reviewAdmission = (n: number): ReadonlyArray<ProjectEvent> => [
  new HoldCreated({
    hold: new Quota({
      provider: Clients.Codex,
      windows: [],
      heldMono: Option.none(),
      ledgerSeq: LedgerSeq.make(n),
    }),
  }),
  new Waived({ provider: Clients.Codex, waiverId: reviewWaiver(n) }),
]

/**
 * Attempt n in `role`, launched while attempt `from` awaits its handoff
 * with `counted` corrections counted and `tree` in the work tree, up to its
 * batch I, as production appends it: a review's batches Q and W, then batch
 * I with the attempt's round and waiver ({@link launchIntent}), a review
 * snapshotting `tree` and a correction checked on it, and last the start
 * kept on `tree`.
 */
export const admittedLaunch = (
  n: number,
  role: Role,
  from: Option.Option<number>,
  counted: number,
  tree: Revision,
): ReadonlyArray<ProjectEvent> => {
  const intent = launchIntent(n, role, counted)
  return [
    ...(role === Roles.Reviewer ? reviewAdmission(n) : []),
    ...Option.match(from, {
      onNone: () => [intent, brief(n)],
      onSome: (m) => handedOffBatchI(n, role, m, intent, tree),
    }),
    keptAtStart(n, tree),
  ]
}

/**
 * Batch I of review n run again after an overrule of review `from`, as
 * `review` appends it then (`src/program/review.ts`): the snapshot must
 * equal the reviewed tree, so its snapshot, check and handoff all carry
 * review `from`'s tree, and so does its kept start.
 */
export const reReviewBatchI = (
  n: number,
  from: number,
): ReadonlyArray<ProjectEvent> => [
  new SnapshotTaken({ sessionId, forOpId: opId(from), tree: reviewTree(from) }),
  new ReviewChecked({
    sessionId,
    reviewOpId: opId(from),
    reviewedTree: reviewTree(from),
    currentTree: reviewTree(from),
  }),
  approved(from, Roles.Reviewer, reviewTree(from)),
  intended(n, Roles.Reviewer),
  brief(n),
  keptAtStart(n, reviewTree(from)),
]

/** The finding a review asking for changes records. */
export const askedFinding = "F1"

/**
 * Batch F's `FindingsRecorded` of review n, as `review` appends it for a
 * usable outcome: no findings for `Success`, {@link askedFinding} for
 * `ChangesRequested`; none for any other role or outcome.
 */
const findingsOf = (
  n: number,
  role: Role,
  outcome: StepOutcome,
): ReadonlyArray<ProjectEvent> =>
  role === Roles.Reviewer && usable(role, outcome)
    ? [recorded(n, Schema.is(ChangesRequested)(outcome) ? [askedFinding] : [])]
    : []

/** Attempt n's end: batch L, then batch F with `outcome` and, for a usable review, its findings. */
export const ended = (
  n: number,
  role: Role,
  outcome: StepOutcome,
): ReadonlyArray<ProjectEvent> => [
  launched(n),
  finished(n, outcome),
  reported(n, role),
  ...findingsOf(n, role, outcome),
]

/** Attempt n left incomplete: batch L, then the owner's `step-ended`. */
export const endedByTheOwner = (n: number): ReadonlyArray<ProjectEvent> => [
  launched(n),
  endedByOwner(n),
]

/** Attempt n in `role` from `from`, launched and finished with `outcome`. */
export const attempt = (
  n: number,
  role: Role,
  from: Option.Option<number>,
  outcome: StepOutcome,
) => [...batchI(n, role, from), ...ended(n, role, outcome)]
