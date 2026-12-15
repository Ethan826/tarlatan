// Shared events of `tl account`'s tests (dogfood-40b1): one session's
// open, kept trees, attempts, changes, restores and close, each written at
// the position its index in the log gives, so a test asserts positions.
import { Option } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  BackedUp,
  BackUpRequested,
  BackUpToAttempt,
  Finished,
  Intended,
  type LoggedEvent,
  LogPosition,
  RetryRequested,
  SessionClosed,
  SessionOpened,
  SnapshotKept,
  StepEndedByOwner,
  StepRetried,
} from "../../src/domain/events.ts"
import { GrantId, OpId, Revision, TrancheId } from "../../src/domain/ids.ts"
import {
  KeptAtChange,
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-points.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionId, Sha256 } from "../../src/domain/session.ts"

/** The session of these fixtures. */
export const accountSession = SessionId.make("s-acct")

/** A tree id made of one hexadecimal digit, 40 times. */
export const treeOf = (digit: string) => Revision.make(digit.repeat(40))

/** The session's base revision. */
export const base = treeOf("b")

/** The digest of the empty exclude file. */
export const emptyDigest = Sha256.make(
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
)

/** Another exclude digest. */
export const otherDigest = Sha256.make("f".repeat(64))

/** Operation n. */
export const op = (n: number) => OpId.make(`op-${String(n)}`)

/**
 * Session `id`'s opening on `baseRevision`, with `gitDir` as its worktree's
 * git directory and common directory.
 */
export const openedIn = (
  gitDir: string,
  baseRevision: Revision,
  id = accountSession,
) =>
  new SessionOpened({
    sessionId: id,
    tranche: TrancheId.make("t-1"),
    taskPath: "/state/task.md",
    taskSha256: Sha256.make("d".repeat(64)),
    baseRevision,
    worktree: { path: gitDir, gitDir, commonDir: gitDir },
  })

/** The session's opening with a made-up worktree. */
export const opened = (id = accountSession) => openedIn("/w", base, id)

/** A tree kept at `point`. */
export const kept = (
  point: KeptPoint,
  tree: Revision,
  digest = emptyDigest,
  id = accountSession,
) =>
  new SnapshotKept({
    sessionId: id,
    point,
    tree,
    ref: `refs/tarlatan/${id}/kept`,
    excludeDigest: digest,
  })

/** The tree kept at open. */
export const atOpen = (tree: Revision, digest = emptyDigest) =>
  kept(new KeptAtOpen(), tree, digest)

/** Attempt n's start tree. */
export const atStart = (n: number, tree: Revision, digest = emptyDigest) =>
  kept(new KeptAtStart({ opId: op(n) }), tree, digest)

/** Attempt n's end tree. */
export const atEnd = (n: number, tree: Revision, digest = emptyDigest) =>
  kept(new KeptAtEnd({ opId: op(n) }), tree, digest)

/** Change n's tree. */
export const atChange = (n: number, tree: Revision) =>
  kept(new KeptAtChange({ opId: op(n) }), tree)

/** Attempt n's intent in `role` at `round`. */
export const intent = (n: number, role: Role, round = 0) =>
  new Intended({
    opId: op(n),
    tranche: TrancheId.make("t-1"),
    step: { role, round },
    baseRevision: base,
    grantId: GrantId.make(`g-${String(n)}`),
    client: role === Roles.Reviewer ? Clients.Codex : Clients.Claude,
    waiverId: Option.none(),
  })

/** Attempt n's finish. */
export const finish = (n: number) =>
  new Finished({ opId: op(n), outcome: new Success(), endedAt: 1 })

/**
 * A whole attempt n in `role`, from `start` to `end`, in the order
 * production appends its tree events (review mxml0ey0-tof2hb F1): batch I
 * appends `Intended` before the start's `SnapshotKept`
 * (attempt-intent.ts), batch F `Finished` before the end's
 * (attempt-batch-f.ts). account-production-order.test.ts checks this order
 * against a log the real commands wrote.
 */
export const attempt = (
  n: number,
  role: Role,
  start: Revision,
  end: Revision,
  round = 0,
): ReadonlyArray<ProjectEvent> => [
  intent(n, role, round),
  atStart(n, start),
  finish(n),
  atEnd(n, end),
]

/** Change n's record, from `from` to `to`, with `note`. */
export const changeRecord = (
  n: number,
  from: Revision,
  to: Revision,
  note = "fixed by hand",
) =>
  new ChangeRecorded({
    sessionId: accountSession,
    opId: op(n),
    by: ChangeAuthors.Owner,
    note,
    from,
    to,
    paths: [],
    patchFile: "/state/change.patch",
    patchDigest: Sha256.make("c".repeat(64)),
  })

/** A whole logged change n: its kept tree, then its record. */
export const change = (
  n: number,
  from: Revision,
  to: Revision,
): ReadonlyArray<ProjectEvent> => [atChange(n, to), changeRecord(n, from, to)]

/** The session's close. */
export const closed = (id = accountSession) =>
  new SessionClosed({
    sessionId: id,
    how: CloseKinds.Abandoned,
    note: "",
    attests: Option.none(),
  })

/** A retry's request after attempt n, to `tree`. */
export const retryRequested = (n: number, tree: Revision) =>
  new RetryRequested({
    sessionId: accountSession,
    endedOpId: op(n),
    tree,
    excludeDigest: emptyDigest,
    note: "again",
  })

/** A retry's result for attempt n. */
export const stepRetried = (n: number) =>
  new StepRetried({ sessionId: accountSession, endedOpId: op(n) })

/** A back-up's request to attempt n, whose tree is `tree`. */
export const backUpRequested = (n: number, tree: Revision) =>
  new BackUpRequested({
    sessionId: accountSession,
    target: new BackUpToAttempt({ opId: op(n) }),
    tree,
    excludeDigest: emptyDigest,
    keepCount: false,
    note: "back",
  })

/** A back-up's result to attempt n. */
export const backedUp = (n: number) =>
  new BackedUp({
    sessionId: accountSession,
    target: new BackUpToAttempt({ opId: op(n) }),
  })

/** The owner's attestation that attempt n ended. */
export const endedByOwner = (n: number) =>
  new StepEndedByOwner({
    opId: op(n),
    grantId: GrantId.make(`g-${String(n)}`),
    endedAt: 1,
  })

/** `events` as a log, the first written at position 1. */
export const logOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<LoggedEvent> =>
  events.map((event, index) => ({
    position: LogPosition.make(index + 1),
    event,
  }))
