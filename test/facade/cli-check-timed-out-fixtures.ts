// Shared values of the dogfood-35 CLI tests: the `checks` blocks (one
// command that outlives its one-second limit, one that passes), the run's
// environment with Node first on PATH, `tl check` whose command times out
// with what it prints asserted, a refusal naming `CheckRequired` and the
// tree, and `next --json`'s verdict on a line, as the parity compares it.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Match, Option, Schema } from "effect"
import { dirname } from "node:path"
import {
  JudgedCommand,
  NextSummary,
  type NextVerdict,
} from "../../src/domain/next.ts"
import type { SessionCommand } from "../../src/domain/session.ts"
import { NextReportJson } from "../../src/format/next.ts"
import { CheckResult } from "../../src/program/check-context.ts"
import {
  configOf,
  type Layout,
  writeConfig,
} from "../program/production-harness-layout.ts"
import { cli } from "../program/production-harness-run.ts"
import { node } from "./tl-test-environment.ts"

/** The `checks` block: one command that outlives its one-second limit. */
export const slowChecks = {
  commands: [{ name: "slow", argv: ["sleep", "30"], timeoutSeconds: 1 }],
}

/** The `checks` block: one command that passes. */
export const passingChecks = {
  commands: [{ name: "fast", argv: ["true"], timeoutSeconds: 30 }],
}

/** The run's environment: Node's directory first on PATH. */
export const withNode = (layout: Layout) => ({
  env: { PATH: `${dirname(node.path)}:${layout.bin}:/usr/bin:/bin` },
})

/** The decoder of the printed result. */
export const decodeResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.toCodecJson(CheckResult)),
)

/** The close of a finished session, attested. */
export const closeWords = [
  "session",
  "close",
  "--finished",
  "--attest",
  "--note",
  "done",
]

/** Configures `checks` in `layout`'s configuration. */
export const configured = (layout: Layout, checks: object) =>
  Effect.sync(() => writeConfig(layout, configOf(layout, { checks })))

/**
 * `tl check` under the slow command: exit 0, one document with the read
 * outcome `NotRun(TimedOut)` and the entry's own `TimedOut`. Gives the
 * printed result.
 */
export const checkTimingOut = (layout: Layout) =>
  Effect.gen(function* () {
    yield* configured(layout, slowChecks)
    const run = yield* cli(layout, ["check"], withNode(layout))
    expect(run.status).toBe(0)
    expect(run.out).toHaveLength(1)
    const result = yield* decodeResult(run.out.join("\n"))
    expect(result.outcome).toMatchObject({ _tag: "NotRun", reason: "TimedOut" })
    expect(result.commands).toMatchObject([
      { name: "slow", ending: { _tag: "TimedOut" } },
    ])
    return result
  })

/**
 * `tl check` under the passing command: exit 0, one document with
 * `Passed`. Gives the printed result.
 */
export const checkPassing = (layout: Layout) =>
  Effect.gen(function* () {
    yield* configured(layout, passingChecks)
    const run = yield* cli(layout, ["check"], withNode(layout))
    expect(run.status).toBe(0)
    const result = yield* decodeResult(run.out.join("\n"))
    expect(result.outcome).toMatchObject({ _tag: "Passed" })
    return result
  })

/**
 * Asserts that `words` exit 1 with stdout empty and `CheckRequired`
 * naming `tree` on stderr. Gives stderr's text.
 */
export const requiredBy = (
  layout: Layout,
  words: ReadonlyArray<string>,
  tree: string,
) =>
  Effect.gen(function* () {
    const refused = yield* cli(layout, words)
    expect([refused.status, refused.out]).toEqual([1, []])
    const text = refused.err.join("\n")
    expect(text).toContain("CheckRequired")
    expect(text).toContain(tree)
    return text
  })

/** A verdict as compared: allowed, or refused by name. */
const judgedOf = (verdict: NextVerdict) =>
  Match.valueTags(verdict, {
    NextAllowed: () => ({ allowed: true }),
    NextAllowedWithWaive: () => ({ allowed: true }),
    NextRefused: (refused) => ({ refused: refused.refusals }),
  })

/** The decoder of `next --json`'s document. */
const decodeNext = Schema.decodeUnknownEffect(
  Schema.fromJsonString(NextReportJson),
)

/**
 * `next --json` through the CLI: exit 0, and the verdict of its first line
 * whose command `guard` takes, as compared.
 */
export const nextVerdict = (
  layout: Layout,
  guard: (command: SessionCommand) => boolean,
) =>
  Effect.gen(function* () {
    const run = yield* cli(layout, ["next", "--json"])
    expect([run.status, run.err]).toEqual([0, []])
    const report = yield* decodeNext(run.out.join("\n"))
    const summary = yield* Effect.fromOption(
      Option.liftPredicate(Schema.is(NextSummary))(report),
    )
    const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
    const line = yield* Effect.fromOption(
      Arr.findFirst(judged, (each) => guard(each.command)),
    )
    return judgedOf(line.verdict)
  })
