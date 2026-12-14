// `tl account [--session <id>] [--json]` through the CLI (dogfood-40b1
// rulings 1, 5 and 7; new behavior). By default it accounts for the open
// session, else the one closed last; `--session` names one; an unknown id
// is refused `SessionUnknown` and a log with no session
// `NoSessionToAccount`, each on stderr with exit 1 and stdout empty. A
// complete account prints in full and exits 0; an incomplete one prints in
// full and exits 3. A log whose later event does not decode fails with the
// log's own error and no rows, which no failed git read does. With no git
// HOME the account still prints, stopped at its first link as a failed
// read, and exits 3 (review mxml0ey0-tof2hb F3).
// Counterexamples: the first session chosen; a silent empty account; rows
// printed from a partial log; exit 0 on an incomplete account.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { rmSync } from "node:fs"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { retryRequested } from "../features/account-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { rawExec } from "../runtime/store-version-fixtures.ts"
import {
  type AccountState,
  accountCli,
  implementedEvents,
  logged,
  sessionEvents,
  sessionNamed,
  withAccountState,
} from "./account-cli-fixtures.ts"

/** The JSON a printout or a failure holds. */
const parsed = (text: string): unknown => JSON.parse(text)

const choosesSession = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, [
      ...sessionEvents(state, "one"),
      ...sessionEvents(state, "two"),
      ...sessionEvents(state, "three", true),
    ])
    const open = yield* accountCli(state, "--json")
    expect(open.status).toBe(0)
    expect(parsed(open.out)).toMatchObject({ sessionId: sessionNamed("three") })
    const named = yield* accountCli(state, "--session", "s-one", "--json")
    expect(parsed(named.out)).toMatchObject({ sessionId: sessionNamed("one") })
    const unknown = yield* accountCli(state, "--session", "s-four")
    expect(unknown).toMatchObject({ status: 1, out: "" })
    expect(parsed(unknown.err)).toMatchObject({ _tag: "SessionUnknown" })
  })

const choosesClosedLast = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, [
      ...sessionEvents(state, "one"),
      ...sessionEvents(state, "two"),
    ])
    const last = yield* accountCli(state, "--json")
    expect(parsed(last.out)).toMatchObject({ sessionId: sessionNamed("two") })
  })

const refusesNoSession = (state: AccountState) =>
  Effect.gen(function* () {
    const missing = yield* accountCli(state)
    expect(missing).toMatchObject({ status: 1, out: "" })
    expect(parsed(missing.err)).toMatchObject({ _tag: "NoSessionToAccount" })
    yield* logged(state, [retryRequested(1, state.open)])
    const none = yield* accountCli(state)
    expect(none).toMatchObject({ status: 1, out: "" })
    expect(parsed(none.err)).toMatchObject({ _tag: "NoSessionToAccount" })
  })

const exitsByCompleteness = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, implementedEvents(state))
    const complete = yield* accountCli(state)
    expect(complete).toMatchObject({ status: 0, err: "" })
    expect(complete.out).toContain("Self-check: passed")
    expect(complete.out).toContain("### `a.txt`")
    yield* logged(state, [retryRequested(1, state.open)], 6)
    const stopped = yield* accountCli(state)
    expect(stopped.status).toBe(incompleteAccountStatus)
    expect(stopped.out).toContain("unsupported: retry requested, at 7")
    expect(stopped.out).toContain("Self-check: not run")
    expect(stopped.out).toContain("### `a.txt`")
  })

const printsWithoutGitHome = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, implementedEvents(state))
    rmSync(`${state.stateDir}/git-home`, { recursive: true, force: true })
    const run = yield* accountCli(state)
    expect(run).toMatchObject({ status: incompleteAccountStatus, err: "" })
    expect(run.out).toContain("unsupported: git read failed, at 2: git's HOME")
    expect(run.out).toContain("- Self-check: not run")
  })

const failsOnCorruptLog = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, implementedEvents(state))
    yield* rawExec(
      `${state.stateDir}/log.sqlite`,
      "INSERT INTO events (position, body) VALUES (7, 'not an event')",
    )
    const failed = yield* accountCli(state)
    expect(failed).toMatchObject({ status: 1, out: "" })
    expect(parsed(failed.err)).toMatchObject({ _tag: "ProjectLogError" })
  })

describe("tl account through the CLI", () => {
  it.live(
    "chooses the open session, or the one named, and refuses an unknown one",
    () => withAccountState(choosesSession),
    endToEndMillis,
  )

  it.live(
    "chooses the session closed last when none is open",
    () => withAccountState(choosesClosedLast),
    endToEndMillis,
  )

  it.live(
    "refuses a state with no log, and a log with no session",
    () => withAccountState(refusesNoSession),
    endToEndMillis,
  )

  it.live(
    "prints a complete account and exits 0, an incomplete one and exits 3",
    () => withAccountState(exitsByCompleteness),
    endToEndMillis,
  )

  it.live(
    "prints an account without git's HOME as a failed read and exits 3",
    () => withAccountState(printsWithoutGitHome),
    endToEndMillis,
  )

  it.live(
    "fails with the log's own error and no rows on a corrupt event",
    () => withAccountState(failsOnCorruptLog),
    endToEndMillis,
  )
})
