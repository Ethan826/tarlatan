// The review a settlement lets run, through the CLI's `main` over the
// production composition (dogfood-56 ruling 1, facts 5 and 9; review
// my7pzfyl-g3mm42 F5), under the default policy, whose between client
// (Claude, since the last review) differs from its gate (Codex). After
// Codex's first review raised F1 and F2 on `greeting.txt`, a hand edit
// logged with `--settles <review>:F1`: `status` and `next --json` list F1
// as open with a settlement awaiting a review; `next` allows `review` and
// schedules it as Claude's between review on the changes since the last
// review, in its JSON and in its text; `review` launches Claude, not
// Codex, on that scope. Once that review has seen the tree, `status` and
// `next --json` list F1 as settled, with no awaiting settlement.
// Counterexamples: `next` or the launch choosing the gate's client or the
// whole tree; "settled" with no review; the settlement still awaiting
// after a usable review of the tree.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Predicate, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { FindingsRecorded, ReviewScoped } from "../../src/domain/events.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import {
  endToEndMillis,
  script,
} from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import { loggedEvents, recorded } from "../program/production-harness-ledger.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { claudeReviewing } from "../program/review-incomplete-cli-fixtures.ts"

/** The first reviewer's final message: F1 and F2, both on `greeting.txt`. */
const reviewMessage =
  "Two problems.\n\n```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "file": "greeting.txt:1", ' +
  '"summary": "The greeting lacks a stop."}]\n' +
  "```\n"

/** The between reviewer's final message: nothing found. */
const cleanMessage = "The change does what the task asks.\n\n```json\n[]\n```\n"

/** The review command every review here runs. */
const review = ["review", "--waive", "--attest"]

/** The review line's schedule, as `next --json` prints it. */
const ReviewLine = Schema.Struct({
  command: Schema.Struct({ _tag: Schema.Literal("Review") }),
  verdict: Schema.Unknown,
  scheduled: Schema.Struct({ client: Schema.String, scope: Schema.String }),
})

/** Any JSON. */
const Json = Schema.fromJsonString(Schema.Unknown)

/**
 * Every object inside `value`, at any depth, `value` itself included, in
 * document order.
 */
const objectsIn = (value: unknown): ReadonlyArray<object> =>
  Array.isArray(value)
    ? value.flatMap(objectsIn)
    : Predicate.isObject(value)
      ? [value, ...Object.values(value).flatMap(objectsIn)]
      : []

/** The ledger entry of `qualifiedId` in the printed JSON `text`. */
const entryIn = (text: string, qualifiedId: string) =>
  Effect.map(Schema.decodeUnknownEffect(Json)(text), (json) =>
    Option.getOrElse(
      Arr.findFirst(
        objectsIn(json),
        (each) =>
          "qualifiedId" in each &&
          each.qualifiedId === qualifiedId &&
          "disposition" in each,
      ),
      () => expect.unreachable(`no ledger entry ${qualifiedId}`),
    ),
  )

/** The disposition's tag of an entry, and whether a settlement awaits. */
const stateOf = (entry: object) => ({
  disposition:
    "disposition" in entry && Predicate.isObject(entry.disposition)
      ? Reflect.get(entry.disposition, "_tag")
      : undefined,
  awaiting: "awaitingSettlement" in entry,
})

/** F1's state in `status` and in `next --json`. */
const shownStates = (layout: Layout, qualifiedId: string) =>
  Effect.gen(function* () {
    const status = yield* succeeded(layout, ["status"])
    const next = yield* succeeded(layout, ["next", "--json"])
    return {
      status: stateOf(yield* entryIn(status.out.join("\n"), qualifiedId)),
      next: stateOf(yield* entryIn(next.out.join("\n"), qualifiedId)),
    }
  })

/** How many times the fake `client` was launched. */
const launchesOf = (layout: Layout, client: string) => {
  const lines = (recorded(layout, `${client}-launches`) ?? "").split("\n")
  return lines.filter((line) => line.length > 0).length
}

/** The review line of `next --json`. */
const reviewLineOf = (layout: Layout) =>
  Effect.gen(function* () {
    const next = yield* succeeded(layout, ["next", "--json"])
    const json = yield* Schema.decodeUnknownEffect(Json)(next.out.join("\n"))
    return Option.getOrElse(
      Arr.findFirst(objectsIn(json), Schema.is(ReviewLine)),
      () => expect.unreachable("next has a scheduled review line"),
    )
  })

/** A session whose first review raised F1 and F2; that review's op. */
const raised = (layout: Layout) =>
  Effect.gen(function* () {
    writeConfig(layout, configOf(layout))
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    yield* succeeded(
      layout,
      review,
      withHome(layout, { env: { FAKE_MESSAGE: reviewMessage } }),
    )
    const recordedFindings = Arr.findLast(
      yield* loggedEvents(layout),
      Schema.is(FindingsRecorded),
    )
    return yield* Effect.fromOption(
      Option.map(recordedFindings, (each) => each.reviewOpId),
    )
  })

/** The between review the default policy schedules. */
const between = {
  client: Clients.Claude,
  scope: ReviewScopes.SinceLast,
}

const reviewedAfterSettling = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const reviewOpId = yield* raised(layout)
      const f1 = `${reviewOpId}:F1`
      writeFileSync(`${layout.supervisor}/greeting.txt`, "Hello, Ada.\n")
      yield* succeeded(layout, [
        "change",
        "--by",
        "coordinator",
        "--note",
        "Named Ada.",
        "--settles",
        f1,
        "--evidence",
        "The greeting names Ada.",
      ])
      const awaiting = { disposition: "LedgerOpen", awaiting: true }
      expect(yield* shownStates(layout, f1)).toEqual({
        status: awaiting,
        next: awaiting,
      })
      const line = yield* reviewLineOf(layout)
      expect(line.verdict).toEqual({ _tag: "NextAllowed" })
      expect(line.scheduled).toEqual(between)
      const text = yield* cli(layout, ["next"])
      expect(text.out.join("\n")).toContain(
        `review (${between.client}, ${between.scope}): `,
      )
      script(`${layout.bin}/${Clients.Claude}`, claudeReviewing(cleanMessage))
      const claude = launchesOf(layout, Clients.Claude)
      const codex = launchesOf(layout, Clients.Codex)
      yield* succeeded(layout, review)
      expect(launchesOf(layout, Clients.Claude)).toBe(claude + 1)
      expect(launchesOf(layout, Clients.Codex)).toBe(codex)
      const scoped = Arr.findLast(
        yield* loggedEvents(layout),
        Schema.is(ReviewScoped),
      )
      expect(Option.map(scoped, (each) => each.scope)).toEqual(
        Option.some(ReviewScopes.SinceLast),
      )
      const settled = { disposition: "LedgerSettled", awaiting: false }
      expect(yield* shownStates(layout, f1)).toEqual({
        status: settled,
        next: settled,
      })
    }),
  )

describe("the review a settlement lets run, through the CLI", () => {
  it.effect(
    "is Claude's between review in next and at launch, then settles F1",
    reviewedAfterSettling,
    endToEndMillis,
  )
})
