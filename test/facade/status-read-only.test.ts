// `tarlatan status` creates nothing and writes nothing (review item B11;
// plan "Commands and their prerequisites": `status` never takes the
// lock and never writes). Run through the CLI's `main`, as the owner
// runs it: a missing state is reported as missing, with the reviewer's
// pin check, Codex home and login (dogfood-9), and no file appears;
// an existing state's files keep their bytes and times; and status
// answers at once while another process holds the ledger's write lock.
// PATH names no directory, so no client binary runs for the pin check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { existsSync, mkdirSync, readdirSync } from "node:fs"
import { main } from "../../src/facade/cli.ts"
import { PinUnverified, PinVerified } from "../../src/domain/profiles.ts"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import {
  codexHomePaths,
  codexLoginCommand,
} from "../../src/program/codex-home.ts"
import { productionStatus } from "../../src/program/production-status.ts"
import {
  CodexHomeUsable,
  CodexLoginPresent,
  StateMissing,
  StatusWithoutLog,
} from "../../src/program/production-status-report.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { plantedCodexLogin } from "../program/codex-home-fixtures.ts"
import { expectedLoginLine } from "../program/codex-home-fixtures.ts"
import { filesOf } from "./state-snapshot.ts"
import {
  noClients,
  verifiedCodex,
  configIn,
  existingState,
  withDirectory,
} from "./status-read-only-fixtures.ts"

/** A Codex pin other than the verified one. */
const unverifiedCodex = "codex-cli 0.171.0"

const missingStateCreatesNothing = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    mkdirSync(stateDir)
    const config = configIn(dir, stateDir)
    const before = filesOf(dir)
    expect(yield* main(["--config", config, "status"], noClients)).toBe(0)
    const paths = codexHomePaths(stateDir)
    const outcome = yield* Effect.scoped(productionStatus(config, noClients))
    expect(outcome).toBeInstanceOf(StateMissing)
    expect(typeof outcome.tarlatan.identity).toBe("string")
    expect(outcome).toEqual(
      new StatusWithoutLog({
        stateDir,
        logPath: `${stateDir}/log.sqlite`,
        findings: [],
        reviewProfile: {
          configured: verifiedCodex,
          model: "gpt-6.2-sol",
          verified: verifiedCodex,
          verifiedModel: "gpt-6.2-sol",
          matches: true,
          trust: new PinVerified(),
        },
        codexHome: new CodexHomeRefused({
          path: paths.root,
          reasons: [
            "codex-home is missing",
            "home/ is missing",
            "codex/ is missing",
          ],
        }),
        codexLogin: new CodexLoginMissing({
          path: paths.login,
          command: codexLoginCommand(paths),
        }),
        tarlatan: outcome.tarlatan,
      }),
    )
    expect(outcome).toMatchObject({
      codexLogin: {
        command: expectedLoginLine(paths),
      },
    })
    expect(readdirSync(stateDir)).toEqual([])
    expect(filesOf(dir)).toEqual(before)
  })

const missingStateShowsReviewer = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    mkdirSync(stateDir)
    const paths = plantedCodexLogin(stateDir)
    const config = configIn(dir, stateDir, unverifiedCodex)
    const before = filesOf(dir)
    const outcome = yield* Effect.scoped(productionStatus(config, noClients))
    expect(outcome).toMatchObject({
      _tag: "StateMissing",
      reviewProfile: {
        configured: unverifiedCodex,
        verified: verifiedCodex,
        matches: false,
        trust: new PinUnverified(),
      },
    })
    expect(
      Schema.is(StateMissing)(outcome) && [
        outcome.codexHome,
        outcome.codexLogin,
      ],
    ).toEqual([
      new CodexHomeUsable({ path: paths.root }),
      new CodexLoginPresent({ path: paths.login }),
    ])
    expect(existsSync(`${stateDir}/log.sqlite`)).toBe(false)
    expect(filesOf(dir)).toEqual(before)
  })

const existingStateUnchanged = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    yield* existingState(dir)
    const config = configIn(dir, stateDir)
    const before = [filesOf(stateDir), filesOf(`${dir}/ledger`)]
    expect(yield* main(["--config", config, "status"], noClients)).toBe(0)
    expect([filesOf(stateDir), filesOf(`${dir}/ledger`)]).toEqual(before)
  })

describe("tarlatan status", () => {
  it.live(
    "creates no file for a missing state",
    () => withDirectory(missingStateCreatesNothing),
    endToEndMillis,
  )

  it.live(
    "shows the pin mismatch, the Codex home and the login for a missing " +
      "state, and creates nothing",
    () => withDirectory(missingStateShowsReviewer),
    endToEndMillis,
  )

  it.live(
    "leaves an existing state's files as they were",
    () => withDirectory(existingStateUnchanged),
    endToEndMillis,
  )
})
