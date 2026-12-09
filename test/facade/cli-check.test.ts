// `tl check` and `tl check waive` through the CLI's `main` over the
// production composition (dogfood-26 rulings 3, 6 and 7), with the real
// holder under the Node on PATH: a check that ran prints exactly one JSON
// document and exits 0 even when it `Failed`; `--follow` shows the
// command's output on stderr and stdout still holds the one document; a
// refusal (a check again on the same tree, a waiver over it, no `checks`
// configured) exits 1 with stdout empty. And the gate (dogfood-27 ruling
// 10 inverted slice F's "no gate yet"): with `checks` configured and no
// check run, `review` exits 1 with `CheckRequired` and stdout empty; after
// a `Failed` check, which refuses nothing, review and `close --finished`
// run. Counterexample: a gate left unwired.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { dirname } from "node:path"
import { CheckResult } from "../../src/program/check-context.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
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

/** The `checks` block: one command that prints, then fails. */
const failingChecks = {
  commands: [
    {
      name: "fails",
      argv: ["sh", "-c", "echo checking; exit 1"],
      timeoutSeconds: 30,
    },
  ],
}

/** The run's environment: Node's directory first on PATH. */
const withNode = (layout: Layout) => ({
  env: { PATH: `${dirname(node.path)}:${layout.bin}:/usr/bin:/bin` },
})

/** The decoder of the printed result. */
const decodeResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.toCodecJson(CheckResult)),
)

/** Opens a session with `checks` configured and implements. */
const implementedWith = (layout: Layout, checks: unknown) =>
  Effect.gen(function* () {
    writeConfig(layout, configOf(layout, { checks }))
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
  })

const failedPrintsOneDocument = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedWith(layout, failingChecks)
      const run = yield* cli(layout, ["check", "--follow"], withNode(layout))
      expect(run.status).toBe(0)
      expect(run.out).toHaveLength(1)
      const result = yield* decodeResult(run.out.join("\n"))
      expect(result.outcome).toMatchObject({ _tag: "Failed" })
      expect(result.commands).toMatchObject([
        { name: "fails", ending: { _tag: "Exited", code: 1 } },
      ])
      expect(run.err).toContain("checking")
      const again = yield* cli(layout, ["check"], withNode(layout))
      expect([again.status, again.out]).toEqual([1, []])
      expect(again.err.join("\n")).toContain("AlreadyChecked")
      const waived = yield* cli(
        layout,
        ["check", "waive", "--note", "tools down"],
        withNode(layout),
      )
      expect([waived.status, waived.out]).toEqual([1, []])
      expect(waived.err.join("\n")).toContain("AlreadyChecked")
    }),
  )

const unconfiguredRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const run = yield* cli(layout, ["check"], withNode(layout))
      expect([run.status, run.out]).toEqual([1, []])
      expect(run.err.join("\n")).toContain("ChecksNotConfigured")
    }),
  )

const noGateYet = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedWith(layout, failingChecks)
      const refused = yield* cli(layout, ["review", "--waive", "--attest"])
      expect([refused.status, refused.out]).toEqual([1, []])
      expect(refused.err.join("\n")).toContain("CheckRequired")
      yield* succeeded(layout, ["check"], withNode(layout))
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      yield* succeeded(layout, [
        "session",
        "close",
        "--finished",
        "--attest",
        "--note",
        "done",
      ])
    }),
  )

// The check's holder runs on the real clock, so these are live.
describe("tl check through the CLI (dogfood-26)", () => {
  it.live(
    "prints one document and exits 0 for a Failed check, then refuses",
    failedPrintsOneDocument,
    endToEndMillis,
  )
  it.live(
    "refuses with no checks configured",
    unconfiguredRefused,
    endToEndMillis,
  )
  it.live(
    "gates review until a check, then review and close --finished run",
    noGateYet,
    endToEndMillis,
  )
})
