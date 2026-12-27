// The finding ledger of `status` and `next` reads only (dogfood-54 ruling 9;
// fact 14), over a real repository: while another holder keeps the session
// lock and an event is appended, both still answer with the ledger, and
// write nothing; status's git commands are the ones written out here, which
// today's status runs over this fixture. A `review` and then a `correct`
// that take the lock and append in the middle of a `status` run and a
// `next` run, after their log read, leave each run the ledger of that read
// (F6 of review my65rq5m-kr97d1). And when status's liveness reread adopts
// a later log read, the ledger is built from that read's events.
// Counterexamples: a lock taken; a ledger from the read that was dropped,
// or from a read made after the append; a new git call.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { readdirSync } from "node:fs"
import { FindingsRecorded, RulingAdded } from "../../src/domain/events.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { statusObserved, status } from "../../src/program/status.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { finding } from "./account-copy-fixtures.ts"
import { opId, reported, sessionId } from "../features/session-fixtures.ts"
import {
  afterFindings,
  corrected,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { commandOf } from "./session-tracing.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { blindFiles } from "./status-ledger-directory.ts"
import { firstRead, laterRead, staleStatus } from "./status-reread-reads.ts"

/** The harness's status with the ledger reading nothing. */
const blindStatus = (harness: Harness): StatusContext => ({
  ...harness.status,
  capabilities: {
    ...harness.status.capabilities,
    stateDirectory: {
      ...harness.status.capabilities.stateDirectory,
      files: blindFiles,
    },
  },
})

/** A full object id, which differs from run to run. */
const objectId = /\b[0-9a-f]{40}\b/g

/** A git command as one line, each object id written `<id>`. */
const lineOfCommand = (invocation: GitInvocation) =>
  commandOf(invocation).join(" ").replaceAll(objectId, "<id>")

/**
 * The git commands `run` adds to the harness's: the worktree check's,
 * then the ref listing's, each as one line.
 */
const gitCallsDuring = <A, E>(harness: Harness, run: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    harness.gitCalls.length = 0
    harness.refGitCalls.length = 0
    yield* run
    return [
      harness.gitCalls.map(lineOfCommand),
      harness.refGitCalls.map(lineOfCommand),
    ]
  })

/** The commands the ref listing runs to judge one kept ref. */
const keptRefJudged = [
  "cat-file -e <id>",
  "rev-parse --verify --quiet <id>^{commit}",
  "log -1 --no-walk --no-show-signature --encoding=UTF-8 --format=%T <id> --",
]

/**
 * The git commands today's `status` runs over this fixture, written out:
 * none traced for the worktree check, then the ref listing's, which lists
 * `refs/tarlatan/` and judges each of the session's seven kept refs. The
 * ledger adds none.
 */
const statusGit = [
  [],
  [
    "rev-parse --show-ref-format",
    "for-each-ref --format=%(refname)%00%(objectname) refs/tarlatan/",
    ...Array.from({ length: 7 }, () => keptRefJudged).flat(),
  ],
]

const readsUnderLock = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    const ruling = new RulingAdded({
      sessionId: yield* sessionIdOf(harness),
      rulingId: RulingId.make("R9"),
      text: "noted while status reads",
      supersedes: Option.none(),
    })
    const locked = Effect.andThen(
      tryLock(`${harness.dir}/lock.sqlite`),
      append(harness, [ruling]),
    )
    const names = Effect.sync(() => readdirSync(harness.dir).sort())
    const reads = Effect.all([
      names,
      status(harness.status),
      summaryOver(harness, harness.status),
      names,
    ])
    const [before, report, summary, after] = yield* Effect.scoped(
      Effect.andThen(locked, reads),
    )
    expect(harness.trace).toEqual([])
    expect(after).toEqual(before)
    expect(report.findingLedger.entries.length).toBeGreaterThan(0)
    expect(summary.findingLedger).toEqual(report.findingLedger)
    const withLedger = yield* gitCallsDuring(harness, status(harness.status))
    expect(withLedger).toEqual(statusGit)
    const blind = yield* gitCallsDuring(harness, status(blindStatus(harness)))
    expect(withLedger).toEqual(blind)
  })

/**
 * `context` whose ledger rows, which status reads after its log read, are
 * read only after `command` has run once, in the middle of the run.
 */
const appendingDuring = <A, E>(
  context: StatusContext,
  command: Effect.Effect<A, E>,
): StatusContext => {
  let ran = false
  const once = Effect.suspend(() => {
    if (ran) return Effect.void
    ran = true
    return Effect.asVoid(Effect.orDie(command))
  })
  return {
    ...context,
    capabilities: {
      ...context.capabilities,
      ledgerRows: Effect.andThen(once, context.capabilities.ledgerRows),
    },
  }
}

const appendsDuringRun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    const before = (yield* status(harness.status)).findingLedger
    const during = yield* status(
      appendingDuring(harness.status, reviewed(harness)),
    )
    expect(during.findingLedger).toEqual(before)
    const after = (yield* status(harness.status)).findingLedger
    expect(after).not.toEqual(before)
    const nextDuring = yield* summaryOver(
      harness,
      appendingDuring(harness.status, corrected(harness)),
    )
    expect(nextDuring.findingLedger).toEqual(after)
    const latest = (yield* status(harness.status)).findingLedger
    expect(latest).not.toEqual(after)
  })

/** The later read with review 2's report and its finding F1 recorded. */
const recordedLater = [
  ...laterRead,
  reported(2, Roles.Reviewer),
  new FindingsRecorded({
    sessionId,
    reviewOpId: opId(2),
    findings: [finding("F1", "major")],
  }),
]

const adoptsLaterRead = (harness: Harness) =>
  Effect.gen(function* () {
    const stale = staleStatus(harness, firstRead, recordedLater)
    const observed = yield* statusObserved(stale)
    expect(observed.report.findingLedger.entries).toMatchObject([
      { _tag: "LedgerFinding", qualifiedId: "op-2:F1" },
    ])
    const fresh = staleStatus(harness, firstRead, recordedLater)
    const summary = yield* summaryOver(harness, fresh)
    expect(summary.findingLedger).toEqual(observed.report.findingLedger)
  })

describe("the finding ledger of status and next reads only", () => {
  it.effect(
    "answers under another's lock, writes nothing, runs no new git",
    () => withHarness({ repository: true }, readsUnderLock),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps the ledger of its log read when a command appends mid-run",
    () => withHarness({ repository: true }, appendsDuringRun),
    // Four commands and five reads over a real repository.
    2 * repositoryHarnessMillis,
  )
  it.effect("builds the ledger from the log read status adopts", () =>
    withHarness({}, adoptsLaterRead),
  )
})
