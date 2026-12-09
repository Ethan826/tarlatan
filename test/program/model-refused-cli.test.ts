// Dogfood-31 ruling 6, through the CLI's `main` without `--follow`: with
// `models.codex` `gpt-6-sol` (the pair accepted) and a fake Codex that
// prints Codex 0.174.0's captured refusal and exits 1, a session `review`
// and a `task review` each print their result on stdout as without
// detection (exactly what `await` prints for the op, which detects
// nothing, and the recorded outcome `Unclassified`), and then, on stderr,
// exactly one line naming the configured model and the fix, after the
// result. A clean run prints no such line. The default configuration's
// guards are in `model-refused-default-cli.test.ts`. Counterexamples: the
// line printed before stdout or twice; the line naming the profile's
// model; a changed stdout or outcome.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect, String as Str } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { main } from "../../src/facade/cli.ts"
import { modelRefusedLine } from "../../src/format/model-refused.ts"
import { offeredModel } from "./codex-model-harness.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"
import { refusingCodex } from "./model-refused-cli-fixtures.ts"
import { endToEndMillis, pins, script } from "./production-harness-clients.ts"
import { fixtureHome } from "./production-harness-home.ts"
import {
  type CliRun,
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"

/** The configuration with `gpt-6-sol` and the verified version accepted. */
const modelConfigured = (layout: Layout) =>
  writeConfig(
    layout,
    configOf(layout, {
      models: { [Clients.Codex]: offeredModel },
      acceptedPins: [
        {
          client: Clients.Codex,
          version: pins[Clients.Codex],
          note: "E1 and E2 passed on 0.170.0 with gpt-6-sol.",
          model: offeredModel,
        },
      ],
    }),
  )

/** A CLI run with stdout and stderr lines also kept in one order. */
interface OrderedRun extends CliRun {
  readonly order: ReadonlyArray<string>
}

/** A console method that does nothing. */
const ignored = () => undefined

/**
 * A console keeping stdout's lines in `out`, stderr's in `err`, and both,
 * each marked with its stream, in `order`.
 */
const orderedConsole = (
  out: Array<string>,
  err: Array<string>,
  order: Array<string>,
): Console.Console => ({
  assert: ignored,
  clear: ignored,
  count: ignored,
  countReset: ignored,
  debug: ignored,
  dir: ignored,
  dirxml: ignored,
  group: ignored,
  groupCollapsed: ignored,
  groupEnd: ignored,
  info: ignored,
  table: ignored,
  time: ignored,
  timeEnd: ignored,
  timeLog: ignored,
  trace: ignored,
  warn: ignored,
  log: (...args: ReadonlyArray<unknown>) => {
    const line = args.map(String).join(" ")
    out.push(line)
    order.push(`out ${line}`)
  },
  error: (...args: ReadonlyArray<unknown>) => {
    const line = args.map(String).join(" ")
    err.push(line)
    order.push(`err ${line}`)
  },
})

/** Runs `words` as `cli` does, keeping each line's stream in order. */
const orderedCli = (layout: Layout, words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const order: Array<string> = []
    const console = orderedConsole(out, err, order)
    const status = yield* Effect.provideService(
      main(["--config", layout.configPath, ...words], {
        PATH: `${layout.bin}:/usr/bin:/bin`,
        FAKE_RECORD: layout.record,
        HOME: fixtureHome(layout),
      }),
      Console.Console,
      console,
    )
    return { status, out, err, order } satisfies OrderedRun
  })

/**
 * Asserts the notice of a refused model: exactly one stderr line names
 * `gpt-6-sol`, it is the notice, and it comes last, after stdout's result.
 */
const noticedAfterResult = (run: OrderedRun) => {
  const notice = modelRefusedLine(offeredModel)
  expect(notice).toContain(offeredModel)
  expect(notice).toContain("models.codex")
  expect(notice).toContain("acceptedPins")
  expect(notice).not.toContain("\n")
  expect(Arr.filter(run.err, Str.includes(offeredModel))).toEqual([notice])
  expect(run.out.join("\n")).not.toContain(notice)
  expect(run.order.at(-1)).toBe(`err ${notice}`)
  const resultAt = run.order.findIndex((line) => line.startsWith("out "))
  expect(resultAt).toBeGreaterThanOrEqual(0)
  expect(resultAt).toBeLessThan(run.order.length - 1)
}

/** Asserts that `await <opId>` prints exactly the launch's stdout. */
const awaitPrintsSame = (layout: Layout, opId: string, run: CliRun) =>
  Effect.gen(function* () {
    const awaited = yield* cli(layout, ["await", opId])
    expect(awaited.status).toBe(0)
    expect(awaited.out.join("\n")).toBe(run.out.join("\n"))
    expect(awaited.err.join("\n")).not.toContain(offeredModel)
  })

const sessionReviewNoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      modelConfigured(layout)
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      script(`${layout.bin}/codex`, refusingCodex)
      const run = yield* orderedCli(layout, ["review", "--waive", "--attest"])
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      noticedAfterResult(run)
      yield* awaitPrintsSame(layout, recorded.opId, run)
    }),
  )

const taskReviewNoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      modelConfigured(layout)
      yield* openedSession(layout)
      script(`${layout.bin}/codex`, refusingCodex)
      const run = yield* orderedCli(layout, ["task", "review", layout.taskFile])
      const recorded = yield* printedTaskReview(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      noticedAfterResult(run)
      yield* awaitPrintsSame(layout, recorded.opId, run)
    }),
  )

const cleanRunUnnoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      modelConfigured(layout)
      yield* openedSession(layout)
      const run = yield* orderedCli(layout, ["task", "review", layout.taskFile])
      yield* printedTaskReview(run)
      expect(Arr.filter(run.err, Str.includes(offeredModel))).toEqual([])
    }),
  )

describe("a refused model's line on stderr (ruling 6)", () => {
  it.effect(
    "after a session review's result, once",
    sessionReviewNoticed,
    endToEndMillis,
  )
  it.effect(
    "after a task review's result, once",
    taskReviewNoticed,
    endToEndMillis,
  )
  it.effect("not after a clean run", cleanRunUnnoticed, endToEndMillis)
})
