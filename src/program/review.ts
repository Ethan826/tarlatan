// `review [--waive] --attest` (plan "Slice A2"): Codex reviews the
// attested candidate after a usable implement or correct. The launch
// protocol is attempt.ts; this file is the reviewer's plan. Its rules
// are checked with the snapshot presumed to pass before anything is
// staged; then the attribute check runs again and the snapshot is taken
// and checked. Batch I is [`SnapshotTaken`, `HandoffApproved`,
// `Intended`, `BriefRecorded`, `SnapshotKept(KeptAtStart)`], the start
// tree being that snapshot (dogfood-8). A review may also run again after a
// review that asked for changes once one of its findings is overruled (v0.2.0
// design, "Closing after overrules"): its first check presumes the reviewed
// tree, as `correct` does, the snapshot must equal that tree, and batch I
// is [`SnapshotTaken`, `ReviewChecked`, `HandoffApproved`, `Intended`, ...].
// The
// brief holds the recorded task, the session's owner rulings, the tree,
// the base revision, the changed paths from `git diff-tree` through the
// pinned runner, the last implementer's or corrector's recorded handoff
// and the coverage statement, and, when that attempt's kept launch file
// exists, the sentence that every test claim in its handoff is unverified
// (dogfood-11 ruling 10). Codex's final message is the handoff; its findings
// block decides the outcome, and when it decodes it is published as the
// session's findings draft for the owner to edit. A usable review also
// records its findings in the log: batch F holds `FindingsRecorded` after
// `ReportRecorded`, then the review's rollout event (review-rollout.ts),
// and then, as for every role, the end tree it found,
// `SnapshotKept(KeptAtEnd)`, when its fresh snapshot was kept.
// The reviewer runs in a controlled environment (dogfood-9): before the
// rules, the configured Codex pin must be the verified one; once the
// rules have allowed the review and before admission, the reviewer's
// Codex home is prepared and it and its own login must pass
// (codex-home.ts), so a refused command never makes the home; the
// argv pins the model and effort and leaves out user configuration
// (profiles.ts); its environment drops `CODEX_*` and `OPENAI_*` and
// points `HOME` and `CODEX_HOME` into that home.
import { type Cause, Effect, Option, Result } from "effect"
import { FindingsRecorded, type ProjectEvent } from "../domain/events.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import { type CodexPinUnverified, codexReviewArgv } from "../domain/profiles.ts"
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import { Review } from "../domain/session.ts"
import type { SessionFold, SessionState } from "../domain/session-state.ts"
import type { StdoutLine } from "../domain/process.ts"
import { reviewerEnvironment } from "../features/client-environment.ts"
import { requireVerifiedPin } from "../features/codex-home.ts"
import { awaitsReReview } from "../features/session-phases.ts"
import { usable } from "../features/step-outcome.ts"
import { type FinishedInput, type LaunchPlan, runAttempt } from "./attempt.ts"
import type { AttemptFiles } from "./attempt-run.ts"
import type { StateFileFailed } from "../runtime/state-files.ts"
import { codexDecoded } from "./client-output.ts"
import { codexHomePaths } from "./codex-home.ts"
import { rolloutEvents } from "./review-rollout.ts"
import { withBriefsIntact } from "./brief-files.ts"
import {
  handoffFacts,
  presumedOnReviewedTree,
  presumedPassing,
  takeSnapshot,
} from "./handoff-facts.ts"
import type { SessionContext } from "./session-context.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import {
  ChangedPathsUnread,
  type FileNotUtf8,
  type RecordedFileChanged,
  type TaskFileChanged,
} from "./session-errors.ts"
export {
  publishFindingsDraft,
  findingsDraftPath,
  findingsOfMessage,
  findingsOf,
  notUtf8Findings,
} from "./review-findings.ts"
import { publishDraft, findingsOfMessage } from "./review-findings.ts"
import { prepared } from "./review-prepared.ts"

/** The owner's options for `review`. */
export interface ReviewOptions {
  /**
   * `--waive`: the owner consents to waive a Codex quota hold for this launch.
   */
  readonly waive: boolean
  /**
   * `--attest`: quiescence and inspection since the last attempt (decision
   * P12).
   */
  readonly attest: boolean
}

/** Why a review stopped in its own steps, before or around the launch. */
export type ReviewFailure =
  | HandoffGitFailure
  | TaskFileChanged
  | RecordedFileChanged
  | FileNotUtf8
  | ChangedPathsUnread
  | StateFileFailed
  | CodexPinUnverified
  | CodexHomeRefused
  | CodexLoginMissing
  | Cause.NoSuchElementError

/** Runs `review` (see attempt.ts for the protocol and its failures). */
export const review = (context: SessionContext, options: ReviewOptions) =>
  runAttempt(context, reviewPlan(context, options))

/** The reviewer's launch plan. */
const reviewPlan = (
  context: SessionContext,
  options: ReviewOptions,
): LaunchPlan<ReviewFailure> => ({
  command: new Review(),
  role: Roles.Reviewer,
  provider: defaultRoleClients[Roles.Reviewer],
  waive: options.waive,
  observe: observedBefore(context, options),
  snapshot: (session) =>
    Effect.map(takeSnapshot(context, session), Option.some),
  prepare: (input) =>
    Effect.andThen(
      context.capabilities.prepareCodexHome,
      prepared(context, input),
    ),
  argv: (brief, files) =>
    codexReviewArgv({ brief, lastMessageFile: files.lastMessage }),
  environment: (parent) =>
    reviewerEnvironment(parent, codexHomePaths(context.settings.stateDir)),
  handoff: (files) => lastMessage(context, files),
  decode: decodedReview,
  afterHandoff: (session, opId, handoff) =>
    publishDraft(context, session, opId, handoff),
  finishedExtras: findingsRecorded,
  afterExit: (input) => rolloutEvents(context, input),
})

/**
 * What a review observes before the rules: the pin is verified, the briefs
 * on record are intact, and the handoff's facts are read with the snapshot
 * presumed (see {@link presumedSnapshot}).
 */
const observedBefore =
  (context: SessionContext, options: ReviewOptions) => (fold: SessionFold) =>
    Effect.andThen(
      pinVerified(context),
      withBriefsIntact(
        context,
        fold.state,
      )(
        handoffFacts(
          context,
          fold.state,
          options.attest,
          presumedSnapshot(fold.state),
        ),
      ),
    )

/** What a review's exit decodes: the client's lines and the findings block. */
const decodedReview = (
  lines: ReadonlyArray<StdoutLine>,
  handoff: Option.Option<string>,
) => ({
  client: codexDecoded(lines),
  findings: findingsOfMessage(handoff),
})

/**
 * The configured Codex pin is the version the review profile was
 * verified on, else `CodexPinUnverified` (dogfood-9 owner ruling 1). A
 * pure check, so it runs before the rules and before anything is staged.
 * The reviewer's Codex home is prepared later, in the plan's `prepare`,
 * once the rules have allowed the review (finding F10).
 */
const pinVerified = (context: SessionContext) =>
  Effect.fromResult(
    requireVerifiedPin(
      context.settings.pins[defaultRoleClients[Roles.Reviewer]],
    ),
  )

/**
 * Batch F's `FindingsRecorded` for a review (v0.2.0 design, "Commands and
 * events"): the decoded findings, in the reviewer's order, when the
 * outcome is usable (`Success`, with an empty list, or
 * `ChangesRequested`) and the findings block decoded; nothing otherwise,
 * so a crashed or unclassified review records none even when its final
 * message holds a valid block.
 */
const findingsRecorded = (input: FinishedInput): ReadonlyArray<ProjectEvent> =>
  usable(Roles.Reviewer, input.outcome)
    ? Option.toArray(
        Option.map(
          Option.flatMap(input.decoded.findings, Result.getSuccess),
          (findings) =>
            new FindingsRecorded({
              sessionId: input.session.opened.sessionId,
              reviewOpId: input.opId,
              findings,
            }),
        ),
      )
    : []

/**
 * The snapshot the first rules check presumes: on the reviewed tree when
 * the review runs again after an overrule, as `correct` presumes, since
 * the rules then compare the snapshot with that tree; otherwise one that
 * passes the raw checks. `next` presumes the same for its `review` verdict
 * (dogfood-14 owner ruling 2).
 */
export const presumedSnapshot = (state: SessionState) =>
  awaitsReReview(state) ? presumedOnReviewedTree(state) : presumedPassing(state)

/**
 * Codex's final message, from the file it was told to write; empty only
 * when no file is there (review item M02). A file present but unreadable
 * fails the command before batch F.
 */
const lastMessage = (context: SessionContext, files: AttemptFiles) =>
  Effect.map(
    context.capabilities.stateFiles.readIfPresent(files.lastMessage),
    Option.getOrElse(() => new Uint8Array()),
  )
