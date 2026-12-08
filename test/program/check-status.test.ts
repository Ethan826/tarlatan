// Status's checks (dogfood-26 ruling 8) as literal JSON of the encoded
// `report.state.session.checks`, through Program over a real repository:
// none before a check; in progress, naming the holder and the entry, while
// the holder's group is listed; after a `Passed`, that check as latest and
// satisfying; after a `NotRun` that follows it, the `NotRun` as latest and
// the `Passed` still satisfying; nothing after a logged change moves the
// tree; and both again after a back-up restores the checked tree.
// Counterexample: the latest check of any tree.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import {
  CheckCommandStarted,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { SessionChecks } from "../../src/domain/check-status.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { CheckExportFailed } from "../../src/program/check-context.ts"
import { readLog } from "../../src/program/command-start.ts"
import { statusObserved } from "../../src/program/status.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import {
  launcherOf,
  listingOf,
  startSeconds,
  startText,
} from "./await-fixtures.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { checkContextOf, checked, oneCommand } from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Checks configured: one command, `true`. */
const configured = Option.some(oneCommand())

/** The encoder of the checks as `status` prints them. */
const encodeChecks = Schema.encodeUnknownResult(
  Schema.toCodecJson(SessionChecks),
)

/** Status over `harness` with its listing `listing`. */
const statusWith = (harness: Harness, listing: string): StatusContext => ({
  ...harness.status,
  capabilities: {
    ...harness.status.capabilities,
    readProcesses: () => Effect.succeed(listing),
  },
})

/** The open session's checks `status` shows, encoded. */
const shownChecks = (status: StatusContext) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(status)
    const session = yield* Effect.fromOption(
      openSessionOf(observed.report.state),
    )
    const checks = yield* Effect.fromOption(
      Option.fromNullishOr(session.checks),
    )
    return yield* Effect.fromResult(encodeChecks(checks))
  })

/** A passed check of `tree` as status shows it. */
const passedShown = (opId: string, tree: string) => ({
  _tag: "ShownCheck",
  opId,
  tree,
  outcome: { _tag: "Passed" },
  entries: [
    {
      name: "test",
      argv: ["true"],
      ending: { _tag: "Exited", code: 0 },
      durationMs: 5,
    },
  ],
})

/** A check whose export failed, as status shows it. */
const notRunShown = (opId: string, tree: string) => ({
  _tag: "ShownCheck",
  opId,
  tree,
  outcome: { _tag: "NotRun", reason: "ExportFailed" },
  entries: [],
})

/** The listing with group 700's member alive, started with its holder. */
const groupAlive = listingOf(`  701   700 S    ${startText}     sleep\n`)

/** The listing with nothing of any check. */
const nothing = listingOf()

const throughALife = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const quiet = statusWith(harness, nothing)
    expect(yield* shownChecks(quiet)).toEqual({})
    const passed = yield* checked(checkContextOf(harness, configured))
    expect(yield* shownChecks(quiet)).toEqual({
      latest: passedShown(passed.opId, passed.tree),
      satisfied: passedShown(passed.opId, passed.tree),
    })
    const broken = checkContextOf(harness, configured, {
      exportTree: () => Effect.fail(new CheckExportFailed({ reason: "x" })),
    })
    const notRun = yield* checked(broken, true)
    const settled = {
      latest: notRunShown(notRun.opId, notRun.tree),
      satisfied: passedShown(passed.opId, passed.tree),
    }
    expect(yield* shownChecks(quiet)).toEqual(settled)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "By hand.\n")
    yield* changed(harness)
    expect(yield* shownChecks(quiet)).toEqual({})
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(yield* shownChecks(quiet)).toEqual(settled)
  })

const whileRunning = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const { log } = harness.context.capabilities
    const read = yield* readLog(log)
    const open = yield* Effect.fromOption(
      openSessionOf(foldSession(read.events).state),
    )
    const tree = yield* Effect.fromOption(open.currentTree)
    const opId = OpId.make("ck-live")
    const intended = new CheckIntended({
      sessionId: open.opened.sessionId,
      opId,
      tree: Revision.make(tree),
      setup: Option.none(),
      commands: oneCommand().commands,
      again: false,
    })
    const started = new CheckCommandStarted({
      opId,
      index: 0,
      holderPid: 700,
      holderStart: Option.some(startSeconds),
    })
    yield* log.append(read.position, [intended, launcherOf(opId), started])
    expect(yield* shownChecks(statusWith(harness, groupAlive))).toEqual({
      inProgress: { opId, tree, holderPid: 700, command: "test" },
    })
    expect(yield* shownChecks(statusWith(harness, nothing))).toEqual({
      latest: {
        _tag: "ShownCheck",
        opId,
        tree,
        outcome: { _tag: "NotRun", reason: "Interrupted" },
        entries: [],
      },
    })
  })

describe("status's checks (dogfood-26 ruling 8)", () => {
  it.effect(
    "shows the latest and satisfying check of the current tree only",
    () => withHarness({ repository: true }, throughALife),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows a check in progress, then interrupted once nothing is listed",
    () => withHarness({ repository: true }, whileRunning),
    repositoryHarnessMillis,
  )
})
