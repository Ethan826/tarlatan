// What an editing launch takes from its client (Codex editing design,
// "Lifting the refusal"): the pin check before the rules, the preparation
// before admission and its post-admission step, the argv, the environment,
// the handoff, the stream's decoding and what the exit adds to batch F,
// chosen by one `Match.exhaustive` as `reviewerFor` chooses a reviewer's.
// Claude keeps what `implement` and `correct` hard-coded before: no
// verified-version refusal, its editing profile (with test commands, its
// test profile), the editing environment, the stream's last result as the
// handoff and nothing after the exit. Codex's are the design's: the
// configured pin and model must be the verified editing pair or one the
// owner accepted in `acceptedPins` (dogfood-29, dogfood-31), its argv runs
// the configured model, its home and login are checked, the named profile
// is written after admission (codex-editing-launch.ts), the environment
// is the reviewer's (its own `HOME` and `CODEX_HOME`, D5) plus the
// temporary directory's variables, which the post-admission step adds, the
// handoff is its last-message file, and its rollout is recorded as a
// review's is.
import { Array as Arr, type Cause, Effect, Match } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import { codexEditingArgv } from "../domain/codex-editing-profile.ts"
import type { WritablePathsNeedClaude } from "../domain/test-commands.ts"
import type { Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { StdoutLine } from "../domain/process.ts"
import {
  claudeEditingArgv,
  type CodexPinUnverified,
} from "../domain/profiles.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { reviewerEnvironment } from "../features/client-environment.ts"
import { requireTrustedEditingPin } from "../features/codex-home.ts"
import type { ClaudeDecoded, CodexDecoded } from "../features/step-outcome.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { AttemptFiles } from "./attempt-files.ts"
import { claudeSettingsPath } from "./claude-profile.ts"
import { claudeDecoded, claudeHandoff, codexDecoded } from "./client-output.ts"
import { preparedCodexEditing } from "./codex-editing-launch.ts"
import { codexHomePaths } from "./codex-home.ts"
import type { ExitInput } from "./launch-plan.ts"
import { lastMessage } from "./review-clients.ts"
import { rolloutEvents } from "./review-rollout.ts"
import type { SessionContext } from "./session-context.ts"
import type { StartTreeUnlisted } from "./start-tree-errors.ts"
import {
  editingEnvironment,
  type EditingLaunch,
  preparedEditingLaunch,
  type TestLaunchFailure,
} from "./test-launch-admitted.ts"
import type { TestLaunchRefusal } from "./test-launch.ts"

/** Why an editor's own checks and preparation stop an editing launch. */
export type EditorFailure =
  | CodexPinUnverified
  | CodexHomeRefused
  | CodexLoginMissing
  | WritablePathsNeedClaude
  | StartTreeUnlisted
  | ProfilePathUnsafe
  | CheckCommandRefused
  | StateFileFailed
  | TestLaunchRefusal
  | TestLaunchFailure
  | Cause.NoSuchElementError

/** The pieces of an editing launch that differ by client. */
export interface Editor extends EditorLaunch, EditorOutput {}

/** An editor's checks, preparation, argv and environment. */
interface EditorLaunch {
  /** The pin check run before the rules; stages nothing. */
  readonly verified: Effect.Effect<void, EditorFailure>
  /** The preparation before admission, from the session and start tree. */
  readonly prepared: (
    session: OpenSession,
    start: Revision,
  ) => Effect.Effect<EditingLaunch, EditorFailure>
  /** The client's argv from the brief, the files and the session. */
  readonly argv: (
    brief: string,
    files: AttemptFiles,
    session: OpenSession,
  ) => readonly [string, ...Array<string>]
  /** The client's environment from tarlatan's own, before the launch's. */
  readonly environment: (
    parent: Readonly<Record<string, string>>,
  ) => Readonly<Record<string, string>>
}

/** How an editor's output is read, and what its exit adds to batch F. */
interface EditorOutput {
  /** The handoff's bytes once the leader exited. */
  readonly handoff: (
    files: AttemptFiles,
    lines: ReadonlyArray<StdoutLine>,
  ) => Effect.Effect<Uint8Array, StateFileFailed>
  /** The client's stream decoded for classification. */
  readonly decoded: (
    lines: ReadonlyArray<StdoutLine>,
  ) => ClaudeDecoded | CodexDecoded
  /** The events batch F appends after `Finished`: Codex's rollout. */
  readonly afterExit: (
    input: ExitInput,
  ) => Effect.Effect<ReadonlyArray<ProjectEvent>>
}

/** The editor pieces of `client` for `context`. */
export const editorFor = (context: SessionContext, client: Client): Editor =>
  Match.value(client).pipe(
    Match.when(Clients.Claude, () => claudeEditor(context)),
    Match.when(Clients.Codex, () => codexEditor(context)),
    Match.exhaustive,
  )

/** Claude's pieces, as `implement` and `correct` had them before. */
const claudeEditor = (context: SessionContext): Editor => ({
  verified: Effect.void,
  prepared: (session) => preparedEditingLaunch(context, session),
  argv: (brief) =>
    claudeEditingArgv({
      brief,
      settingsFile: claudeSettingsPath(context.settings.stateDir),
    }),
  environment: editingEnvironment(context),
  handoff: (_files, lines) => claudeHandoff(lines),
  decoded: claudeDecoded,
  afterExit: () => Effect.succeed(Arr.empty()),
})

/** Codex's pieces (see the module comment). */
const codexEditor = (context: SessionContext): Editor => ({
  verified: Effect.fromResult(requireTrustedEditingPin(context.settings)),
  prepared: (session, start) => preparedCodexEditing(context, session, start),
  argv: (brief, files, session) =>
    codexEditingArgv({
      brief,
      lastMessageFile: files.lastMessage,
      worktree: session.opened.worktree.path,
      model: context.settings.models[Clients.Codex],
    }),
  environment: (parent) =>
    reviewerEnvironment(parent, codexHomePaths(context.settings.stateDir)),
  handoff: (files) => lastMessage(context, files),
  decoded: codexDecoded,
  afterExit: (input) => rolloutEvents(context, input),
})
