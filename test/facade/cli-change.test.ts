// `tl change` through the CLI's `main` over the production composition
// (dogfood-22 owner rulings 10 and 11, task review F11, F12 and F18): a
// logged change prints exactly its `ChangeLogged`, whose `from` is the
// open ref's tree and whose `to` is the change ref's; a refused change
// exits 1 with stdout empty; and the change runs without the shared
// ledger, which it leaves byte for byte as it was, whether its directory
// cannot be opened or the ledger is stamped newer than this release reads.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { chmodSync, existsSync, rmSync, writeFileSync } from "node:fs"
import { knownLedgerVersion } from "../../src/domain/store-version.ts"
import { plantedCodexLogin } from "../program/codex-home-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { ledgerPath } from "../program/production-harness-ledger.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import { openedSession, succeeded } from "../program/production-harness-run.ts"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"
import {
  changeRef,
  changeRun,
  filesIn,
  loggedOf,
  openedSessionId,
  openRef,
  refTree,
} from "./change-facade-fixtures.ts"

/** A hand edit in the supervisor worktree: one new file. */
const handEdit = (layout: Layout) => {
  writeFileSync(`${layout.supervisor}/note.txt`, "By hand.\n")
}

/** Runs the change and checks its stdout against JSON written out here. */
const printsExactly = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* changeRun(layout, "Added a note by hand.")
    expect([run.status, run.err]).toEqual([0, []])
    const logged = yield* loggedOf(run.out)
    const sessionId = yield* openedSessionId(layout)
    const from = yield* refTree(layout, openRef(sessionId))
    const to = yield* refTree(layout, changeRef(sessionId, logged.opId))
    expect(from).not.toBe(to)
    const expected = {
      _tag: "ChangeLogged",
      opId: logged.opId,
      from,
      to,
      paths: [{ path: "note.txt", status: "Added" }],
    }
    expect(run.out.join("\n")).toBe(JSON.stringify(expected, null, 2))
  })

const changePrinted = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      handEdit(layout)
      yield* printsExactly(layout)
    }),
  )

const refusedExitsOne = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      const noSession = yield* changeRun(layout, "Nothing open.")
      expect([noSession.status, noSession.out]).toEqual([1, []])
      expect(noSession.err.join("\n")).toContain("CommandRefused")
      expect(noSession.err.join("\n")).toContain("WrongState")
      plantedCodexLogin(layout.state)
      yield* succeeded(layout, [
        "session",
        "open",
        "--tranche",
        "t-1",
        "--task",
        layout.taskFile,
      ])
      const unchanged = yield* changeRun(layout, "Nothing edited.")
      expect([unchanged.status, unchanged.out]).toEqual([1, []])
      expect(unchanged.err.join("\n")).toContain("NothingChanged")
    }),
  )

// F3 of review mxbvqw33-4dt0dy: with the state directory missing and its
// parent present, the change made it before git's HOME, as the ledgerless
// commands do, so it reaches the no-session refusal, not GitHomeRefused.
const refusedFromMissingState = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      rmSync(layout.state, { recursive: true, force: false })
      const run = yield* changeRun(layout, "Nothing open.")
      const err = run.err.join("\n")
      expect([run.status, run.out]).toEqual([1, []])
      expect(err).toContain("CommandRefused")
      expect(err).toContain("WrongState")
      expect(err).not.toContain("GitHomeRefused")
      expect(existsSync(layout.state)).toBe(true)
    }),
  )

const pastUnopenableLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      handEdit(layout)
      const before = filesIn(layout.ledgerDir)
      chmodSync(layout.ledgerDir, 0o000)
      const result = yield* Effect.ensuring(
        printsExactly(layout),
        Effect.sync(() => {
          chmodSync(layout.ledgerDir, 0o755)
        }),
      )
      expect(result).toBeUndefined()
      expect(filesIn(layout.ledgerDir)).toEqual(before)
    }),
  )

const pastNewerLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      handEdit(layout)
      yield* setVersion(ledgerPath(layout), knownLedgerVersion + 1)
      const before = filesIn(layout.ledgerDir)
      yield* printsExactly(layout)
      expect(filesIn(layout.ledgerDir)).toEqual(before)
      expect(yield* versionOf(ledgerPath(layout))).toBe(knownLedgerVersion + 1)
    }),
  )

describe("tl change through the CLI", () => {
  it.effect(
    "prints exactly the ChangeLogged, from the open tree to the change ref's",
    changePrinted,
    endToEndMillis,
  )
  it.effect(
    "exits 1 with stdout empty when the rules refuse the change",
    refusedExitsOne,
    endToEndMillis,
  )
  it.effect(
    "makes a missing state directory and refuses with no session open",
    refusedFromMissingState,
    endToEndMillis,
  )
  it.effect(
    "runs with the ledger's directory unopenable and leaves it untouched",
    pastUnopenableLedger,
    endToEndMillis,
  )
  it.effect(
    "runs with the ledger stamped newer and leaves it untouched",
    pastNewerLedger,
    endToEndMillis,
  )
})
