// The current tree on fixed folds (dogfood-22 owner ruling 4; shared session
// record design, section 1), every tree in a case distinct from the others
// so a fold that reads the wrong event shows the wrong tree: a change, a
// missing kept open or end, a second `Finished`, a back-up and a retry
// restoring a request's tree, a `SnapshotTaken` and another session's
// kept open, none of which may be read.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import {
  Crashed,
  ChangesRequested,
  RateLimited,
  Success,
} from "../../src/domain/outcomes.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  BackedUp,
  BackUpRequested,
  type BackUpTarget,
  RetryRequested,
  SnapshotKept,
  SnapshotTaken,
  StepRetried,
} from "../../src/domain/events.ts"
import { SessionId } from "../../src/domain/session.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { currentTreeOf } from "../../src/features/session-current-tree.ts"
import { foldSession } from "../../src/features/session.ts"
import { attempt, endedByTheOwner } from "./line-batches.ts"
import {
  approvedAtOpen,
  batchI,
  keptAtEnd,
  openBatch,
} from "./line-kept-trees.ts"
import { endTree, openTree, reviewTree, toAttempt } from "./line-requests.ts"
import { changeTree, loggedChange, movedEndTree } from "./line-changes.ts"
import {
  base,
  finished,
  hash,
  opId,
  opened,
  sessionId,
} from "./session-fixtures.ts"

/** The current tree the log folds to, as the rules read it. */
const currentIn = (log: ReadonlyArray<ProjectEvent>) =>
  currentTreeOf(foldSession(log).state)

/** The open session's own `currentTree` fact, none with no session open. */
const factIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(
    openSessionOf(foldSession(log).state),
    (session) => session.currentTree,
  )

/** Both readings of the current tree: the rules' and the session's. */
const expectCurrent = (
  log: ReadonlyArray<ProjectEvent>,
  tree: Option.Option<Revision>,
) => {
  expect(currentIn(log)).toEqual(tree)
  expect(factIn(log)).toEqual(tree)
}

/** The implementation, usable, with no end kept. */
const implementedUnkept: ReadonlyArray<ProjectEvent> = [
  ...openBatch,
  ...attempt(1, Roles.Implementer, Option.none(), new Success()),
]

/** The implementation, usable, with its end kept on {@link endTree}. */
const implemented: ReadonlyArray<ProjectEvent> = [
  ...implementedUnkept,
  keptAtEnd(1),
]

/** The open of `id` kept on `tree`. */
const keptOpenOf = (id: SessionId, tree: Revision) =>
  new SnapshotKept({
    sessionId: id,
    point: new KeptAtOpen(),
    tree,
    ref: `refs/tarlatan/${id}/open`,
    excludeDigest: hash,
  })

/** A back-up to `target` requested with `tree`, then completed. */
const backedUpWith = (
  target: BackUpTarget,
  tree: Revision,
): ReadonlyArray<ProjectEvent> => [
  new BackUpRequested({
    sessionId,
    target,
    tree,
    excludeDigest: hash,
    keepCount: false,
    note: "Back up.",
  }),
  new BackedUp({ sessionId, target }),
]

describe("the current tree of fixed folds", () => {
  it("is the open's kept tree, then a change's `to` in OpenNoAttempt", () => {
    expectCurrent(openBatch, Option.some(openTree))
    expectCurrent(
      [...openBatch, ...loggedChange(1, openTree, changeTree(1))],
      Option.some(changeTree(1)),
    )
  })

  it("is none with no KeptAtOpen, though the base is a revision", () => {
    const log = [opened(), approvedAtOpen]
    expectCurrent(log, Option.none())
    expect(currentIn(log)).not.toEqual(Option.some(base))
  })

  it("never counts another session's KeptAtOpen", () => {
    const other = SessionId.make("s-2")
    expectCurrent(
      [opened(), keptOpenOf(other, changeTree(8)), approvedAtOpen],
      Option.none(),
    )
    expectCurrent(
      [...openBatch, keptOpenOf(other, changeTree(9))],
      Option.some(openTree),
    )
  })

  it("is a usable implementation's kept end, none when not kept", () => {
    expectCurrent(implemented, Option.some(endTree(1)))
    expectCurrent(implementedUnkept, Option.none())
  })

  it("is none after an unusable implementation", () => {
    expectCurrent(
      [
        ...openBatch,
        ...attempt(
          1,
          Roles.Implementer,
          Option.none(),
          new Crashed({ signal: "SIGKILL" }),
        ),
        keptAtEnd(1),
      ],
      Option.none(),
    )
  })

  it("is moved by a change, not by a second Finished of an attempt", () => {
    const changed = [
      ...implemented,
      ...loggedChange(1, endTree(1), changeTree(1)),
    ]
    expectCurrent(changed, Option.some(changeTree(1)))
    expectCurrent(
      [...changed, finished(1, new Success())],
      Option.some(changeTree(1)),
    )
  })

  it("ignores a SnapshotTaken of another tree", () => {
    const taken = new SnapshotTaken({
      sessionId,
      forOpId: opId(1),
      tree: changeTree(3),
    })
    expectCurrent([...implemented, taken], Option.some(endTree(1)))
  })

  it("is never moved by a review, whatever end it keeps", () => {
    expectCurrent(
      [
        ...implemented,
        ...attempt(2, Roles.Reviewer, Option.some(1), new ChangesRequested()),
        keptAtEnd(2, movedEndTree(2)),
      ],
      Option.some(endTree(1)),
    )
  })

  it(
    "is the requested tree after a back-up to the review that follows a " +
      "rate-limited correction",
    () => {
      const log = [
        ...implemented,
        ...attempt(2, Roles.Reviewer, Option.some(1), new ChangesRequested()),
        keptAtEnd(2, movedEndTree(2)),
        ...attempt(
          3,
          Roles.Corrector,
          Option.some(2),
          new RateLimited({ windows: [] }),
        ),
        keptAtEnd(3),
      ]
      expectCurrent(log, Option.none())
      expectCurrent(
        [...log, ...backedUpWith(toAttempt(2), reviewTree(2))],
        Option.some(reviewTree(2)),
      )
    },
  )

  it("is the retried attempt's start after a retry", () => {
    const start = movedEndTree(5)
    const interrupted = [
      ...implemented,
      ...batchI(2, Roles.Reviewer, Option.some(1)),
      ...endedByTheOwner(2),
    ]
    expectCurrent(interrupted, Option.none())
    expectCurrent(
      [
        ...interrupted,
        new RetryRequested({
          sessionId,
          endedOpId: opId(2),
          tree: start,
          excludeDigest: hash,
          note: "Run it again.",
        }),
        new StepRetried({ sessionId, endedOpId: opId(2) }),
      ],
      Option.some(start),
    )
  })
})
