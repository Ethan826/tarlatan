// `task review` through the CLI's `main` over the production composition
// with the fake clients (dogfood-17 correction 2). F2: a refusal that the
// configuration or the log alone decides, an unverified Codex pin or no
// recorded worktree on a fresh layout, is made before the production
// context is built, so no state directory, ledger directory, binding, git
// home or store is created; and a missing login on an initialized
// worktree is refused before the Codex home is prepared, so no
// `codex-home` is made. A review that built `production` first, or
// prepared the home before it checked the login, fails here. F3: a shared
// ledger that is not a database does not stop a task review, which reads
// no ledger; one that opened the ledger fails here with `LedgerError`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { plantedCodexLogin } from "../program/codex-home-fixtures.ts"
import {
  cli,
  failureTag,
  succeeded,
} from "../program/production-harness-run.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "../program/production-harness-layout.ts"
import { endToEndMillis, pins } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import { ledgerPath, recorded } from "../program/production-harness-ledger.ts"
import { filesOf } from "./state-snapshot.ts"

/** The exit status of a command that failed. */
const failedStatus = 1

/** `layout` with neither its state directory nor its ledger directory, as
 * before the first command. */
const fresh = (layout: Layout) => {
  rmSync(layout.state, { recursive: true, force: false })
  rmSync(layout.ledgerDir, { recursive: true, force: false })
  return layout
}

/** Asserts that `words` fail with `tag` on a fresh layout and leave its root as
 * it was, with no state or ledger directory. */
const refusedFresh = (
  layout: Layout,
  words: ReadonlyArray<string>,
  tag: string,
) =>
  Effect.gen(function* () {
    const before = filesOf(fresh(layout).root)
    const run = yield* cli(layout, words)
    expect([run.status, failureTag(run)]).toEqual([failedStatus, tag])
    expect(filesOf(layout.root)).toEqual(before)
    expect([existsSync(layout.state), existsSync(layout.ledgerDir)]).toEqual([
      false,
      false,
    ])
    expect(recorded(layout, "codex-launches")).toBeUndefined()
  })

const unverifiedPinFresh = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, {
          pins: { ...pins, [Clients.Codex]: "codex-cli 0.1.0" },
        }),
      )
      yield* refusedFresh(
        layout,
        ["task", "review", layout.taskFile],
        "CodexPinUnverified",
      )
    }),
  )

const noWorktreeFresh = () =>
  withLayout((layout) =>
    refusedFresh(layout, ["task", "review", layout.taskFile], "CommandRefused"),
  )

/** The names of the task review files in the layout's state directory. */
const taskReviewFiles = (layout: Layout) =>
  Arr.filter(readdirSync(layout.state), (name) =>
    name.startsWith("task-review."),
  )

const missingLoginMakesNoHome = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      const { root } = codexHomePaths(layout.state)
      expect(existsSync(root)).toBe(false)
      const run = yield* cli(layout, ["task", "review", layout.taskFile])
      expect([run.status, failureTag(run)]).toEqual([
        failedStatus,
        "CodexLoginMissing",
      ])
      expect(existsSync(root)).toBe(false)
      expect(taskReviewFiles(layout)).toEqual([])
      expect(recorded(layout, "codex-launches")).toBeUndefined()
    }),
  )

/** Text that is no SQLite database, long enough that SQLite reads its header
 * and refuses it. */
const notADatabase =
  "this is not a database, only text long enough to be read as one\n"

const runsDespiteLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      plantedCodexLogin(layout.state)
      writeFileSync(ledgerPath(layout), notADatabase)
      const run = yield* succeeded(
        layout,
        ["task", "review", layout.taskFile],
        withHome(layout),
      )
      expect(
        Arr.some(run.out, (line) =>
          line.includes('"_tag": "TaskReviewRecorded"'),
        ),
      ).toBe(true)
      expect(recorded(layout, "codex-launches")).toBe("ran\n")
      expect(readFileSync(ledgerPath(layout), "utf8")).toBe(notADatabase)
    }),
  )

/**
 * Correction 3, finding F3: with the ledger's directory removed after the
 * worktree was created, a task review refused for a missing login does
 * not make it again. A command that prepared the ledger's directory, as
 * every other launch does, fails here.
 */
const missingLoginLeavesLedgerDirectory = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      rmSync(layout.ledgerDir, { recursive: true, force: false })
      const run = yield* cli(layout, ["task", "review", layout.taskFile])
      expect([run.status, failureTag(run)]).toEqual([
        failedStatus,
        "CodexLoginMissing",
      ])
      expect(existsSync(layout.ledgerDir)).toBe(false)
    }),
  )

/**
 * Correction 3, finding F3: a ledger directory whose parent was removed
 * after the worktree was created does not stop a task review, which
 * neither judges nor makes that directory. A command that prepared it
 * fails here with `StoreDirectoryParentMissing`.
 */
const runsWithoutLedgerParent = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const parent = `${layout.root}/ledger-parent`
      const ledgerDir = `${parent}/ledger`
      mkdirSync(parent)
      mkdirSync(ledgerDir)
      writeConfig(layout, configOf(layout, { ledgerDir }))
      yield* succeeded(layout, ["worktree", "create"])
      plantedCodexLogin(layout.state)
      rmSync(parent, { recursive: true, force: false })
      const run = yield* succeeded(
        layout,
        ["task", "review", layout.taskFile],
        withHome(layout),
      )
      expect(
        Arr.some(run.out, (line) =>
          line.includes('"_tag": "TaskReviewRecorded"'),
        ),
      ).toBe(true)
      expect(existsSync(parent)).toBe(false)
    }),
  )

describe("task review through the CLI (dogfood-17 correction 2)", () => {
  it.effect(
    "refuses a missing login without making a removed ledger directory again",
    missingLoginLeavesLedgerDirectory,
    endToEndMillis,
  )
  it.effect(
    "runs when the ledger directory's parent is gone",
    runsWithoutLedgerParent,
    endToEndMillis,
  )
  it.effect(
    "refuses an unverified Codex pin on a fresh layout and creates nothing",
    unverifiedPinFresh,
    endToEndMillis,
  )
  it.effect(
    "refuses a fresh layout with no recorded worktree and creates nothing",
    noWorktreeFresh,
    endToEndMillis,
  )
  it.effect(
    "refuses a missing login on an initialized worktree and makes no Codex " +
      "home",
    missingLoginMakesNoHome,
    endToEndMillis,
  )
  it.effect(
    "runs when the shared ledger is not a database",
    runsDespiteLedger,
    endToEndMillis,
  )
})
