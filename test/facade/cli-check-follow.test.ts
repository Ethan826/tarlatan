// C5 of dogfood-27 (third gate F4 and review 7's R9), through the
// production entry points with the real holder under the Node on PATH:
// `--follow` reaches `followerOf` as given, true and false: through
// `checkOverBuilt` over the production builder, the follower reads the
// entry's output only for `--follow` (reads counted), and through the CLI
// a plain `tl check` shows nothing of the output on stderr, as `--follow`
// does (cli-check.test.ts). A successful `tl check waive` prints exactly
// its one document. Counterexamples: `follow` hard-coded or dropped; a test
// of the callee alone.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { dirname } from "node:path"
import { CheckWaived } from "../../src/domain/check-events.ts"
import { checkOverBuilt } from "../../src/program/production-check.ts"
import { productionWithoutLedger } from "../../src/program/production.ts"
import { type CheckFiles, checkFiles } from "../../src/runtime/check-files.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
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
import { node } from "./tl-test-environment.ts"

/** The `checks` block: one command that prints. */
const printingChecks = {
  commands: [
    { name: "prints", argv: ["sh", "-c", "echo checking"], timeoutSeconds: 30 },
  ],
}

/** The run's environment: Node's directory first on PATH. */
const environmentOf = (layout: Layout) => ({
  PATH: `${dirname(node.path)}:${layout.bin}:/usr/bin:/bin`,
  FAKE_RECORD: layout.record,
})

/** Opens a session with `checks` configured and implements. */
const implementedWith = (layout: Layout) =>
  Effect.gen(function* () {
    writeConfig(layout, configOf(layout, { checks: printingChecks }))
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
  })

/** The real check files, their output reads counted in `reads`. */
const countedFiles = (reads: { count: number }): CheckFiles => ({
  ...checkFiles,
  readFrom: (descriptor, position) =>
    Effect.andThen(
      Effect.sync(() => {
        reads.count += 1
      }),
      checkFiles.readFrom(descriptor, position),
    ),
})

/** `tl check` through the production builder, `--follow` as `follow`. */
const checkedOver = (layout: Layout, follow: boolean, again: boolean) =>
  Effect.gen(function* () {
    const reads = { count: 0 }
    const environment = environmentOf(layout)
    const path = layout.configPath
    const built = productionWithoutLedger(path, environment, follow)
    yield* Effect.scoped(
      checkOverBuilt(built, countedFiles(reads), { again, follow }),
    )
    return reads.count
  })

const followReachesFollower = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedWith(layout)
      expect(yield* checkedOver(layout, false, false)).toBe(0)
      expect(yield* checkedOver(layout, true, true)).toBeGreaterThan(0)
    }),
  )

const plainShowsNothing = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedWith(layout)
      const run = yield* cli(layout, ["check"], { env: environmentOf(layout) })
      expect([run.status, run.out.length]).toEqual([0, 1])
      expect(run.err.join("\n")).not.toContain("checking")
    }),
  )

const waivePrintsItsDocument = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedWith(layout)
      const run = yield* cli(layout, ["check", "waive", "--note", "down"], {
        env: environmentOf(layout),
      })
      const waivers = (yield* loggedEvents(layout)).filter(
        Schema.is(CheckWaived),
      )
      const waived = yield* Effect.fromOption(Arr.last(waivers))
      expect([run.status, run.err]).toEqual([0, []])
      expect(run.out).toEqual([
        "{\n" +
          `  "opId": "${waived.opId}",\n` +
          `  "tree": "${waived.tree}",\n` +
          '  "note": "down"\n' +
          "}",
      ])
    }),
  )

// The check's holder runs on the real clock, so these are live.
describe("--follow and waive through the production entry points (C5)", () => {
  it.live(
    "passes --follow to the follower, true and false",
    followReachesFollower,
    endToEndMillis,
  )
  it.live(
    "shows nothing of the output without --follow",
    plainShowsNothing,
    endToEndMillis,
  )
  it.live(
    "prints exactly one document for a waiver",
    waivePrintsItsDocument,
    endToEndMillis,
  )
})
