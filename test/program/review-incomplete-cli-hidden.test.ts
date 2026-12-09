// F3 of review mxg5wfhv-semdxg, dogfood-32 ruling 4: a marker inside a
// fence or a quote is not the marker, so a review whose client ran
// cleanly and whose findings block decodes is recorded `Success` or
// `ChangesRequested` and prints no incomplete notice. The malformed-stream
// cases in review-incomplete-cli-unnoticed.test.ts cannot show this: the
// malformed stream alone suppresses the notice. Here the stream is clean
// and the block valid, so a notice that read a fenced or quoted line as
// the marker would print. Counterexample: the line from a quoted or
// fenced marker.
//
// Regression guards against the new code, no base stub: each passes at
// the base, which prints no notice at all.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  fencedMessage,
  findingMessage,
  implemented,
  longReason,
  orderedCli,
  quotedMessage,
  review,
  taskReviewed,
  unnoticed,
} from "./review-incomplete-cli-fixtures.ts"

/** The empty findings block the fenced and quoted messages end with. */
const emptyBlock = "```json\n[]\n```\n"

/** The findings block of `findingMessage`: one major finding. */
const findingBlock = findingMessage.slice(findingMessage.indexOf("```json"))

/** `message` with its empty block replaced by one finding. */
const withFinding = (text: string) => text.replace(emptyBlock, findingBlock)

/** The marker's own text, which each message holds hidden. */
const markerText = `Review incomplete: ${longReason}`

/** A clean Codex session review with `message`, and its run. */
const sessionReviewed = (layout: Layout, message: string) =>
  Effect.gen(function* () {
    yield* implemented(layout)
    const run = yield* orderedCli(layout, review, { FAKE_MESSAGE: message })
    return { run, recorded: yield* printedAttempt(run) }
  })

/** The outcomes a clean review with a decoding block ends. */
type Usable = typeof Success | typeof ChangesRequested

/** A clean session review with `message` ends `outcome`, with no notice. */
const sessionCase = (message: string, outcome: Usable) =>
  withLayout((layout) =>
    Effect.gen(function* () {
      expect(message).toContain(markerText)
      const { run, recorded } = yield* sessionReviewed(layout, message)
      expect(recorded.outcome).toBeInstanceOf(outcome)
      unnoticed(run)
    }),
  )

/** A clean task review with `message` ends `outcome`, with no notice. */
const taskCase = (message: string, outcome: Usable) =>
  withLayout((layout) =>
    Effect.gen(function* () {
      expect(message).toContain(markerText)
      const { run, recorded } = yield* taskReviewed(layout, message)
      expect(recorded.outcome).toBeInstanceOf(outcome)
      unnoticed(run)
    }),
  )

describe("no incomplete notice for a hidden marker in a clean review", () => {
  it.effect(
    "a fenced marker in a session review ending Success",
    () => sessionCase(fencedMessage, Success),
    endToEndMillis,
  )
  it.effect(
    "a fenced marker in a session review ending ChangesRequested",
    () => sessionCase(withFinding(fencedMessage), ChangesRequested),
    endToEndMillis,
  )
  it.effect(
    "a quoted marker in a session review ending ChangesRequested",
    () => sessionCase(withFinding(quotedMessage), ChangesRequested),
    endToEndMillis,
  )
  it.effect(
    "a quoted marker in a task review ending Success",
    () => taskCase(quotedMessage, Success),
    endToEndMillis,
  )
  it.effect(
    "a fenced marker in a task review ending ChangesRequested",
    () => taskCase(withFinding(fencedMessage), ChangesRequested),
    endToEndMillis,
  )
})
