// Dogfood-51, test fact 3: the briefs now tell an editor not to write the
// marker only because it could not run a test, but the judging is unchanged.
// A handoff whose marker's only reason is that tests could not run is still
// an unusable attempt, for either client.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Finished } from "../../src/domain/events.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { withScratch } from "./codex-editing-fixtures.ts"
import { eventsWhere, implemented } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { type Editor, editors } from "./test-brief-launch-pass-as-fixtures.ts"

/** A handoff that finished every edit and could only not run the tests. */
const handoff = [
  "All three corrections are made; `bun run check` and `bun run docs` pass.",
  "",
  "Work incomplete: This session allowed only the check commands, so the " +
    "tests could not run.",
].join("\n")

const untestedScript = (editor: Editor) =>
  editor.name === Clients.Claude ? claudeReview(handoff) : codexReview(handoff)

const untestedImplement = (editor: Editor) => (plain: Harness) =>
  Effect.gen(function* () {
    const harness =
      editor.name === Clients.Codex
        ? { ...plain, context: withScratch(plain) }
        : plain
    yield* opened(harness)
    const result = yield* implemented(
      harness,
      untestedScript(editor),
      editor.waive,
    )
    expect(result.outcome).toEqual(new Unclassified())
    const finished = yield* eventsWhere(harness, Schema.is(Finished))
    expect(Option.map(Arr.last(finished), (event) => event.outcome)).toEqual(
      Option.some(new Unclassified()),
    )
    expect(readFileSync(result.handoffPath, "utf8")).toBe(handoff)
  })

describe("a marker whose only reason is unrun tests (dogfood-51)", () => {
  for (const editor of editors) {
    it.effect(
      `${editor.name} implement still records an unusable attempt`,
      () => withHarness(editor.options, untestedImplement(editor)),
      repositoryHarnessMillis,
    )
  }
})
