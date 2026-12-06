// `CurrentTreeUnknown` through Program, at the open and at an end
// separately (dogfood-22 owner rulings 4 to 6): with no `KeptAtOpen`,
// `implement` is refused with it; after a usable attempt with no
// `KeptAtEnd`, `review`, `correct`, `close --finished` and `tl change` are.
// Each is decided from the log alone, over a ledger and a worktree check
// that fail if they are reached, with the owner's real `--attest`
// (`NotAttested` beside it when missing). `back-up` to the open still runs
// with the tree unknown; to a target with no kept tree it is `NoKeptTree`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import {
  BackedUp,
  BackUpToAttempt,
  BackUpToOpen,
  SessionOpened,
} from "../../src/domain/events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { backedUpTo, failingObservations } from "./back-up-fixtures.ts"
import { changeContextOf } from "./change-steps.ts"
import { logChange } from "../../src/program/change.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { handAttempt, reasonTags } from "./drift-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, opened, refusedFor, tranche } from "./session-steps.ts"

/** The hex digits of a SHA-256 digest. */
const sha256HexDigits = 64

/** Opens a session by hand on the harness's worktree, keeping no tree. */
const openedUnkept = (harness: Harness) =>
  append(harness, [
    new SessionOpened({
      sessionId: SessionId.make("s-unkept"),
      tranche,
      taskPath: harness.taskFile,
      taskSha256: Sha256.make(
        Arr.join(Arr.replicate("a", sha256HexDigits), ""),
      ),
      baseRevision: harness.base,
      worktree: {
        path: harness.worktree.path,
        gitDir: harness.worktree.gitDir,
        commonDir: harness.worktree.commonDir,
      },
    }),
  ])

/** Runs `effect` and expects exactly `tags`, nothing appended. */
const refusedExactly = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
  tags: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    expect(reasonTags(yield* Effect.exit(effect))).toEqual(tags)
    expect(yield* eventsOf(harness)).toEqual(before)
  })

const implementAtOpen = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openedUnkept(harness)
    yield* refusedExactly(
      harness,
      implement(failingObservations(harness), { waive: false }),
      ["CurrentTreeUnknown"],
    )
    expect(harness.snapshotCalls).toEqual([])
  })

/** A session whose usable implementation kept no end tree. */
const unkeptEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    return yield* handAttempt(
      harness,
      "op-impl",
      Roles.Implementer,
      new Success(),
      Option.none(),
    )
  })

const reviewAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* unkeptEnd(harness)
    const failing = failingObservations(harness)
    yield* refusedExactly(
      harness,
      review(failing, { waive: true, attest: true }),
      ["CurrentTreeUnknown"],
    )
    yield* refusedExactly(
      harness,
      review(failing, { waive: true, attest: false }),
      ["NotAttested", "CurrentTreeUnknown"],
    )
  })

const correctAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* unkeptEnd(harness)
    yield* handAttempt(
      harness,
      "op-review",
      Roles.Reviewer,
      new ChangesRequested(),
      Option.none(),
    )
    const failing = failingObservations(harness)
    const findingsFile = `${harness.dir}/owner-findings.md`
    yield* refusedExactly(
      harness,
      correct(failing, { findingsFile, waive: false, attest: true }),
      ["CurrentTreeUnknown"],
    )
    yield* refusedExactly(
      harness,
      correct(failing, { findingsFile, waive: false, attest: false }),
      ["NotAttested", "CurrentTreeUnknown"],
    )
  })

const closeAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* unkeptEnd(harness)
    yield* handAttempt(
      harness,
      "op-review",
      Roles.Reviewer,
      new Success(),
      Option.none(),
    )
    const failing = failingObservations(harness)
    yield* refusedExactly(
      harness,
      closeFinished(failing, { note: "", attest: true }),
      ["CurrentTreeUnknown"],
    )
    yield* refusedExactly(
      harness,
      closeFinished(failing, { note: "", attest: false }),
      ["NotAttested", "CurrentTreeUnknown"],
    )
  })

const changeAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* unkeptEnd(harness)
    const context = changeContextOf(harness)
    const failing = {
      ...context,
      capabilities: {
        ...context.capabilities,
        checkWorktree: failingObservations(harness).capabilities.checkWorktree,
      },
    }
    yield* refusedExactly(
      harness,
      logChange(failing, { by: ChangeAuthors.Owner, note: "Hand edit." }),
      ["CurrentTreeUnknown"],
    )
    expect(harness.snapshotCalls).toEqual([])
  })

const backUpWithTreeUnknown = (harness: Harness) =>
  Effect.gen(function* () {
    const opId = yield* unkeptEnd(harness)
    yield* refusedFor(
      harness,
      backedUpTo(harness, new BackUpToAttempt({ opId })),
      ["NoKeptTree"],
    )
    const result = yield* backedUpTo(harness, new BackUpToOpen())
    expect(result).toEqual(
      new BackedUp({ sessionId: result.sessionId, target: new BackUpToOpen() }),
    )
    expect(harness.snapshotCalls).toEqual([])
  })

describe("CurrentTreeUnknown through Program", () => {
  it.effect("refuses implement on an open never kept", () =>
    withHarness({}, implementAtOpen),
  )
  it.effect("refuses review after an end never kept", () =>
    withHarness({}, reviewAtEnd),
  )
  it.effect("refuses correct after an end never kept", () =>
    withHarness({}, correctAtEnd),
  )
  it.effect("refuses close --finished after an end never kept", () =>
    withHarness({}, closeAtEnd),
  )
  it.effect("refuses tl change after an end never kept", () =>
    withHarness({}, changeAtEnd),
  )
  it.effect(
    "lets back-up to the open run, and refuses one to the unkept end with " +
      "NoKeptTree",
    () => withHarness({}, backUpWithTreeUnknown),
  )
})
