// Shared states and checks for the command rule tests: one log per
// session state the matrix distinguishes, all checks met, and all
// checks failing.
import { Option, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Approval, Failure, Quota } from "../../src/domain/holds.ts"
import { LedgerSeq, Revision, TrancheId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Crashed,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, type SessionCommand } from "../../src/domain/session.ts"
import {
  allowed,
  Allowed,
  LockNotHeld,
  NotAttested,
  Refused,
  SnapshotRefused,
  WorktreeCheckFailed,
  WrongState,
} from "../../src/features/command-rules.ts"
import {
  type CommandChecks,
  SnapshotObserved,
} from "../../src/features/command-checks.ts"
import { foldSession } from "../../src/features/session.ts"
import { unconfiguredChecks } from "../../src/features/check-facts.ts"
import { NotStoppedReview } from "../../src/features/stopped-review-fact.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  type KeptPoint,
} from "../../src/domain/kept-points.ts"
import {
  approved,
  base,
  closed,
  endedByOwner,
  finished,
  hash,
  intended,
  launched,
  opened,
  opId,
  rejected,
  sessionId,
  treeA,
  treeB,
} from "./session-fixtures.ts"

export const quota = (provider: Client) =>
  new Quota({
    provider,
    windows: [],
    heldMono: Option.none(),
    ledgerSeq: LedgerSeq.make(1),
  })
export const approval = new Approval({
  tranche: TrancheId.make("t-1"),
  revision: Revision.make("a".repeat(40)),
})
export const failure = new Failure({
  opId: opId(1),
  outcome: new Unclassified(),
})

/**
 * What the fixtures' checks say of an unusable review's handoff: it holds
 * no `Review incomplete:` marker, as every handoff did before dogfood-34,
 * so `correct` after one stays `WrongState`.
 */
export const notStopped = Option.some(new NotStoppedReview())

/**
 * Every prerequisite met: HEAD is the session's base, the review handed out
 * treeA and the snapshot is treeA.
 */
export const good: CommandChecks = {
  lockHeld: true,
  worktreeCheckPassed: true,
  head: Option.some(base),
  provider: Clients.Claude,
  pinMatches: true,
  holds: [],
  reportsIntact: true,
  attested: true,
  snapshot: new SnapshotObserved({
    check: { tree: treeA, passedRawChecks: true, driftPaths: [] },
  }),
  keptStart: Option.none(),
  keptTarget: Option.none(),
  checkFacts: unconfiguredChecks,
  stoppedReview: notStopped,
  ledger: [],
}
/**
 * Every observed fact failing; a worktree check that failed read no HEAD,
 * and the snapshot taken failed the raw checks (dogfood-22: a snapshot not
 * yet taken is awaited and judged by no rule).
 */
export const broken: CommandChecks = {
  lockHeld: true,
  worktreeCheckPassed: false,
  head: Option.none(),
  provider: Clients.Claude,
  pinMatches: false,
  holds: [approval, failure, quota(Clients.Claude)],
  reportsIntact: false,
  attested: false,
  snapshot: new SnapshotObserved({
    check: { tree: treeB, passedRawChecks: false, driftPaths: [] },
  }),
  keptStart: Option.none(),
  keptTarget: Option.none(),
  checkFacts: unconfiguredChecks,
  stoppedReview: notStopped,
  ledger: [],
}
export const codex: CommandChecks = { ...good, provider: Clients.Codex }

/**
 * The tree `point` of the fixtures' session kept on treeA, so every state
 * that defines a current tree has treeA as it (dogfood-22 owner ruling 4),
 * the tree `good` snapshots.
 */
export const keptOnTreeA = (point: KeptPoint) =>
  new SnapshotKept({
    sessionId,
    point,
    tree: treeA,
    ref: "refs/tarlatan/s-1/kept",
    excludeDigest: hash,
  })

/** Attempt n's end kept on treeA. */
const keptEnd = (n: number) => keptOnTreeA(new KeptAtEnd({ opId: opId(n) }))

/** A session opened with its open tree kept on treeA. */
export const openedKept = [opened(), keptOnTreeA(new KeptAtOpen())]

export const implementing = [...openedKept, intended(1)]
export const implemented = [
  ...openedKept,
  intended(1),
  launched(1),
  finished(1, new Success()),
  keptEnd(1),
]
export const implementCrashed = [
  ...openedKept,
  intended(1),
  finished(1, new Crashed({ signal: "SIGKILL" })),
]
export const reviewing = [
  ...implemented,
  approved(1, Roles.Reviewer),
  intended(2, Roles.Reviewer),
]
export const changesAsked = [...reviewing, finished(2, new ChangesRequested())]
export const reviewClean = [...reviewing, finished(2, new Success())]
export const reviewUnclassified = [
  ...reviewing,
  finished(2, new Unclassified()),
]
export const corrected = [
  ...changesAsked,
  approved(2, Roles.Corrector),
  intended(3, Roles.Corrector),
  finished(3, new Success()),
  keptEnd(3),
]
export const twiceCorrected = [
  ...corrected,
  approved(3, Roles.Reviewer),
  intended(4, Roles.Reviewer),
  finished(4, new ChangesRequested()),
  approved(4, Roles.Corrector),
  intended(5, Roles.Corrector),
  finished(5, new Success()),
  keptEnd(5),
  approved(5, Roles.Reviewer),
  intended(6, Roles.Reviewer),
  finished(6, new ChangesRequested()),
]
export const interrupted = [...implementing, endedByOwner(1)]
export const wasRejected = [...implemented, rejected(1)]
export const wasClosed = [...implemented, closed(CloseKinds.Abandoned)]

export const states: Record<string, ReadonlyArray<ProjectEvent>> = {
  none: [],
  closed: wasClosed,
  "open, no attempt": openedKept,
  incomplete: implementing,
  "owner-ended": interrupted,
  "usable implement": implemented,
  "unusable implement": implementCrashed,
  "review with changes": changesAsked,
  "clean review": reviewClean,
  "unclassified review": reviewUnclassified,
  "usable correct": corrected,
  rejected: wasRejected,
}

export const decide = (
  command: SessionCommand,
  log: ReadonlyArray<ProjectEvent>,
  checks: CommandChecks = good,
) => allowed(command, foldSession(log).state, checks)
export const ok = new Allowed({ waiverStep: false })
export const viaWaiver = new Allowed({ waiverStep: true })
/** The reasons `command` is refused, or none when it is allowed. */
export const refusals = (
  command: SessionCommand,
  log: ReadonlyArray<ProjectEvent>,
  checks: CommandChecks = good,
) => {
  const decision = decide(command, log, checks)
  return Schema.is(Refused)(decision) ? decision.reasons : []
}
export const wrongState = (log: ReadonlyArray<ProjectEvent>) =>
  new WrongState({ state: foldSession(log).state })
export const lockNotHeld = new LockNotHeld()
export const worktreeFailed = new WorktreeCheckFailed()
export const notAttested = new NotAttested()
export const snapshotRefused = new SnapshotRefused()

export {
  drift,
  observed,
  refusedSnapshot,
} from "./command-snapshot-fixtures.ts"

/** The states, by name, in which `command` is allowed with every check met. */
export const allowedIn = (
  command: SessionCommand,
  checks: CommandChecks = good,
) =>
  Object.entries(states)
    .filter(([, log]) => Schema.is(Allowed)(decide(command, log, checks)))
    .map(([name]) => name)
