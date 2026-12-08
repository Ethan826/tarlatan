// `next` (dogfood-14): a short summary of where the session stands and
// which commands its rules allow now. It runs over what `status` reads,
// through the same Program functions (`statusObserved`, `reportsIntact`,
// `briefsIntact`, `keptStartOf`, `keptTargetOf`), so it takes no lock,
// appends nothing, launches no client and creates no file (owner ruling
// 1); it only asks whether two files exist. It reads and hashes each state
// file once and keeps only the digest, so `status`'s integrity lists and
// the predicates judge the same read (review 2 F4, review 3 F3). Each
// verdict is what the command reports, phases included (dogfood-27 owner
// ruling R9, superseding dogfood-14 owner ruling 2): the rules' `allowed`
// with the checks each command's own first check builds, the lock held
// and `--attest` given; the snapshot is awaited, so no snapshot rule (the
// raw checks, the reviewed tree, drift) decides a verdict (dogfood-22
// owner ruling 6); every other check as `status` read it, except where
// the command's log phase refuses, which reports its own reasons alone
// (`checksFor`). Features chooses the commands and
// their arguments and decides the rest (features/next.ts).
import { withEditorRefusals } from "../features/next-editor.ts"
import {
  type CodexHomeJudged,
  codexHomePaths,
  judgedCodexHome,
} from "./codex-home.ts"
import { Cache, Effect, Option } from "effect"
import { type LastAttempt, NextSummary } from "../domain/next.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import {
  gateOwedBy,
  judgedLines,
  lastAttemptOnLine,
  nextCandidates,
  nextRounds,
  stateName,
} from "../features/next.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { briefsIntact } from "./brief-files.ts"
import { checksFor, type Observed } from "./next-checks.ts"
import { editorRefusalsFor } from "./next-editor-checks.ts"
import { reportOf, reportsIntact } from "./handoff-facts.ts"
import { findingsDraftPath } from "./review-findings.ts"
import { digestsOf, type RecordedDigests } from "./recorded-files.ts"
import { statusAdoptedWith } from "./status.ts"
import { type StatusObserved } from "./status-report.ts"
import type { StatusContext } from "./status-context.ts"
import type { Adopted } from "./status-log-reads.ts"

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
  /**
   * Whether a file is at `path`, read without opening, following or creating
   * anything.
   */
  readonly present: (path: string) => Effect.Effect<boolean>
}

/** What `next` read: the observed state, the session and its last attempt. */
interface NextReads {
  readonly observed: StatusObserved
  readonly state: SessionState
  readonly reportsIntact: boolean
  readonly session: ReturnType<typeof openSessionOf>
  readonly last: ReturnType<typeof lastAttemptOnLine>
  /** The Codex home as `status` judges it, for a Codex editor's line. */
  readonly codexHome: CodexHomeJudged
}

/**
 * How many paths one `next` keeps digests of: every one, so no file is read
 * twice.
 */
const everyPath = Number.MAX_SAFE_INTEGER

/**
 * Builds `next`'s summary from `status`'s reads (see the module comment).
 * Fails only as `status` fails: when the log or the ledger cannot be read.
 */
export const next = (context: NextContext) =>
  Effect.map(nextAdopted(context), (summary) => summary.result)

/**
 * {@link next}'s summary with the log read `status` adopted, as production
 * builds it over status's reads (correction 6, F1 of review
 * mxezsfjl-askovh).
 */
export const nextAdopted = (context: NextContext) =>
  Effect.gen(function* () {
    const digests = yield* digestEachOnce(context.status)
    const adopted = yield* statusAdoptedWith(context.status, digests)
    const result = yield* summaryFrom(context, digests, adopted.result)
    return { result, logged: adopted.logged } satisfies Adopted<NextSummary>
  })

/**
 * `next`'s summary from what `status` observed, the files judged by
 * `digests`.
 */
const summaryFrom = (
  context: NextContext,
  digests: RecordedDigests,
  observed: StatusObserved,
) =>
  Effect.gen(function* () {
    const { state } = observed.report
    const intact = yield* intactReads(digests, state)
    const session = openSessionOf(state)
    const last = Option.flatMap(observed.line, lastAttemptOnLine)
    const codexHome = yield* judgedCodexHome(codexHomePaths(context.stateDir))
    const present = yield* presentFiles(context, session, last)
    return summaryOf(context, present, {
      observed,
      state,
      reportsIntact: intact,
      session,
      last,
      codexHome,
    })
  })

/** Whether the last handoff and the findings draft are there. */
const presentFiles = (
  context: NextContext,
  session: NextReads["session"],
  last: NextReads["last"],
) =>
  Effect.gen(function* () {
    const handoff = yield* presentPath(
      context,
      Option.flatMap(Option.product(session, last), handoffPath),
    )
    const findingsDraft = yield* presentPath(
      context,
      Option.map(session, (open) => findingsDraftPath(context.stateDir, open)),
    )
    return { handoff, findingsDraft }
  })

/** `next`'s summary from what it read and which files are there. */
const summaryOf = (
  context: NextContext,
  present: Effect.Success<ReturnType<typeof presentFiles>>,
  reads: NextReads,
) =>
  new NextSummary({
    state: stateName(reads.state),
    session: Option.map(reads.session, (open) => ({
      sessionId: open.opened.sessionId,
      tranche: open.opened.tranche,
    })),
    lastAttempt: reads.last,
    rounds: Option.map(reads.session, nextRounds),
    awaitedReview: reads.observed.awaitedReview,
    ...present,
    gateOwed: gateOwedBy(reads.state),
    lines: linesOf(context, reads),
  })

/**
 * `next`'s judged lines: each candidate by the rules with the checks its
 * command builds, then a Codex editor's own checks (next-editor.ts) where
 * the command's log phase does not refuse it (correction 6, F2 of review
 * mxezsfjl-askovh).
 */
const linesOf = (context: NextContext, reads: NextReads) => {
  const observed: Observed = {
    status: reads.observed,
    state: reads.state,
    reportsIntact: reads.reportsIntact,
  }
  return withEditorRefusals(
    judgedLines(
      nextCandidates(
        reads.state,
        Option.map(reads.observed.awaitedReview, (review) => review.opId),
      ),
      reads.state,
      (command) => checksFor(command, observed),
    ),
    editorRefusalsFor(
      observed,
      reads.codexHome,
      context.status.settings.testCommands,
    ),
  )
}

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

/**
 * The handoff path of the last attempt on the line, from its recorded report.
 */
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
