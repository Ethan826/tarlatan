// `tl check`'s and `tl check waive`'s refusals through Program (dogfood-26
// rulings 3, 5 and 7), each leaving the log as it was: no session open or
// no usable attempt (`WrongState`), no `checks` configured, an unlogged
// edit (`Drift`), a check of the session still running by its launcher
// (`CheckStillRunning`), a process listing that cannot be read with a
// check unended (`ProcessListingUnreadable`), and for a waiver a completed
// check or an earlier waiver on the tree (an invalid note is the parser's
// usage error, cli-check-arguments.test.ts). A successful check leaves the
// session line and the ledger as they were.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { ProcessReadFailed } from "../../src/domain/process.ts"
import { CheckIntended } from "../../src/domain/check-events.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { readLog } from "../../src/program/command-start.ts"
import { checkIntended } from "../domain/check-fixtures.ts"
import { launcherOf, listingOf, row } from "./await-fixtures.ts"
import {
  checkContextOf,
  checked,
  exitsOne,
  oneCommand,
  waived,
} from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** Checks configured: one command. */
const configured = Option.some(oneCommand())

/** `effect`'s refusal, with the log unchanged by it. */
const refusedLogUnchanged = <A, E>(
  harness: Harness,
  effect: Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const failure = yield* Effect.flip(effect)
    expect(yield* eventsOf(harness)).toEqual(before)
    return failure
  })

const wrongState = (harness: Harness) =>
  Effect.gen(function* () {
    const context = checkContextOf(harness, configured)
    const none = yield* refusedLogUnchanged(harness, checked(context))
    expect(none).toMatchObject({ reasons: [{ _tag: "WrongState" }] })
    yield* opened(harness)
    const noAttempt = yield* refusedLogUnchanged(harness, checked(context))
    expect(noAttempt).toMatchObject({ reasons: [{ _tag: "WrongState" }] })
    const waiver = yield* refusedLogUnchanged(harness, waived(context))
    expect(waiver).toMatchObject({ reasons: [{ _tag: "WrongState" }] })
  })

const notConfiguredAndDrift = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const unconfigured = checkContextOf(harness, Option.none())
    const none = yield* refusedLogUnchanged(harness, checked(unconfigured))
    expect(none).toMatchObject({ reasons: [{ _tag: "ChecksNotConfigured" }] })
    const unwaived = yield* refusedLogUnchanged(harness, waived(unconfigured))
    expect(unwaived).toMatchObject({
      reasons: [{ _tag: "ChecksNotConfigured" }],
    })
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "Edited.\n")
    const context = checkContextOf(harness, configured)
    const drift = yield* refusedLogUnchanged(harness, checked(context))
    expect(drift).toMatchObject({ reasons: [{ _tag: "Drift" }] })
    const driftWaived = yield* refusedLogUnchanged(harness, waived(context))
    expect(driftWaived).toMatchObject({ reasons: [{ _tag: "Drift" }] })
  })

/** A UTC listing that shows the harness's launcher alive. */
const launcherListed = () => Effect.succeed(listingOf(row(4242)))

const stillRunning = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const { log } = harness.context.capabilities
    const read = yield* readLog(log)
    const open = yield* Effect.fromOption(
      openSessionOf(foldSession(read.events).state),
    )
    const live = new CheckIntended({
      sessionId: open.opened.sessionId,
      opId: checkIntended.opId,
      tree: checkIntended.tree,
      setup: Option.none(),
      commands: oneCommand().commands,
      again: false,
    })
    yield* log.append(read.position, [live, launcherOf(live.opId)])
    const context = checkContextOf(harness, configured, {
      readProcesses: launcherListed,
    })
    const running = yield* refusedLogUnchanged(harness, checked(context, true))
    expect(running).toMatchObject({
      reasons: [{ _tag: "CheckStillRunning", opId: checkIntended.opId }],
    })
    const waiver = yield* refusedLogUnchanged(harness, waived(context))
    expect(waiver).toMatchObject({ reasons: [{ _tag: "CheckStillRunning" }] })
    const blind = checkContextOf(harness, configured, {
      readProcesses: () => Effect.fail(new ProcessReadFailed({ reason: "x" })),
    })
    const unread = yield* refusedLogUnchanged(harness, checked(blind))
    expect(unread).toMatchObject({
      reasons: [{ _tag: "ProcessListingUnreadable", reason: "x" }],
    })
  })

const waiverRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = checkContextOf(harness, configured, { runEntry: exitsOne })
    yield* waived(context)
    const twice = yield* refusedLogUnchanged(harness, waived(context))
    expect(twice).toMatchObject({ reasons: [{ _tag: "AlreadyWaived" }] })
    yield* checked(context)
    const overCheck = yield* refusedLogUnchanged(harness, waived(context))
    expect(overCheck).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked" }, { _tag: "AlreadyWaived" }],
    })
  })

const lineAndLedgerKept = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const { ledger } = harness.context.capabilities
    const before = foldSession(yield* eventsOf(harness)).state
    const rows = yield* ledger.transact((tx) => tx.read)
    yield* checked(checkContextOf(harness, configured))
    expect(foldSession(yield* eventsOf(harness)).state).toEqual(before)
    expect(yield* ledger.transact((tx) => tx.read)).toEqual(rows)
  })

/** A test over a real repository. */
const inRepository = (
  name: string,
  steps: (harness: Harness) => Effect.Effect<void, unknown>,
) => {
  it.effect(
    name,
    () => withHarness({ repository: true }, steps),
    repositoryHarnessMillis,
  )
}

describe("tl check's refusals (dogfood-26 rulings 3, 5 and 7)", () => {
  inRepository("refuses with no session or no usable attempt", wrongState)
  inRepository("refuses with no checks and over drift", notConfiguredAndDrift)
  inRepository("refuses while a check runs or ps fails", stillRunning)
  inRepository("refuses a second waiver or one over a check", waiverRefusals)
  inRepository("leaves the session line and the ledger", lineAndLedgerKept)
})
