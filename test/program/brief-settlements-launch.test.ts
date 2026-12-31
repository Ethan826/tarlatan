// Settlements in the briefs through the launches (dogfood-56 ruling 14,
// fact 12; review my7pzfyl-g3mm42 F4), over a disposable repository. A
// change settles F1 of the first review; the review that ruling 1 lets
// run lists the settlement under the change, with the request to check
// it; that review stops early with findings; the correction of it and the
// review after the correction list the change in the section "Changes
// logged earlier in this session", with the same settlement text, the
// correction without the request. A settlement that a later change back
// to the reviewed tree made lapse, and one whose finding was overruled,
// are in no brief, though the change is listed; one that lapsed while
// `changesHeldBy` still holds its change is in brief-settlements-held.test.ts.
// When the settlements alone make the brief too long, `review` is refused
// with `BriefTooLarge` and nothing is appended or launched; no brief file
// is left and no file was published (review my9ekknj-kbdqgt F3; dogfood-57
// fact 3). The shared steps are in brief-settlements-steps.ts.
// Counterexamples: a settlement in one section only; a reviewer asked to
// check a change the tree does not include; a brief too long published,
// also one removed again.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Order, Schema } from "effect"
import { readdirSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Roles } from "../../src/domain/roles.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { foldSession } from "../../src/features/session.ts"
import { overrule } from "../../src/program/rulings.ts"
import { BriefTooLarge } from "../../src/program/session-errors.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  greeting,
  lastChangeOp,
  raised,
  settledBy,
  settlementLine,
} from "./brief-settlements-steps.ts"
import { changed } from "./change-steps.ts"
import {
  briefAt,
  earlierHeading,
  reviewedAsScheduled,
  reviewWindowHeading,
  sectionOf,
  correctionWindowHeading,
} from "./earlier-changes-steps.ts"
import {
  afterImplement,
  corrected,
  correctedFrom,
  editing,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"
import { launchedAt } from "./back-up-repository-fixtures.ts"
import {
  claudeAtMaxTurns,
  codexCrashed,
  keptPathOf,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** The review brief's request after a change's settlements. */
const request = "Check that this change fixes each finding above in this tree."

/** A review that stops with two findings, played by the scheduled client. */
const stoppedAsScheduled = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) => {
    const client = Option.map(
      scheduledReviewOf(foldSession(events).state),
      (choice) => choice.client,
    )
    return reviewed(
      harness,
      Option.contains(client, Clients.Claude)
        ? claudeAtMaxTurns(twoFindings)
        : codexCrashed(twoFindings),
    )
  })

const throughTheEarlierSection = (harness: Harness) =>
  Effect.gen(function* () {
    const first = yield* raised(harness)
    greeting(harness, "Hello, Ada.\n")
    yield* settledBy(harness, first, ["F1"])
    const line = settlementLine(first)
    yield* stoppedAsScheduled(harness)
    const window = sectionOf(
      yield* briefAt(harness, Roles.Reviewer, 1),
      reviewWindowHeading,
    )
    expect(window).toContain(line)
    expect(window).toContain(request)
    const stopped = yield* launchedAt(harness, Roles.Reviewer, 1)
    const kept = yield* keptPathOf(harness, stopped.opId)
    yield* correctedFrom(harness, kept, editing("Hello, Ada!\n", "Done."), {
      waive: true,
    })
    const correction = yield* briefAt(harness, Roles.Corrector, 0)
    expect(sectionOf(correction, earlierHeading)).toContain(line)
    expect(correction).not.toContain(request)
    yield* reviewedAsScheduled(harness)
    const next = yield* briefAt(harness, Roles.Reviewer, 2)
    const earlier = sectionOf(next, earlierHeading)
    expect(earlier).toContain(line)
    expect(earlier).toContain(request)
  })

const lapsedLeftOut = (harness: Harness) =>
  Effect.gen(function* () {
    const first = yield* raised(harness)
    greeting(harness, "Hello, Ada.\n")
    yield* settledBy(harness, first, ["F1"])
    const settling = yield* lastChangeOp(harness)
    greeting(harness, "Hello, world.\n")
    yield* changed(harness)
    yield* corrected(harness)
    const brief = yield* briefAt(harness, Roles.Corrector, 0)
    const window = sectionOf(brief, correctionWindowHeading)
    expect(window).toContain(settling)
    expect(brief).not.toContain(settlementLine(first))
  })

const overruledLeftOut = (harness: Harness) =>
  Effect.gen(function* () {
    const first = yield* raised(harness)
    greeting(harness, "Hello, Ada.\n")
    yield* settledBy(harness, first, ["F1"])
    const settling = yield* lastChangeOp(harness)
    yield* overrule(harness.context, {
      reviewOpId: Option.none(),
      findingId: "F1",
      note: "Out of scope.",
    })
    yield* reviewedAsScheduled(harness)
    const brief = yield* briefAt(harness, Roles.Reviewer, 1)
    expect(sectionOf(brief, reviewWindowHeading)).toContain(settling)
    expect(brief).not.toContain(settlementLine(first))
    expect(brief).not.toContain(request)
  })

/** How many findings the review that makes the brief too long raises. */
const manyCount = 300

/** A review raising `manyCount` findings, each on `greeting.txt`. */
const manyFindings = codexReview(
  "Many problems.\n\n```json\n" +
    JSON.stringify(
      Arr.makeBy(manyCount, (index) => ({
        id: `F${String(index + 1)}`,
        severity: "minor",
        file: "greeting.txt",
        summary: `Problem ${String(index + 1)} of the greeting.`,
      })),
    ) +
    "\n```\n",
)

const refusedTooLarge = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = (yield* reviewed(harness, manyFindings)).opId
    greeting(harness, "Hello, Ada.\n")
    const ids = Arr.makeBy(manyCount, (index) => `F${String(index + 1)}`)
    yield* settledBy(harness, first, ids, "e".repeat(500))
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const briefs = briefFilesOf(harness)
    const traced = harness.trace.length
    // The probes see the earlier launches' briefs, so they can see one.
    expect(briefs).not.toEqual([])
    expect(publishedPaths(harness.trace).some(isBrief)).toBe(true)
    const exit = yield* Effect.exit(reviewedAsScheduled(harness))
    expect(Exit.isFailure(exit)).toBe(true)
    const error = Option.getOrUndefined(Exit.findErrorOption(exit))
    expect(Schema.is(BriefTooLarge)(error)).toBe(true)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches.length).toBe(launches)
    expect(briefFilesOf(harness)).toEqual(briefs)
    expect(publishedPaths(harness.trace.slice(traced))).toEqual([])
  })

/** The brief files in the harness's state directory, sorted. */
const briefFilesOf = (harness: Harness): ReadonlyArray<string> =>
  Arr.sort(
    readdirSync(harness.context.settings.stateDir).filter(isBrief),
    Order.String,
  )

/** The suffix of a published brief (attempt-files.ts). */
const briefSuffix = ".brief.md"

/** Whether a file name or path is a brief's. */
const isBrief = (name: string): boolean => name.endsWith(briefSuffix)

/**
 * Every path published in `trace`, whatever the file: the refusal comes
 * before the step that publishes the brief (attempt-intent.ts), so a
 * brief published and then removed shows here too (review my9ekknj-kbdqgt
 * F3; dogfood-57 fact 3).
 */
const publishedPaths = (trace: Harness["trace"]): ReadonlyArray<string> =>
  trace.filter((entry) => entry.kind === "publish").flatMap(pathsOf)

/** The paths of one trace entry. */
const pathsOf = (entry: Harness["trace"][number]): ReadonlyArray<string> =>
  entry.items.map(String)

describe("settlements in the briefs, through the launches (fact 12)", () => {
  it.effect(
    "list a settlement in the window, then in the earlier section",
    () => withHarness({ repository: true }, throughTheEarlierSection),
    repositoryHarnessMillis,
  )
  it.effect(
    "leave out a lapsed settlement, its change still listed",
    () => withHarness({ repository: true }, lapsedLeftOut),
    repositoryHarnessMillis,
  )
  it.effect(
    "leave out a settlement whose finding was overruled",
    () => withHarness({ repository: true }, overruledLeftOut),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuse BriefTooLarge before anything is appended or launched",
    () => withHarness({ repository: true }, refusedTooLarge),
    repositoryHarnessMillis,
  )
})
