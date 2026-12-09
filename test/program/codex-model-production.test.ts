// Dogfood-31 rulings 1, 2 and 4, through the production configuration: on
// a target already bound, with `pins.codex` 0.174.0 accepted by a
// version-only entry and the installed Codex printing 0.174.0, setting
// `models.codex` to `gpt-6-sol` makes `next`'s `review` line and `review
// --waive --attest` refuse `CodexPinUnverified`; adding the entry for the
// pair makes `next` allow the line and the review run, the fake Codex
// recording `-m gpt-6-sol`. Neither change touches the target binding's
// bytes, since `models` is not part of it. The `task review`, `implement`
// and `correct` lines are in `codex-model-production-lines.test.ts`.
// Counterexamples: acceptance by version alone; the configuration's
// `models` not wired into the settings; the binding holding the model.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Review } from "../../src/domain/session.ts"
import { bindingPath } from "../../src/program/target-binding.ts"
import { acceptedEntry } from "./accepted-pin-harness.ts"
import { offeredModel, pairEntry } from "./codex-model-harness.ts"
import {
  codexAt174,
  configured,
  lineOver,
  recordedArgv,
} from "./codex-model-production-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import { withHome } from "./production-harness-home.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"

/** `next`'s `review` line in production over `layout`, as compared. */
const reviewLineOver = (layout: Layout) => lineOver(layout, Schema.is(Review))

/** The binding's bytes. */
const bindingBytes = (layout: Layout) =>
  readFileSync(bindingPath(layout.state), "utf8")

const pairChangesVerdict = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, codexAt174)
      configured(layout, [acceptedEntry])
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const bound = bindingBytes(layout)
      expect(yield* reviewLineOver(layout)).toEqual(Option.some(["allowed"]))
      configured(layout, [acceptedEntry], offeredModel)
      expect(bindingBytes(layout)).toBe(bound)
      expect(yield* reviewLineOver(layout)).toEqual(
        Option.some(["CodexPinUnverified"]),
      )
      const refusedRun = yield* cli(layout, ["review", "--waive", "--attest"])
      expect([refusedRun.status, failureTag(refusedRun)]).toEqual([
        1,
        "CodexPinUnverified",
      ])
      configured(layout, [acceptedEntry, pairEntry], offeredModel)
      expect(yield* reviewLineOver(layout)).toEqual(Option.some(["allowed"]))
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      const argv = recordedArgv(layout)
      expect(argv[argv.indexOf("-m") + 1]).toBe(offeredModel)
      expect(argv).toContain('model_reasoning_effort="medium"')
      expect(bindingBytes(layout)).toBe(bound)
    }),
  )

describe("models.codex in the production configuration", () => {
  it.effect(
    "is judged with the version, reaches the argv, and leaves the binding",
    pairChangesVerdict,
    endToEndMillis,
  )
})
