// The production `status` prints each attempt's cost and the session's
// Claude totals (dogfood-20 review 5 F1, carried to dogfood-21 as ruling
// 9): run through the CLI's `main` on a log with one costed Claude attempt,
// the printed `report.costs.attempts[0].cost` and `report.costs.totals
// .claude` equal JSON written out here from the recorded values, so a
// printed schema that drops or reshapes `costs` fails. PATH names no
// directory, so no client binary runs for the pin check.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect, Option, Schema } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ClaudeCost, StepCostRecorded } from "../../src/domain/step-cost.ts"
import { main } from "../../src/facade/cli.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import {
  finished,
  intended,
  opId,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { capturing } from "../program/production-harness-run.ts"

/** An environment in which no client binary can be found. */
const noClients = { PATH: "/nonexistent-tarlatan-path" }

/** How long the log here waits for a lock, in milliseconds. */
const busyMillis = 50

/** The one attempt's recorded cost: dollars 0.5, one model `claude-x`. */
const recordedCost = new ClaudeCost({
  results: 1,
  endedOnResult: true,
  dollars: Option.some(0.5),
  byModel: [
    {
      model: "claude-x",
      inputTokens: Option.some(10),
      cacheReadInputTokens: Option.none(),
      cacheCreationInputTokens: Option.none(),
      outputTokens: Option.some(20),
      thinkingTokens: Option.none(),
      costUSD: Option.some(0.5),
    },
  ],
})

/** The cost as `status` must print it, written out from the record. */
const printedCost = {
  _tag: "ClaudeCost",
  results: 1,
  endedOnResult: true,
  dollars: 0.5,
  byModel: [
    { model: "claude-x", inputTokens: 10, outputTokens: 20, costUSD: 0.5 },
  ],
}

/** The Claude totals as `status` must print them, written out. */
const printedClaudeTotals = {
  attempts: 1,
  reported: 1,
  withoutDollars: 0,
  unreported: 0,
  unrecorded: 0,
  dollars: { sum: 0.5, from: 1 },
  byModel: {
    "claude-x": {
      inputTokens: { sum: 10, from: 1 },
      outputTokens: { sum: 20, from: 1 },
      costUSD: { sum: 0.5, from: 1 },
    },
  },
}

/** The part of the printed report this test reads. */
const Shown = Schema.fromJsonString(
  Schema.Struct({
    report: Schema.Struct({
      costs: Schema.Struct({
        attempts: Schema.Array(Schema.Unknown),
        totals: Schema.Struct({ claude: Schema.Unknown }),
      }),
    }),
  }),
)

/** Writes a configuration whose state directory is `${dir}/state`. */
const configIn = (dir: string) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: {
      [Clients.Claude]: "2.1.328 (Claude Code)",
      [Clients.Codex]: "codex-cli 0.170.0",
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/** A log holding an open session and its one finished, costed attempt. */
const costedLog = (dir: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      yield* log.append(LogPosition.make(0), [
        opened(),
        intended(1),
        finished(1, new Success()),
        reported(1),
        new StepCostRecorded({
          opId: opId(1),
          client: Clients.Claude,
          reported: recordedCost,
        }),
      ])
    }),
  )

const costsPrinted = (dir: string) =>
  Effect.gen(function* () {
    yield* Effect.sync(() => {
      mkdirSync(`${dir}/state`)
    })
    yield* costedLog(dir)
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", configIn(dir), "status"], noClients),
      Console.Console,
      capturing(out, err),
    )
    expect([status, err]).toEqual([0, []])
    const shown = yield* Schema.decodeUnknownEffect(Shown)(Arr.join(out, "\n"))
    expect(shown.report.costs.attempts).toHaveLength(1)
    expect(shown.report.costs.attempts[0]).toEqual({
      opId: "op-1",
      role: Roles.Implementer,
      cost: printedCost,
    })
    expect(shown.report.costs.totals.claude).toStrictEqual(printedClaudeTotals)
  })

const withDirectory = <A, E, R>(use: (dir: string) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-status-costs-`)),
    ),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("tarlatan status prints the session's costs (ruling 9)", () => {
  it.live(
    "one costed Claude attempt's cost and the Claude totals, as recorded",
    () => withDirectory(costsPrinted),
    endToEndMillis,
  )
})
