// The entries of a status report that have a schema of their own: process
// evidence, incomplete attempts, integrity of recorded files, kept refs and
// the worktree check; apart from the report that gathers them.
import { Schema, String } from "effect"
import { Launched } from "../domain/events.ts"
import { GrantId, OpId } from "../domain/ids.ts"
import { SessionKeptRefs } from "../domain/kept-ref-reading.ts"
import { ProcessEvidence } from "../domain/process.ts"

/**
 * The attempt has no `Launched` (review item B12). The client is spawned
 * before batch L is appended, so it may have started and may still run:
 * whether it did is unknown, and no process group was recorded to list.
 */
export class LaunchUnknown extends Schema.TaggedClass<LaunchUnknown>()(
  "LaunchUnknown",
  {},
) {}

/**
 * One incomplete attempt: its operation and its grant, which `step-ended`
 * names.
 */
export const IncompleteAttempt = Schema.Struct({ opId: OpId, grantId: GrantId })
/** One incomplete attempt in a status report; see {@link IncompleteAttempt}. */
export type IncompleteAttempt = typeof IncompleteAttempt.Type
/** One attempt's evidence in a status report; see {@link LaunchEvidence}. */
export type LaunchEvidence = typeof LaunchEvidence.Type

/**
 * Whether one recorded report's files are present with their recorded hashes.
 */
export const ReportIntegrity = Schema.Struct({
  opId: OpId,
  rawIntact: Schema.Boolean,
  handoffIntact: Schema.Boolean,
})
/** One report's integrity; see {@link ReportIntegrity}. */
export type ReportIntegrity = typeof ReportIntegrity.Type

/**
 * Whether one attempt's brief is recorded with its file present at the
 * recorded hash (review item B14); an attempt with no brief recorded is
 * not intact.
 */
export const BriefIntegrity = Schema.Struct({
  opId: OpId,
  briefIntact: Schema.Boolean,
})
/** One brief's integrity; see {@link BriefIntegrity}. */
export type BriefIntegrity = typeof BriefIntegrity.Type

/**
 * Every ref under `refs/tarlatan/` in the recorded worktree's repository,
 * grouped by session id, each with its commit's tree and marked an orphan
 * when no `SnapshotKept` in the log names it (dogfood-8 owner ruling 6).
 */
export class KeptRefsListed extends Schema.TaggedClass<KeptRefsListed>()(
  "KeptRefsListed",
  {
    sessions: Schema.Array(SessionKeptRefs),
  },
) {}

/**
 * The ref listing did not run, or git failed: no worktree is recorded,
 * git's HOME is refused, or git could not list; `reason` says why. Status
 * still answers.
 */
export class KeptRefsSkipped extends Schema.TaggedClass<KeptRefsSkipped>()(
  "KeptRefsSkipped",
  {
    reason: Schema.String,
  },
) {}
/** The kept refs as status read them. */
export type KeptRefsStatus = typeof KeptRefsStatus.Type

const evidenceUnavailableClass = Schema.TaggedClass<EvidenceUnavailable>()

/** The process listing could not be read or decoded; `reason` says why. */
export class EvidenceUnavailable extends evidenceUnavailableClass(
  "EvidenceUnavailable",
  {
    reason: Schema.String,
  },
) {}

/**
 * The advisory evidence for one attempt of the open session, finished or
 * not (review item B12): a leader's normal exit does not show that its
 * descendants stopped, so a finished attempt's group is listed too.
 */
export const LaunchEvidence = Schema.Struct({
  opId: OpId,
  finished: Schema.Boolean,
  launched: Schema.Option(Launched),
  evidence: Schema.Union([ProcessEvidence, EvidenceUnavailable, LaunchUnknown]),
})

const keptRefsIncompleteClass = Schema.TaggedClass<KeptRefsIncomplete>()

/**
 * The refs status could list, as {@link KeptRefsListed} shows them, from
 * a listing that may miss a ref; `reason` says why (review 3 F3). In a
 * repository whose ref storage is not files, such as `reftable`, git
 * lists no ref that resolves to no object, so a dangling symbolic ref
 * under `refs/tarlatan/` may be missing here and may remain after a
 * finished close. Status still answers.
 */
export class KeptRefsIncomplete extends keptRefsIncompleteClass(
  "KeptRefsIncomplete",
  {
    sessions: Schema.Array(SessionKeptRefs),
    reason: Schema.String,
  },
) {}

/**
 * The kept refs as status read them; see {@link KeptRefsListed},
 * {@link KeptRefsIncomplete} and {@link KeptRefsSkipped}.
 */
export const KeptRefsStatus = Schema.Union([
  KeptRefsListed,
  KeptRefsIncomplete,
  KeptRefsSkipped,
])

/**
 * What `status` says about process evidence every time it shows some (plan
 * "Process evidence").
 */
export const evidenceCaveat = String.ReducerConcat.combineAll([
  "Advisory evidence, not proof: a listed group may be an unrelated one ",
  "reusing the id, a descendant that left the group is not listed, and ",
  "nothing listed does not establish that the client's processes stopped. ",
  "An attempt with no recorded launch may still have started, since the ",
  "client is spawned before its launch is recorded. Tarlatan never signals.",
])

/**
 * The startup worktree check: whether it passed, and the HEAD or the reason.
 */
export const WorktreeStatus = Schema.Struct({
  passed: Schema.Boolean,
  detail: Schema.String,
})
