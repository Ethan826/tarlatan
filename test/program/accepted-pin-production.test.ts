// Dogfood-29 rulings 1 and 4, through the production configuration: on a
// target already bound, with `pins.codex` 0.174.0 and the installed Codex
// printing 0.174.0, `next`'s `review` line and `review --waive --attest`
// are refused with `CodexPinUnverified`; once the owner adds an
// `acceptedPins` entry for 0.174.0 to the configuration file, `next`
// allows the line and the review runs, and the target binding's bytes are
// unchanged, since `acceptedPins` is not part of it. Counterexamples: the
// configuration's `acceptedPins` not wired into the settings; adding the
// entry changing the binding.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Match, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { NextSummary, type NextVerdict } from "../../src/domain/next.ts"
import { Review } from "../../src/domain/session.ts"
import { productionNextWith } from "../../src/program/production-status.ts"
import { bindingPath } from "../../src/program/target-binding.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { acceptedEntry, acceptedVersion } from "./accepted-pin-harness.ts"
import { lineOf } from "./next-order-fixtures.ts"
import {
  endToEndMillis,
  fakeCodex,
  pins,
  script,
} from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { withHome } from "./production-harness-home.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"

/** The fake `codex`, printing 0.174.0 for `--version`. */
const codexAt174 = fakeCodex.replace(
  `echo '${pins[Clients.Codex]}'`,
  `echo '${acceptedVersion}'`,
)

/**
 * The layout's configuration with Codex pinned to 0.174.0 and, when given,
 * `acceptedPins` holding `entries`. Without entries the key is absent, so
 * the base decoder (761b8ba) reads the file, the session opens and the
 * test reaches the refused review (ruling 9).
 */
const configured = (layout: Layout, entries?: ReadonlyArray<unknown>) =>
  writeConfig(
    layout,
    configOf(layout, {
      pins: { ...pins, [Clients.Codex]: acceptedVersion },
      ...(entries === undefined ? {} : { acceptedPins: entries }),
    }),
  )

/** A verdict as compared: allowed, or refused by name. */
const judged = (verdict: NextVerdict): ReadonlyArray<string> =>
  Match.valueTags(verdict, {
    NextAllowed: () => ["allowed"],
    NextAllowedWithWaive: () => ["allowed"],
    NextRefused: (refused) => refused.refusals,
  })

/** `next`'s `review` line in production over `layout`, as compared. */
const reviewLineOver = (layout: Layout) =>
  Effect.gen(function* () {
    const report = yield* Effect.scoped(
      productionNextWith(readProcesses)(layout.configPath, {
        PATH: `${layout.bin}:/usr/bin:/bin`,
      }),
    )
    const summary = yield* Effect.fromOption(
      Option.liftPredicate(report, Schema.is(NextSummary)),
    )
    return Option.map(lineOf(summary, Schema.is(Review)), (line) =>
      judged(line.verdict),
    )
  })

/** The binding's bytes. */
const bindingBytes = (layout: Layout) =>
  readFileSync(bindingPath(layout.state), "utf8")

const entryChangesVerdict = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, codexAt174)
      configured(layout)
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const bound = bindingBytes(layout)
      expect(yield* reviewLineOver(layout)).toEqual(
        Option.some(["CodexPinUnverified"]),
      )
      const refusedRun = yield* cli(layout, ["review", "--waive", "--attest"])
      expect([refusedRun.status, failureTag(refusedRun)]).toEqual([
        1,
        "CodexPinUnverified",
      ])
      configured(layout, [acceptedEntry])
      expect(yield* reviewLineOver(layout)).toEqual(Option.some(["allowed"]))
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      expect(bindingBytes(layout)).toBe(bound)
    }),
  )

describe("an acceptedPins entry in the production configuration", () => {
  it.effect(
    "changes next's verdict and the command's, and leaves the binding",
    entryChangesVerdict,
    endToEndMillis,
  )
})
