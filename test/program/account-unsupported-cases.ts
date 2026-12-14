// The unsupported cases of `tl account` (dogfood-40b1 ruling 3), each with
// the rows the walk keeps before it, its reason and the event it stops at.
// Split from account-unsupported.test.ts; its full header is there. The
// cases an event makes are built over any trees, so the CLI drives them
// over a real repository too (account-cli-cases.test.ts). The two running
// attempts that start on another tree, or on one git lacks, are new
// behavior (review mxmmlu4z-2f4wyc F3): before it, the walk kept a gap row
// past its stop, and read it.
import {
  AccountRowKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { AtEvent } from "../../src/domain/account.ts"
import type { SessionOpened } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  atStart,
  attempt,
  backedUp,
  backUpRequested,
  endedByOwner,
  finish,
  intent,
  op,
  opened,
  retryRequested,
  stepRetried,
} from "../features/account-fixtures.ts"
import {
  blob,
  bytesOf,
  type Faults,
  file,
  type Tree,
} from "./account-fake-git.ts"
import {
  at,
  implemented,
  implementedOver,
  repository,
  type Trees,
  trees,
} from "./account-trees.ts"

/** The rows the walk keeps before a stop after the implementer. */
export const before = [
  [AccountRowKinds.PresentAtOpen, 2, null],
  [AccountRowKinds.Implementer, 6, op(1)],
]

/** The rows before a stop at the implementer's own link. */
export const beforeImplementer = [[AccountRowKinds.PresentAtOpen, 2, null]]

/**
 * After `reviewed` (the implementer, then a review ending on another tree),
 * an attempt that starts on `tree` and runs: the rows before its intent
 * only, no gap row from its later kept start and no read of it (review
 * mxmmlu4z-2f4wyc F3).
 */
const runningOn = (
  name: string,
  reviewed: ReadonlyArray<ProjectEvent>,
  tree: Revision,
): Case => ({
  name,
  events: [...reviewed, intent(3, Roles.Corrector, 1), atStart(3, tree)],
  rows: [...before, [AccountRowKinds.Review, 10, op(2)]],
  reason: UnsupportedReasons.AttemptRunning,
  where: at(11, 3),
})

/** A tree id no repository here has. */
const absent = Revision.make("0123456789".repeat(4))

/** The implementer's link, as the fake git names it. */
const implementerLink = `${trees.open}..${trees.implemented}`

/** One case: its events, repository and faults, and what it must give. */
export interface Case {
  readonly name: string
  readonly events: ReadonlyArray<ProjectEvent>
  readonly repository?: Readonly<Record<string, Tree>>
  readonly faults?: Faults
  readonly rows: ReadonlyArray<ReadonlyArray<unknown>>
  readonly reason: UnsupportedReason
  readonly where: AtEvent
}

/** The repository without the implementer's tree. */
const missingImplemented = Object.fromEntries(
  Object.entries(repository).filter(([id]) => id !== trees.implemented),
)

/** A header for a.txt's change, as git prints it, then a path's bytes. */
const notUtf8 = new Uint8Array([
  ...bytesOf(`:100644 100644 ${blob("a")} ${blob("2")} M\0a`),
  0xff,
  0,
])

/**
 * Every case an event makes, over the trees `made`, opened by `open`; two
 * back-ups to one target among them.
 */
export const eventCasesOver = (
  open: SessionOpened,
  made: Trees,
): ReadonlyArray<Case> => {
  const done = implementedOver(open, made)
  const later = attempt(9, Roles.Implementer, made.implemented, made.changed)
  const reviewed = [
    ...done,
    ...attempt(2, Roles.Reviewer, made.implemented, made.reviewed),
  ]
  return [
    {
      name: "a retry's request",
      events: [...done, retryRequested(1, made.open), ...later],
      rows: before,
      reason: UnsupportedReasons.RetryRequested,
      where: at(7),
    },
    {
      name: "a retry's result",
      events: [...done, stepRetried(1), ...later],
      rows: before,
      reason: UnsupportedReasons.RetryResult,
      where: at(7),
    },
    {
      name: "a back-up's request",
      events: [...done, backUpRequested(1, made.implemented), ...later],
      rows: before,
      reason: UnsupportedReasons.BackUpRequested,
      where: at(7),
    },
    {
      name: "a back-up's result",
      events: [...done, backedUp(1), ...later],
      rows: before,
      reason: UnsupportedReasons.BackUpResult,
      where: at(7),
    },
    {
      name: "two back-ups to one target",
      events: [
        ...done,
        backUpRequested(1, made.implemented),
        backedUp(1),
        backUpRequested(1, made.implemented),
        backedUp(1),
      ],
      rows: before,
      reason: UnsupportedReasons.BackUpRequested,
      where: at(7),
    },
    {
      name: "a step the owner ended",
      events: [
        ...done,
        intent(2, Roles.Reviewer),
        atStart(2, made.implemented),
        endedByOwner(2),
        ...later,
      ],
      rows: before,
      reason: UnsupportedReasons.EndedByOwner,
      where: at(9),
    },
    {
      name: "a running attempt",
      events: [
        ...done,
        intent(2, Roles.Reviewer),
        atStart(2, made.implemented),
      ],
      rows: before,
      reason: UnsupportedReasons.AttemptRunning,
      where: at(7, 2),
    },
    runningOn("a running attempt on another tree", reviewed, made.open),
    runningOn("a running attempt on a tree git lacks", reviewed, absent),
    {
      name: "a finished attempt with no kept end tree",
      events: [
        ...done,
        intent(2, Roles.Reviewer),
        atStart(2, made.implemented),
        finish(2),
        ...later,
      ],
      rows: before,
      reason: UnsupportedReasons.EndNotKept,
      where: at(9, 2),
    },
  ]
}

/** Every unsupported case, two back-ups to one target among them. */
export const cases: ReadonlyArray<Case> = [
  ...eventCasesOver(opened(), trees),
  {
    name: "a missing object",
    events: implemented,
    repository: missingImplemented,
    rows: beforeImplementer,
    reason: UnsupportedReasons.TreeMissing,
    where: at(6, 1),
  },
  {
    name: "a failed read",
    events: implemented,
    faults: { exits: [implementerLink] },
    rows: beforeImplementer,
    reason: UnsupportedReasons.ReadFailed,
    where: at(6, 1),
  },
  {
    name: "an undecodable read",
    events: implemented,
    faults: { outputs: { [implementerLink]: bytesOf("not a diff") } },
    rows: beforeImplementer,
    reason: UnsupportedReasons.ReadUndecodable,
    where: at(6, 1),
  },
  {
    name: "a path that is not UTF-8",
    events: implemented,
    faults: { outputs: { [implementerLink]: notUtf8 } },
    rows: beforeImplementer,
    reason: UnsupportedReasons.PathNotUtf8,
    where: at(6, 1),
  },
  {
    name: "a gitlink that changed",
    events: implemented,
    repository: {
      ...repository,
      [trees.implemented]: { "a.txt": file("a"), sub: ["160000", blob("c")] },
    },
    rows: beforeImplementer,
    reason: UnsupportedReasons.GitlinkChanged,
    where: at(6, 1),
  },
]
