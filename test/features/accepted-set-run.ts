// The generated logs of the accepted-set property (dogfood-25 owner ruling
// 1, the task's "The accepted set, generated" row) and the reference it is
// judged against. A run is a list of choices; each picks one step: an
// implementation, a review handed a tree from a small pool, a change between
// two trees of the pool (so chains, reverts, reversed edges and components
// not reachable from the reviewed tree arise), a back-up to an earlier
// target (past a newer review), a review of the last reviewed tree again
// under a new id, and a change naming another session. A closed session with
// a change of its own comes before every run. The reference is written here
// from the design's definition, apart from Features: the post-review changes
// are the session's `ChangeRecorded`s after the selected review's `Intended`
// in log order, and the set is grown until a pass adds nothing.
import { Arbitrary, Array as Arr, Option, Schema, String as Str } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { Intended } from "../../src/domain/events.ts"
import { type OpId, Revision } from "../../src/domain/ids.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionId } from "../../src/domain/session.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { reviewedPointOf } from "../../src/features/session-line-reviewed.ts"
import { changeOpId, changeRecorded } from "./line-changes.ts"
import {
  backedUp,
  backUpRequested,
  toAttempt,
  toOpen,
} from "./line-requests.ts"
import {
  approved,
  closed,
  finished,
  hash,
  intended,
  opened,
  sessionId,
} from "./session-fixtures.ts"

/** The trees a run picks from. */
const poolSize = 5

/** The largest choice. */
const maxChoice = 1_000_000

/** The most steps a run takes. */
export const stepsPerRun = 16

/** The property's fixed run. */
export const acceptedRuns = 300

export const acceptedSeed = 20261207

/** Another session, closed before the run's session opens. */
const otherSession = SessionId.make("s-0")

/** Tree `i` of the pool, distinct from every fixture tree. */
export const poolTree = (i: number) =>
  Revision.make(Str.padStart(40, "9")(String(i % poolSize)))

/** What a run has built so far. */
interface Built {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly attempts: number
  readonly changes: number
  readonly lastReviewed: Option.Option<Revision>
}

/** Change `k` of the other session, from `from` to `to`. */
const foreignChange = (k: number, from: Revision, to: Revision) =>
  new ChangeRecorded({
    sessionId: otherSession,
    opId: changeOpId(k),
    by: ChangeAuthors.Owner,
    note: "another session's edit",
    from,
    to,
    paths: [],
    patchFile: `/state/s-0.${changeOpId(k)}.change.patch`,
    patchDigest: hash,
  })

/** The other session's open, change and close, then this session's open. */
const prelude: ReadonlyArray<ProjectEvent> = [
  opened(otherSession),
  foreignChange(900, poolTree(0), poolTree(1)),
  closed(CloseKinds.Abandoned, otherSession),
  opened(),
]

/** Nothing built yet but the prelude. */
const initial: Built = {
  events: prelude,
  attempts: 0,
  changes: 0,
  lastReviewed: Option.none(),
}

/** `built` with `events` appended. */
const withEvents = (built: Built, events: ReadonlyArray<ProjectEvent>) => ({
  ...built,
  events: Arr.appendAll(built.events, events),
})

/** A usable implementation. */
const implementStep = (built: Built): Built => {
  const n = built.attempts + 1
  return {
    ...withEvents(built, [intended(n), finished(n, new Success())]),
    attempts: n,
  }
}

/** A review handed `tree`, asking for changes or passing by `choice`. */
const reviewStep = (built: Built, tree: Revision, choice: number): Built => {
  const n = built.attempts + 1
  const outcome = choice % 2 === 0 ? new ChangesRequested() : new Success()
  return {
    ...withEvents(built, [
      approved(built.attempts, Roles.Reviewer, tree),
      intended(n, Roles.Reviewer),
      finished(n, outcome),
    ]),
    attempts: n,
    lastReviewed: Option.some(tree),
  }
}

/** A change between two pool trees `choice` picks; never from a tree to it. */
const changeStep = (built: Built, choice: number): Built => {
  const k = built.changes + 1
  const from = poolTree(choice)
  const to = poolTree(choice + 1 + (Math.floor(choice / poolSize) % 3))
  return {
    ...withEvents(built, [changeRecorded(k, from, to)]),
    changes: k,
  }
}

/** A back-up to the open or attempt `choice` picks, request then result. */
const backUpStep = (built: Built, choice: number): Built => {
  const pick = choice % (built.attempts + 1)
  const target = pick === 0 ? toOpen : toAttempt(pick)
  return withEvents(built, [backUpRequested(target), backedUp(target)])
}

/** A change naming the other session, which this session never counts. */
const foreignChangeStep = (built: Built, choice: number): Built =>
  withEvents(built, [
    foreignChange(800 + built.changes, poolTree(choice), poolTree(0)),
  ])

/** The step `choice` picks after `built`. */
const stepped = (built: Built, choice: number): Built => {
  const kind = choice % 6
  const rest = Math.floor(choice / 6)
  return kind === 0
    ? implementStep(built)
    : kind === 1
      ? reviewStep(built, poolTree(rest), rest)
      : kind === 2 || kind === 3
        ? changeStep(built, rest)
        : kind === 4
          ? backUpStep(built, rest)
          : Option.match(built.lastReviewed, {
              onNone: () => foreignChangeStep(built, rest),
              onSome: (tree) => reviewStep(built, tree, rest),
            })
}

/** Every prefix of the log a run builds from `choices`, the prelude first. */
export const prefixesOf = (
  choices: ReadonlyArray<number>,
): ReadonlyArray<ReadonlyArray<ProjectEvent>> => {
  const built = Arr.scan(choices, initial, stepped)
  const last = Option.getOrElse(Arr.last(built), () => initial)
  return Arr.map(
    Arr.range(Arr.length(prelude), Arr.length(last.events)),
    (length) => Arr.take(last.events, length),
  )
}

/** The property's input. */
export const acceptedChoices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: 1, maxLength: stepsPerRun },
)

/**
 * The reference accepted set after `log`: the tree of the review
 * `reviewedPointOf` selects, grown by every change of the session logged
 * after that review's `Intended` whose `from` is in the set, until a pass
 * adds nothing; empty with no such review.
 */
export const referenceAccepted = (
  log: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<Revision> =>
  Option.match(Option.flatMap(lineOf(log), reviewedPointOf), {
    onNone: () => [],
    onSome: (point) => grown([point.tree], changesAfter(log, point.opId)),
  })

/** The session's changes after the `Intended` of `opId`, in log order. */
const changesAfter = (
  log: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): ReadonlyArray<ChangeRecorded> => {
  const isIntent = (event: ProjectEvent) =>
    Schema.is(Intended)(event) && event.opId === opId
  const cut = Option.getOrElse(Arr.findLastIndex(log, isIntent), () => 0)
  const changes = Arr.filter(Arr.drop(log, cut), Schema.is(ChangeRecorded))
  return Arr.filter(changes, (change) => change.sessionId === sessionId)
}

/** The set grown by one pass of every change, until none adds a tree. */
const grown = (
  accepted: ReadonlyArray<Revision>,
  changes: ReadonlyArray<ChangeRecorded>,
): ReadonlyArray<Revision> => {
  const next = new Set(accepted)
  for (const change of changes) {
    if (next.has(change.from)) {
      next.add(change.to)
    }
  }
  return next.size === accepted.length
    ? accepted
    : grown(Array.from(next), changes)
}
