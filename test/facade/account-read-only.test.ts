// `tl account` is read-only (dogfood-40b1 ruling 5; new behavior): run
// through the CLI on an open session's log and repository while another
// process holds the project lock, it answers at once, and afterwards the
// state directory (the log and its `-wal` among it; SQLite's `-shm` is
// excepted, as for `status`, B11) and the whole git directory (refs,
// objects and packs) are byte for byte as they were. With no lock file
// there, it makes none. Program's account calls only the log's read and
// git: a lock, a ledger, a client home or a worktree read put in its
// context is never called; production-account-reads.test.ts spies on the
// production entry point's own. Counterexamples: any write, a new object, a
// lock taken or waited for, a forbidden read.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { existsSync } from "node:fs"
import { account } from "../../src/program/account.ts"
import { logOf } from "../features/account-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { fakeGit } from "../program/account-fake-git.ts"
import { constructedFiles } from "../program/account-copy-fixtures.ts"
import { fakeStateFiles, stateDir } from "../program/account-state-files.ts"
import { constructed, repository } from "../program/account-trees.ts"
import { startChild } from "../runtime/child-process.ts"
import {
  type AccountState,
  accountCli,
  implementedEvents,
  logged,
  withAccountState,
} from "./account-cli-fixtures.ts"
import { treeListing } from "./account-listing.ts"

/** What the account must leave as it was. */
const snapshotOf = (state: AccountState) => [
  treeListing(state.stateDir),
  treeListing(`${state.repo}/.git`),
]

const unchangedUnderLock = (state: AccountState) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* logged(state, implementedEvents(state))
      yield* startChild(
        "hold-lock.ts",
        `${state.stateDir}/lock.sqlite`,
        `${state.dir}/ready`,
      )
      const before = snapshotOf(state)
      const run = yield* accountCli(state)
      expect(run).toMatchObject({ status: 0, err: "" })
      expect(run.out).toContain("open; the worktree was not compared")
      expect(snapshotOf(state)).toEqual(before)
    }),
  )

const makesNoLock = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, implementedEvents(state))
    const before = snapshotOf(state)
    expect((yield* accountCli(state)).status).toBe(0)
    expect(existsSync(`${state.stateDir}/lock.sqlite`)).toBe(false)
    expect(snapshotOf(state)).toEqual(before)
  })

describe("tl account reads only", () => {
  it.live(
    "answers while another process holds the lock, and writes nothing",
    () => withAccountState(unchangedUnderLock),
    endToEndMillis,
  )

  it.live(
    "makes no lock file",
    () => withAccountState(makesNoLock),
    endToEndMillis,
  )

  it.effect("calls no lock, ledger, client home or worktree read", () =>
    Effect.gen(function* () {
      const called: Array<string> = []
      const forbidden = (name: string) => () => {
        called.push(name)
        return Effect.die(`${name} called`)
      }
      const prepareGit = () => fakeGit(repository).git
      const capabilities = {
        lock: forbidden("lock"),
        ledger: forbidden("ledger"),
        readCodexHome: forbidden("readCodexHome"),
        checkWorktree: forbidden("checkWorktree"),
        log: { readFrom: () => Effect.succeed(logOf(constructed)) },
        prepareGit: Effect.succeed(prepareGit),
        stateFiles: fakeStateFiles(constructedFiles).files,
      }
      const built = yield* account(
        { capabilities, settings: { logPath: "/state/log.sqlite", stateDir } },
        Option.none(),
      )
      expect(called).toEqual([])
      expect(built.complete).toBe(true)
    }),
  )
})
