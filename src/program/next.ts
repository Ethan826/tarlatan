// `next` (dogfood-14): a short summary of where the session stands and
// which commands its rules allow now. It runs over what `status` reads,
// through the same Program functions (`statusObserved`, `reportsIntact`,
// `briefsIntact`, `keptStartOf`, `keptTargetOf`), so it takes no lock,
// appends nothing, launches no client and creates no file (owner ruling
// 1); it only asks whether two files exist. It reads and hashes each state
// file once and keeps only the digest, so `status`'s integrity lists and
// the predicates judge the same read (review 2 F4, review 3 F3). Each
// verdict is the command
// rules' `allowed` with the checks each command's own first check builds
// (owner ruling 2): the lock held, `--attest` given and the snapshot
// presumed passing, on the reviewed tree where the command presumes that;
// every other check as `status` read it. Features chooses the commands and
// their arguments and decides the rest (features/next.ts).
import { Cache, Effect, Match, Option } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { ProjectEvent } from "../domain/events.ts"
import { type LastAttempt, NextSummary } from "../domain/next.ts"
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import type { CommandChecks } from "../features/command-rules.ts"
import {
  judgedLines,
  lastAttemptOnLine,
  nextCandidates,
  nextRounds,
  stateName,
} from "../features/next.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { keptTargetOf } from "./back-up.ts"
import { briefsIntact } from "./brief-files.ts"
import { presumedChecks } from "./command-start.ts"
import {
  presumedOnReviewedTree,
  reportOf,
  reportsIntact,
} from "./handoff-facts.ts"
import { keptStartOf } from "./retry.ts"
import { findingsDraftPath, presumedSnapshot } from "./review.ts"
import { digestsOf, type RecordedDigests } from "./recorded-files.ts"
import { type StatusObserved, statusObservedWith } from "./status.ts"
import type { StatusContext } from "./status-context.ts"

/**
 * What `next` runs over: `status`'s read-only context, the state
 * directory the findings draft is in, and `present`, which says whether a
 * file is there without reading or creating anything.
 */
export interface NextContext {
  /** The read-only context `status` runs over. */
  readonly status: StatusContext
  /** The state directory, which holds the session's findings draft. */
  readonly stateDir: string
  /** Whether a file is at `path`, read without opening, following or creating anything. */
  readonly present: (path: string) => Effect.Effect<boolean>
}

/** How many paths one `next` keeps digests of: every one, so no file is read twice. */
const everyPath = Number.MAX_SAFE_INTEGER

/** What a verdict reads besides the state and the command: what `status` and the integrity reads observed. */
interface Observed {
  readonly status: StatusObserved
  readonly state: SessionState
  readonly reportsIntact: boolean
}

/**
 * Builds `next`'s summary from `status`'s reads (see the module comment).
 * Fails only as `status` fails: when the log or the ledger cannot be read.
 */
export const next = (context: NextContext) =>
  Effect.gen(function* () {
    const digests = yield* digestEachOnce(context.status)
    const observed = yield* statusObservedWith(context.status, digests)
    const { state } = observed.report
    const intact = yield* intactReads(digests, state)
    const session = openSessionOf(state)
    const last = Option.flatMap(observed.line, lastAttemptOnLine)
    const facts: Observed = { status: observed, state, reportsIntact: intact }
    return new NextSummary({
      state: stateName(state),
      session: Option.map(session, (open) => ({
        sessionId: open.opened.sessionId,
        tranche: open.opened.tranche,
      })),
      lastAttempt: last,
      rounds: Option.map(session, nextRounds),
      awaitedReview: observed.awaitedReview,
      handoff: yield* presentPath(
        context,
        Option.flatMap(Option.product(session, last), handoffPath),
      ),
      findingsDraft: yield* presentPath(
        context,
        Option.map(session, (open) =>
          findingsDraftPath(context.stateDir, open),
        ),
      ),
      lines: judgedLines(
        nextCandidates(
          state,
          Option.map(observed.awaitedReview, (review) => review.opId),
        ),
        state,
        (command) => checksFor(command, facts),
      ),
    })
  })

/**
 * The recorded files' digests over `context`'s state-file read, each path
 * read and hashed once for this `next` (review 2 F4, review 3 F3): the
 * first digest of a path, or its read failure, is the one `status`'s
 * integrity lists and the `reportsIntact` and `briefsIntact` predicates
 * all judge, so a report replaced between them cannot give one invocation
 * two answers. Effect's `Cache` keeps each result, a failure included, for
 * the life of this one `next`; it keeps the 64-digit digest, never the
 * file's bytes, so memory grows with the number of recorded files and not
 * with their size.
 */
const digestEachOnce = (context: StatusContext) =>
  Effect.map(
    Cache.make({ lookup: digestsOf(context).digestOf, capacity: everyPath }),
    (cache): RecordedDigests => ({
      digestOf: (path) => Cache.get(cache, path),
    }),
  )

/**
 * The checks of `command` as its own first check builds them (owner
 * ruling 2): `presumedChecks` for the command's client, with the snapshot
 * its first check presumes, and every observation as `status` read it:
 * the worktree check, the HEAD, the client's pin, the holds, the reports
 * and briefs, and, for `retry` and `back-up`, the kept tree the rules read.
 */
const checksFor = (
  command: SessionCommand,
  observed: Observed,
): CommandChecks => {
  const provider = providerOf(command)
  const { report, head, events } = observed.status
  return {
    ...presumedChecks(provider, observed.state),
    snapshot: presumedSnapshotOf(command, observed.state),
    worktreeCheckPassed: report.worktree.passed,
    head,
    pinMatches: report.pinsMatch[provider],
    holds: report.holds,
    reportsIntact: observed.reportsIntact,
    keptStart: keptStartFor(command, events, observed.state),
    keptTarget: keptTargetFor(command, events, observed.state),
  }
}

/**
 * The client a command launches: the role's default client for a launch,
 * the reviewer's (Codex) for `task review` (dogfood-17 owner ruling 6),
 * Claude for the rest, as `ownerChecks` sets it.
 */
const providerOf = (command: SessionCommand): Client =>
  Match.value(command).pipe(
    Match.tag("Implement", () => defaultRoleClients[Roles.Implementer]),
    Match.tag("Review", "TaskReview", () => defaultRoleClients[Roles.Reviewer]),
    Match.tag("Correct", () => defaultRoleClients[Roles.Corrector]),
    Match.orElse(() => Clients.Claude),
  )

/**
 * The snapshot a command's first check presumes: `review`'s own
 * presumption, the reviewed tree for `correct` and `close --finished`,
 * and `presumedChecks`'s for the rest, which read none.
 */
const presumedSnapshotOf = (
  command: SessionCommand,
  state: SessionState,
): CommandChecks["snapshot"] =>
  Match.value(command).pipe(
    Match.tag("Review", () => presumedSnapshot(state)),
    Match.tag("Correct", "SessionClose", () => presumedOnReviewedTree(state)),
    Match.orElse(() => presumedChecks(Clients.Claude, state).snapshot),
  )

/** `retry`'s kept start, as `retry` reads it; none for any other command. */
const keptStartFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("Retry", () => keptStartOf(events, state)),
    Match.orElse(() => Option.none()),
  )

/** `back-up`'s kept target tree, as `back-up` reads it; none for any other command. */
const keptTargetFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("BackUp", (backUp) => keptTargetOf(events, state, backUp.target)),
    Match.orElse(() => Option.none()),
  )

/**
 * Whether the open session's reports and briefs are intact, as `review`
 * and `correct` read them: `reportsIntact` and `briefsIntact` over
 * status's file reads; true with no session open, as those commands
 * read it.
 */
const intactReads = (digests: RecordedDigests, state: SessionState) =>
  Effect.zipWith(
    Option.match(openSessionOf(state), {
      onNone: () => Effect.succeed(true),
      onSome: (session) => reportsIntact(digests, session),
    }),
    briefsIntact(digests, state),
    (reports, briefs) => reports && briefs,
  )

/** The handoff path of the last attempt on the line, from its recorded report. */
const handoffPath = ([session, last]: readonly [OpenSession, LastAttempt]) =>
  Option.map(reportOf(session, last.opId), (report) => report.handoffPath)

/** `path` when there is one and a file is there; none otherwise. */
const presentPath = (context: NextContext, path: Option.Option<string>) =>
  Option.match(path, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (found) =>
      Effect.map(context.present(found), (there) =>
        there ? Option.some(found) : Option.none(),
      ),
  })
