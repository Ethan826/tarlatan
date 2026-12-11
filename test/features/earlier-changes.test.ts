// Dogfood-37 rulings 1 and 2, pure. Selection: the changes a brief lists as
// logged earlier are the open session's changes, in log order, that are
// not in its window (`postReviewChanges`), on every line, never another
// session's; a first review has none. Counterexamples: only the changes
// before the first review; a cross-session change listed; the list sorted
// by operation id (the ids here sort against log order); a window change
// listed twice; the discarded line's change dropped. Comparison: a path
// differs exactly when it is among the differing path names, in the
// change's order. Counterexamples: one differing path marking every path;
// a path outside the change listed; alphabetical reordering. New behavior.
// The base run needs a stub of src/features/earlier-changes.ts (correction
// F5): `earlierChangesOf` returning [] and `comparedChangeOf` returning
// the change with no paths; with it every assertion is reached.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
  type PathChange,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import type { ComparedPath } from "../../src/domain/earlier-changes.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  comparedChangeOf,
  earlierChangesOf,
} from "../../src/features/earlier-changes.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp, toAttempt } from "./line-requests.ts"
import {
  approved,
  finished,
  hash,
  intended,
  opened,
  sessionId,
} from "./session-fixtures.ts"

/** A tree for the fixtures: `k` padded with `9`. */
const tree = (k: number) => Revision.make(String(k).padStart(40, "9"))

/** A change of the fixtures' session with operation `id`, writing `paths`. */
const change = (
  id: string,
  paths: ReadonlyArray<PathChange> = [],
  session = sessionId,
) =>
  new ChangeRecorded({
    sessionId: session,
    opId: OpId.make(id),
    by: ChangeAuthors.Owner,
    note: `change ${id}`,
    from: tree(1),
    to: tree(2),
    paths,
    patchFile: `/state/${id}.change.patch`,
    patchDigest: hash,
  })

/** A, B and C, whose ids sort against the order they are logged in. */
const changeA = change("op-z")
const changeB = change("op-m")
const changeC = change("op-a")

/** Another session's change reusing A's operation id. */
const foreignA = change("op-z", [], SessionId.make("s-0"))

/**
 * Attempt `n` of `role`, approved from attempt `from` with tree `n`,
 * finishing with `outcome`.
 */
const step = (
  n: number,
  role: Role,
  outcome: StepOutcome,
  from: number,
): ReadonlyArray<ProjectEvent> => [
  approved(from, role, tree(n)),
  intended(n, role),
  finished(n, outcome),
]

/** A review asking for changes, attempt `n`, after attempt `from`. */
const review = (n: number, from = n - 1) =>
  step(n, Roles.Reviewer, new ChangesRequested(), from)

/** A correction, attempt `n`, answering review `from`. */
const correction = (n: number, from = n - 1) =>
  step(n, Roles.Corrector, new Success(), from)

/** The open, the implementation (attempt 1) and A. */
const implemented: ReadonlyArray<ProjectEvent> = [
  opened(),
  foreignA,
  intended(1),
  finished(1, new Success()),
  changeA,
]

/**
 * A before review 1 (attempt 2), B between reviews 1 and 2 (attempt 4), C
 * after review 2: the state a correction answering review 2 reads.
 */
const afterReviewTwo: ReadonlyArray<ProjectEvent> = [
  ...implemented,
  ...review(2),
  ...correction(3),
  changeB,
  ...review(4),
  changeC,
]

/** The open session `log` folds to and its earlier and window changes. */
const selection = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(openSessionOf(foldSession(log).state), (session) => ({
    earlier: earlierChangesOf(session, log),
    window: Arr.map(session.postReviewChanges, (shown) => shown.opId),
  }))

/** Whether a change belongs to a session other than the fixtures'. */
const isForeign = (each: ChangeRecorded) => each.sessionId !== sessionId

/** A selection's earlier list. */
interface Selected {
  readonly earlier: ReadonlyArray<ChangeRecorded>
}

/** The changes of a selection's earlier list from another session. */
const foreignOf = (found: Selected) => Arr.filter(found.earlier, isForeign)

describe("the changes logged earlier (dogfood-37 ruling 1)", () => {
  it("a correction answering review 2: earlier [A, B], window [C]", () => {
    expect(selection(afterReviewTwo)).toEqual(
      Option.some({ earlier: [changeA, changeB], window: [changeC.opId] }),
    )
  })

  it("the review after review 2: the same", () => {
    expect(selection([...afterReviewTwo, ...correction(5)])).toEqual(
      Option.some({ earlier: [changeA, changeB], window: [changeC.opId] }),
    )
  })

  it("a first review: none, every change in its window", () => {
    expect(selection(implemented)).toEqual(
      Option.some({ earlier: [], window: [changeA.opId] }),
    )
  })

  it("another session's change with A's id is never one", () => {
    expect(Option.map(selection(afterReviewTwo), foreignOf)).toEqual(
      Option.some([]),
    )
  })

  it("a back-up moving the cutoff earlier: followed on every line", () => {
    const discardedBefore = change("op-y")
    const discardedAfter = change("op-b")
    const log = [
      ...implemented,
      ...review(2),
      ...correction(3),
      discardedBefore,
      ...backUp(toAttempt(2)),
      ...correction(4, 2),
      ...review(5),
      ...correction(6),
      ...review(7),
      discardedAfter,
      ...backUp(toAttempt(6)),
    ]
    expect(selection(log)).toEqual(
      Option.some({
        earlier: [changeA, discardedBefore],
        window: [discardedAfter.opId],
      }),
    )
  })
})

/** A path with its status. */
const path = (
  name: string,
  status: PathChange["status"] = PathChangeStatuses.Modified,
): PathChange => ({ path: name, status })

/** The paths of the change the comparison tests use, in its order. */
const written = [
  path("docs/z.md"),
  path("AGENTS.md"),
  path("old.md", PathChangeStatuses.Deleted),
]

/** A compared path as its name, its status and whether the tree has it. */
const outcome = (each: ComparedPath) => [
  each.changed.path,
  each.changed.status,
  each.treeHasIt,
]

/** Each compared path of the test change, as {@link outcome} gives it. */
const outcomes = (differing: ReadonlyArray<string>) =>
  Arr.map(comparedChangeOf(change("op-k", written), differing).paths, outcome)

describe("the comparison of an earlier change (dogfood-37 ruling 2)", () => {
  it("marks only the differing paths, in the change's order", () => {
    expect(outcomes(["AGENTS.md", "other.md"])).toEqual([
      ["docs/z.md", PathChangeStatuses.Modified, true],
      ["AGENTS.md", PathChangeStatuses.Modified, false],
      ["old.md", PathChangeStatuses.Deleted, true],
    ])
  })

  it("gives every path the same with no differing path", () => {
    expect(outcomes([])).toEqual([
      ["docs/z.md", PathChangeStatuses.Modified, true],
      ["AGENTS.md", PathChangeStatuses.Modified, true],
      ["old.md", PathChangeStatuses.Deleted, true],
    ])
  })

  it("changes nothing for a differing path the change did not write", () => {
    expect(outcomes(["other.md"])).toEqual(outcomes([]))
  })

  it("keeps the change itself, with each of its paths compared", () => {
    const compared = comparedChangeOf(change("op-k", written), ["AGENTS.md"])
    expect(compared).toEqual({
      change: change("op-k", written),
      paths: [
        { changed: path("docs/z.md"), treeHasIt: true },
        { changed: path("AGENTS.md"), treeHasIt: false },
        {
          changed: path("old.md", PathChangeStatuses.Deleted),
          treeHasIt: true,
        },
      ],
    })
  })
})
