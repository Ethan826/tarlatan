// Dogfood-45: a stopped editing handoff makes the attempt unusable for
// either client and either role. The fake clients use the normal Program
// entry points and the log and handoff are read back from storage.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Finished } from "../../src/domain/events.ts"
import { Success, Unclassified } from "../../src/domain/outcomes.ts"
import { correct } from "../../src/program/correct.ts"
import { review } from "../../src/program/review.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { withScratch } from "./codex-editing-fixtures.ts"
import {
  corrected,
  eventsWhere,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened, refusedFor } from "./session-steps.ts"
import { type Editor, editors } from "./test-brief-launch-pass-as-fixtures.ts"

const marker = "Work incomplete: proofs failed"

const stoppedScript = (editor: Editor) =>
  editor.name === Clients.Claude ? claudeReview(marker) : codexReview(marker)

const editingHarness = (editor: Editor, harness: Harness): Harness =>
  editor.name === Clients.Codex
    ? { ...harness, context: withScratch(harness) }
    : harness

const refuseLaterLaunches = (harness: Harness) =>
  Effect.gen(function* () {
    const before = harness.client.launches.length
    const findingsFile = `${harness.dir}/findings.md`
    writeFileSync(findingsFile, "# Findings\n\nNo findings.\n")
    yield* refusedFor(
      harness,
      review(harness.context, { waive: true, attest: true }),
      ["WrongState"],
    )
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: true, attest: true }),
      ["WrongState"],
    )
    expect(harness.client.launches).toHaveLength(before)
  })

const assertStopped = (harness: Harness, handoffPath: string) =>
  Effect.gen(function* () {
    const finished = yield* eventsWhere(harness, Schema.is(Finished))
    expect(Option.map(Arr.last(finished), (event) => event.outcome)).toEqual(
      Option.some(new Unclassified()),
    )
    expect(readFileSync(handoffPath, "utf8")).toBe(marker)
    yield* refuseLaterLaunches(harness)
  })

const stoppedImplement = (editor: Editor) => (plain: Harness) =>
  Effect.gen(function* () {
    const harness = editingHarness(editor, plain)
    yield* opened(harness)
    const result = yield* implemented(
      harness,
      stoppedScript(editor),
      editor.waive,
    )
    expect(result.outcome).toEqual(new Unclassified())
    yield* assertStopped(harness, result.handoffPath)
  })

const stoppedCorrect = (editor: Editor) => (plain: Harness) =>
  Effect.gen(function* () {
    const harness = editingHarness(editor, plain)
    yield* opened(harness)
    yield* implemented(harness, editor.implementer, editor.waive)
    yield* reviewed(harness)
    const result = yield* corrected(harness, stoppedScript(editor), {
      waive: editor.waive,
    })
    expect(result.outcome).toEqual(new Unclassified())
    yield* assertStopped(harness, result.handoffPath)
  })

const otherMarker = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const edit = yield* implemented(
      harness,
      claudeReview("Review incomplete: example"),
    )
    expect(edit.outcome).toEqual(new Success())
    const result = yield* reviewed(
      harness,
      codexReview(`${marker}\n\n\`\`\`json\n[]\n\`\`\``),
    )
    expect(result.outcome).toEqual(new Success())
  })

describe("a stopped editor (dogfood-45)", () => {
  for (const editor of editors) {
    it.effect(
      `${editor.name} implement records an unusable attempt and handoff`,
      () => withHarness(editor.options, stoppedImplement(editor)),
      repositoryHarnessMillis,
    )
    it.effect(
      `${editor.name} correct records an unusable attempt and handoff`,
      () => withHarness(editor.options, stoppedCorrect(editor)),
      repositoryHarnessMillis,
    )
  }

  it.effect(
    "the other role's marker does not stop an editor or reviewer",
    () => withHarness({ repository: true }, otherMarker),
    repositoryHarnessMillis,
  )
})
