// What a review launch takes from its client (client selection design, "The
// Claude reviewer"; dogfood-23 owner ruling 10): the pin check before the
// rules, the client's own preparation once the rules allow the review, the
// argv, the environment, the handoff, the stream's decoding and what the
// exit adds to batch F. Codex keeps the pieces it had before (dogfood-9):
// the verified pin, its home, its environment, its last-message file and
// its rollout. Claude reviews with the review settings published at
// `<stateDir>/claude-review-settings.json`, the editing roles' environment,
// the stream's last result as the handoff, and no rollout; its version is
// checked only against the configured pin (`PinMismatch`), with no
// verified-version refusal.
import { Effect, Match, Option, type Scope } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import type {
  TestLaunchFilesFailed,
  TestLaunchPathRefused,
} from "../domain/test-commands.ts"
import {
  claudeReviewArgv,
  type CodexPinUnverified,
  codexReviewArgv,
} from "../domain/profiles.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { StdoutLine } from "../domain/process.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import {
  clientEnvironment,
  reviewerEnvironment,
} from "../features/client-environment.ts"
import { requireTrustedReviewPin } from "../features/codex-home.ts"
import type { ClaudeDecoded, CodexDecoded } from "../features/step-outcome.ts"
import type { ProfilePathUnsafe } from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { AttemptFiles } from "./attempt-files.ts"
import {
  claudeReviewSettingsPath,
  publishClaudeReviewProfile,
} from "./claude-profile.ts"
import { claudeDecoded, claudeHandoff, codexDecoded } from "./client-output.ts"
import { codexHomePaths } from "./codex-home.ts"
import type { ClientWatch } from "./client-watch.ts"
import {
  type AdmittedLaunch,
  type ExitInput,
  nothingAdmitted,
} from "./launch-plan.ts"
import { rolloutEvents } from "./review-rollout.ts"
import {
  admittedReviewScratch,
  preparedReviewScratch,
} from "./review-scratch.ts"
import type { SessionContext } from "./session-context.ts"

/** Why a reviewer's own checks and preparation stop a review. */
export type ReviewerFailure =
  | CodexPinUnverified
  | CodexHomeRefused
  | CodexLoginMissing
  | ProfilePathUnsafe
  | StateFileFailed
  | TestLaunchPathRefused
  | TestLaunchFilesFailed

/**
 * A reviewer's post-admission step for the op `opId`: Codex's temporary
 * directory, its release read by `watch` (dogfood-33 ruling 2); nothing
 * for Claude.
 */
export type ReviewerAdmitted = (
  opId: OpId,
  watch: ClientWatch,
) => Effect.Effect<AdmittedLaunch, ReviewerFailure, Scope.Scope>

/** The pieces of a review launch that differ by client. */
export interface Reviewer extends ReviewerLaunch, ReviewerOutput {}

/** A reviewer's checks, preparation, argv and environment. */
interface ReviewerLaunch {
  /** The pin check run before the rules; stages nothing. */
  readonly verified: Effect.Effect<void, ReviewerFailure>
  /**
   * The client's preparation once the rules allow the review, before
   * admission; returns its post-admission step.
   */
  readonly prepare: (
    session: OpenSession,
  ) => Effect.Effect<ReviewerAdmitted, ReviewerFailure>
  /**
   * The client's argv from the brief, the attempt's files and the
   * post-admission step's permission arguments (Codex's alone).
   */
  readonly argv: (
    brief: string,
    files: AttemptFiles,
    session: OpenSession,
    permissions: ReadonlyArray<string>,
  ) => readonly [string, ...Array<string>]
  /** The client's whole environment from tarlatan's own. */
  readonly environment: (
    parent: Readonly<Record<string, string>>,
  ) => Readonly<Record<string, string>>
}

/** How a reviewer's output is read, and what its brief adds. */
interface ReviewerOutput {
  /** The handoff's bytes once the leader exited. */
  readonly handoff: (
    files: AttemptFiles,
    lines: ReadonlyArray<StdoutLine>,
  ) => Effect.Effect<Uint8Array, StateFileFailed>
  /** The client's stream decoded for classification. */
  readonly decoded: (
    lines: ReadonlyArray<StdoutLine>,
  ) => ClaudeDecoded | CodexDecoded
  /** The events batch F appends after the findings: Codex's rollout. */
  readonly afterExit: (
    input: ExitInput,
  ) => Effect.Effect<ReadonlyArray<ProjectEvent>>
  /** Whether the brief tells the reviewer to search with `rg`. */
  readonly searchWithRg: boolean
}

/** The reviewer pieces of `client` for `context`. */
export const reviewerFor = (context: SessionContext, client: Client) =>
  Match.value(client).pipe(
    Match.when(Clients.Codex, () => codexReviewer(context)),
    Match.when(Clients.Claude, () => claudeReviewer(context)),
    Match.exhaustive,
  )

/**
 * Codex's pieces (dogfood-9): the configured pin and model must be the
 * verified pair or one the owner accepted in `acceptedPins` (dogfood-29,
 * dogfood-31), the reviewer's home is prepared and checked, the argv names
 * the configured model and the last-message file, which holds the
 * handoff, and the rollout is recorded.
 */
const codexReviewer = (context: SessionContext): Reviewer => ({
  verified: Effect.fromResult(requireTrustedReviewPin(context.settings)),
  prepare: (session) =>
    Effect.andThen(
      context.capabilities.prepareCodexHome,
      codexScratchPrepared(context, session),
    ),
  argv: (brief, files, _session, permissions) =>
    codexReviewArgv({
      brief,
      lastMessageFile: files.lastMessage,
      model: context.settings.models[Clients.Codex],
      permissions,
    }),
  environment: (parent) =>
    reviewerEnvironment(parent, codexHomePaths(context.settings.stateDir)),
  handoff: (files) => lastMessage(context, files),
  decoded: codexDecoded,
  afterExit: (input) => rolloutEvents(context, input),
  searchWithRg: false,
})

/**
 * Claude's pieces (dogfood-23 owner rulings 8 and 10): no verified-version
 * refusal, the review settings published for the session's identity, the
 * review argv naming them, the editing roles' environment, the stream's last
 * result as the handoff, and nothing after the exit.
 */
const claudeReviewer = (context: SessionContext): Reviewer => ({
  verified: Effect.void,
  prepare: (session) =>
    Effect.as(
      publishClaudeReviewProfile(
        context.capabilities.stateFiles,
        context.settings.stateDir,
        session.opened.worktree,
      ),
      nothingAdmitted,
    ),
  argv: (brief) =>
    claudeReviewArgv({
      brief,
      settingsFile: claudeReviewSettingsPath(context.settings.stateDir),
    }),
  environment: clientEnvironment,
  handoff: (_files, lines) => claudeHandoff(lines),
  decoded: claudeDecoded,
  afterExit: () => Effect.succeed([]),
  searchWithRg: true,
})

/**
 * Codex's scratch directory prepared and its profile checked against the
 * stand-in `<scratch>/<sessionId>.profile-check` for the session's
 * recorded identity, before admission; the post-admission step makes
 * `<scratch>/<sessionId>.<opId>.<unique>` (review-scratch.ts).
 */
const codexScratchPrepared = (
  context: SessionContext,
  session: OpenSession,
) => {
  const { sessionId, worktree } = session.opened
  return Effect.map(
    preparedReviewScratch(context, worktree, `${sessionId}.`),
    (scratch): ReviewerAdmitted =>
      (opId, watch) =>
        admittedReviewScratch(context, scratch, watch, `${sessionId}.${opId}.`),
  )
}

/**
 * Codex's final message, from the file it was told to write; empty only
 * when no file is there (review item M02). A file present but unreadable
 * fails the command before batch F.
 */
export const lastMessage = (context: SessionContext, files: AttemptFiles) =>
  Effect.map(
    context.capabilities.stateFiles.readIfPresent(files.lastMessage),
    Option.getOrElse(() => new Uint8Array()),
  )
