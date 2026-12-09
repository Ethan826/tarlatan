// Dogfood-33 ruling 2, the points a Codex session review can stop at:
// interrupted after spawn during the start-time listing, and a failed
// `Launched` append, each with the client possibly running, leave the
// directory in place with exactly one stderr line naming it; a failed
// recording after the exit removes it, the directory shown to exist, as
// Codex's `TMPDIR`, when Codex started (review W1); a failure before
// `mkdtemp` (the scratch directory refused) and a failed creation make
// nothing and start no client, a failed creation naming its path, with
// no `Intended` appended; a failed removal gives the editor's warning;
// with no scratch root (`HOME` unset) the review is refused with the editor's
// `homeUnset` and no client starts. Counterexamples: removal while the
// client may run; the partly made directory left behind; a fallback to
// the system temporary directory. New behavior; at the base (fe5c0d1) a
// Codex review makes no directory.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Option,
  Schema,
} from "effect"
import { Intended, Launched, ProjectLogError } from "../../src/domain/events.ts"
import {
  TestLaunchFilesFailed,
  TestLaunchPathRefused,
} from "../../src/domain/test-commands.ts"
import { review } from "../../src/program/review.ts"
import { ReviewScratchFiles } from "../../src/program/review-scratch.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { TreeRemovalFailed } from "../../src/runtime/remove-tree.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement } from "./handoff-steps.ts"
import {
  leftUnderRemoved,
  leftWarning,
  madeAtStart,
  observingStarts,
  reviewUser,
  startedThen,
  startingWith,
  temporaryDirectories,
} from "./review-tmpdir-harness.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { admittedAsToday } from "./review-tmpdir-admission.ts"
import { waivedOf } from "./session-steps.ts"
import { countingFiles, diskReviewScratchFiles } from "./review-tmpdir-files.ts"

/** `review --waive --attest` over `harness`'s context, or `context`. */
const reviewRun = (harness: Harness, context = harness.context) =>
  review(context, { waive: true, attest: true })

/** The harness's scratch directory. */
const scratchOf = (harness: Harness) => `${harness.dir}/scratch`

const interruptedInListing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const started = yield* Deferred.make<ClientLaunch>()
    const context = startingWith(
      harness.context,
      startedThen(started, Effect.never),
    )
    const fiber = yield* Effect.forkChild(reviewRun(harness, context))
    const launch = yield* Deferred.await(started)
    const [made = ""] = temporaryDirectories(scratchOf(harness))
    yield* Fiber.interrupt(fiber)
    expect(launch.env.TMPDIR).toBe(made)
    expect(temporaryDirectories(scratchOf(harness))).toEqual([made])
    expect(harness.warned).toEqual([leftWarning(made)])
  })

const launchedAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.client.enqueue(codexReviewClean)
    const refused = new ProjectLogError({ reason: "injected" })
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(Launched))
        ? Option.some(refused)
        : Option.none(),
    )
    const exit = yield* Effect.exit(reviewRun(harness))
    expect(exit).toEqual(Exit.fail(refused))
    const left = temporaryDirectories(scratchOf(harness))
    expect(left).toHaveLength(1)
    expect(harness.warned).toEqual(Arr.map(left, leftWarning))
  })

const recordingFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.client.enqueue(codexReviewClean)
    harness.inject.publishFails = Option.some((path) =>
      path.endsWith(".raw.jsonl"),
    )
    const observed = observingStarts(harness.context, scratchOf(harness))
    const exit = yield* Effect.exit(reviewRun(harness, observed.context))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(harness.client.launches).toHaveLength(2)
    madeAtStart(reviewUser, observed.seen)
    expect(temporaryDirectories(scratchOf(harness))).toEqual([])
    expect(leftUnderRemoved(scratchOf(harness))).toEqual([])
    expect(harness.warned).toEqual([])
  })

const refusedBeforeMkdtemp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const counted = countingFiles({
      ...diskReviewScratchFiles,
      prepareRoot: () =>
        Effect.fail(
          new TestLaunchPathRefused({
            role: "the scratch directory",
            path: "/x",
            reason: "is a link",
          }),
        ),
    })
    const exit = yield* Effect.exit(
      Effect.provideService(
        reviewRun(harness),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(counted.made).toEqual([])
    expect(harness.client.launches).toHaveLength(1)
  })

const creationFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const failed = new TestLaunchFilesFailed({
      path: "/scratch/s.op.",
      reason: "EACCES",
    })
    const counted = countingFiles({
      ...diskReviewScratchFiles,
      make: () => Effect.fail(failed),
    })
    const waivedBefore = (yield* waivedOf(harness)).length
    harness.trace.length = 0
    const exit = yield* Effect.exit(
      Effect.provideService(
        reviewRun(harness),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(exit).toEqual(Exit.fail(failed))
    expect(counted.made).toHaveLength(1)
    expect(harness.client.launches).toHaveLength(1)
    const intents = Arr.filter(yield* eventsOf(harness), Schema.is(Intended))
    expect(intents).toHaveLength(1)
    admittedAsToday(harness, waivedBefore, yield* waivedOf(harness))
  })

const removalFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.client.enqueue(codexReviewClean)
    const context = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        removeTree: () =>
          Effect.succeed(new TreeRemovalFailed({ reason: "busy" })),
      },
    }
    yield* reviewRun(harness, context)
    const [removed = ""] = leftUnderRemoved(scratchOf(harness))
    expect(harness.warned).toHaveLength(1)
    expect(harness.warned[0]).toMatch(/^tarlatan: could not remove .*: busy$/)
    expect(harness.warned[0]).toContain(`/removed/${removed}`)
  })

const homeUnset = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = {
      ...harness.context,
      settings: {
        ...harness.context.settings,
        testRoots: {
          ...harness.context.settings.testRoots,
          scratchRoot: Option.none(),
        },
      },
    }
    const exit = yield* Effect.exit(reviewRun(harness, context))
    expect(exit).toEqual(
      Exit.fail(
        new TestLaunchPathRefused({
          role: "the scratch directory",
          path: "",
          reason: "HOME is unset",
        }),
      ),
    )
    expect(harness.client.launches).toHaveLength(1)
  })

describe("a Codex review's temporary directory at each point", () => {
  it.effect(
    "is left, named once, when interrupted in the start-time listing",
    () => withHarness({ repository: true }, interruptedInListing),
    repositoryHarnessMillis,
  )
  it.effect(
    "is left, named once, when the Launched append fails",
    () => withHarness({ repository: true }, launchedAppendFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "is removed when the recording after the exit fails",
    () => withHarness({ repository: true }, recordingFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "is never made when the scratch directory is refused",
    () => withHarness({ repository: true }, refusedBeforeMkdtemp),
    repositoryHarnessMillis,
  )
  it.effect(
    "fails creation naming its path, after admission, starting nothing",
    () => withHarness({ repository: true }, creationFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "gives the editor's warning when its removal fails",
    () => withHarness({ repository: true }, removalFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "is refused homeUnset with no scratch root, starting nothing",
    () => withHarness({ repository: true }, homeUnset),
    repositoryHarnessMillis,
  )
})
