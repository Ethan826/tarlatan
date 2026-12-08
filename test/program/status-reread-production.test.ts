// Correction 6, F1 of review mxezsfjl-askovh: status's liveness reread is a
// fresh read-only read of the real log in production, not the first read
// served again. A real SQLite log holds a check of tree A whose holder 700
// was running, stamped at format 4. The listing status takes (injected
// through `productionStatusWith` and `productionNextWith`, the builders
// `productionStatus` and `productionNext` are) shows neither its launcher
// nor group 700, and appends through a connection of its own, when it
// runs, that check's end, a review that asked for changes, a change to a
// new tree and a `Passed` check of it; those format-5 events raise the log
// to 5. Status reports the later tree, its check and the store version of
// the read it adopted (5, not the first read's 4); `next` shows the awaited
// review and a `check` line that depends on both, `AlreadyChecked`. Status
// still creates no lock file. Counterexamples: a reread served from the
// first read's events; the first read's version shown beside the later
// read's state.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Ref, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { Passed } from "../../src/domain/check-endings.ts"
import {
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import {
  JudgedCommand,
  NextRefused,
  NextSummary,
} from "../../src/domain/next.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { RunCheck } from "../../src/domain/session-commands.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import * as statusReport from "../../src/program/production-status-report.ts"
import {
  productionNextWith,
  productionStatusWith,
} from "../../src/program/production-status.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { changesAsked, implemented } from "../features/command-fixtures.ts"
import { changeTree, loggedChange } from "../features/line-changes.ts"
import { opId, sessionId, treeA } from "../features/session-fixtures.ts"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"
import { launcherOf, listingOf, row, startSeconds } from "./await-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"

/** How long the appending connection waits for a lock, in milliseconds. */
const busyMillis = 1_000

/** A check `op` of `tree` by the fixtures' session. */
const intent = (op: string, tree: Revision) =>
  new CheckIntended({
    sessionId,
    opId: OpId.make(op),
    tree,
    setup: Option.none(),
    commands: [
      { name: "test", argv: ["true"], timeoutSeconds: 5, stopOnFailure: false },
    ],
    again: false,
  })

/** The log as status first reads it: a check of tree A, holder 700. */
const firstRead: ReadonlyArray<ProjectEvent> = [
  ...implemented,
  intent("ck-1", treeA),
  launcherOf("ck-1"),
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index: 0,
    holderPid: 700,
    holderStart: Option.some(startSeconds),
  }),
]

/**
 * What the listing appends: that check's end, a review of attempt 1 that
 * asked for changes (op-2), a change to a new tree, a check of it.
 */
const appendedLater: ReadonlyArray<ProjectEvent> = [
  new CheckEnded({ opId: OpId.make("ck-1"), outcome: new Passed() }),
  ...Arr.drop(changesAsked, implemented.length),
  ...loggedChange(firstRead.length, treeA, changeTree(1)),
  intent("ck-2", changeTree(1)),
  new CheckEnded({ opId: OpId.make("ck-2"), outcome: new Passed() }),
]

/** The configuration of `dir`, with one check command configured. */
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
    checks: {
      commands: [{ name: "test", argv: ["true"], timeoutSeconds: 5 }],
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/** The log of `dir`'s state directory. */
const logPath = (dir: string) => `${dir}/state/log.sqlite`

/** Appends `events` at `position` through a connection of its own. */
const appended = (
  dir: string,
  position: number,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.scoped(
    Effect.flatMap(openProjectLog(logPath(dir), busyMillis), (log) =>
      log.append(LogPosition.make(position), events),
    ),
  )

/**
 * `dir`'s state directory with the first read's log, stamped 4, and its
 * configuration's path.
 */
const seeded = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    yield* appended(dir, 0, firstRead)
    yield* setVersion(logPath(dir), 4)
    return configIn(dir)
  })

/**
 * A listing that shows neither the launcher nor group 700 and, the first
 * time it runs, appends {@link appendedLater} to the real log.
 */
const appendingListing = (dir: string, done: Ref.Ref<boolean>) => () =>
  Effect.as(
    Effect.flatMap(Ref.getAndSet(done, true), (already) =>
      already
        ? Effect.void
        : Effect.orDie(appended(dir, firstRead.length, appendedLater)),
    ),
    listingOf(row(1)),
  )

const statusAdoptsFreshRead = (dir: string) =>
  Effect.gen(function* () {
    const config = yield* seeded(dir)
    expect(yield* versionOf(logPath(dir))).toBe(4)
    const listing = appendingListing(dir, yield* Ref.make(false))
    const outcome = yield* Effect.scoped(
      productionStatusWith(listing)(config, {}),
    )
    const shown = yield* Effect.fromOption(
      Option.liftPredicate(
        outcome,
        Schema.is(statusReport.ProductionStatusReport),
      ),
    )
    const session = yield* Effect.fromOption(openSessionOf(shown.report.state))
    expect(session.currentTree).toEqual(Option.some(changeTree(1)))
    const satisfied = Option.flatMap(
      Option.fromNullishOr(session.checks),
      (checks) => checks.satisfied,
    )
    expect(Option.map(satisfied, (item) => item.opId)).toEqual(
      Option.some(OpId.make("ck-2")),
    )
    expect(yield* versionOf(logPath(dir))).toBe(5)
    expect(shown.storeVersions.log).toBe(5)
    expect(existsSync(`${dir}/state/lock.sqlite`)).toBe(false)
  })

const nextJudgesFreshRead = (dir: string) =>
  Effect.gen(function* () {
    const config = yield* seeded(dir)
    const listing = appendingListing(dir, yield* Ref.make(false))
    const report = yield* Effect.scoped(productionNextWith(listing)(config, {}))
    const summary = yield* Effect.fromOption(
      Option.liftPredicate(report, Schema.is(NextSummary)),
    )
    expect(
      Option.map(summary.awaitedReview, (awaited) => awaited.opId),
    ).toEqual(Option.some(opId(2)))
    const judged = summary.lines.filter(Schema.is(JudgedCommand))
    const check = judged.find((line) => Schema.is(RunCheck)(line.command))
    expect(check?.verdict).toEqual(
      new NextRefused({ refusals: ["AlreadyChecked"] }),
    )
    expect(existsSync(`${dir}/state/lock.sqlite`)).toBe(false)
  })

const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-status-reread-`)),
    ),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("status's reread reads the real log afresh (F1)", () => {
  it.live(
    "status reports the later tree, its check and the adopted read's version",
    () => withDirectory(statusAdoptsFreshRead),
    endToEndMillis,
  )
  it.live(
    "next judges the later read: its awaited review and its check line",
    () => withDirectory(nextJudgesFreshRead),
    endToEndMillis,
  )
})
