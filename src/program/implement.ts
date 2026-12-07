// `implement [--client <client>] [--reason <text>] [--waive]` (plan
// "Slice A1"; dogfood-24 owner ruling 7; Codex editing design): the
// session's first attempt, by its recorded implementer or the `--client`
// a reason departs to; a departure with no reason, or a reason with no
// departure, is refused from the log and the flags before anything is
// staged, and a departure records `ClientChosen` first in batch I. The
// launch protocol is attempt.ts; this file is only the implementer's
// plan: no handoff facts and no consent events; its step-2 snapshot,
// taken before admission, must pass the raw checks and equal the
// session's current tree, and its tree is the start kept by ref after
// admission (dogfood-22 owner ruling 8; attempt.ts, dogfood-8). The brief
// is Format's implementer brief of the session's recorded task file
// (checked against its hash) and the session's owner rulings, in the
// chosen editor's wording, with the configured check commands and, with
// test commands, each test command (dogfood-3b, dogfood-11). What differs
// by client (the pin check, the profile and temporary directory, the
// argv, the environment, the handoff, the decoding and the rollout) is
// editor-clients.ts.
import { Effect, Option } from "effect"
import { Roles } from "../domain/roles.ts"
import { Implement } from "../domain/session.ts"
import { editingChoiceOf } from "../features/command-rules-gate.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { implementBrief } from "../format/brief.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { briefTests, type TestLaunchFailure } from "./test-launch-admitted.ts"
import { type EditorFailure, editorFor } from "./editor-clients.ts"
import { editingIntentEvents } from "./editing-intent.ts"
import { type EditingPlan, startTreeOf } from "./editing-plan.ts"
import type { TestLaunchRefusal } from "./test-launch.ts"
import { runAttemptFor } from "./attempt.ts"
import {
  type LaunchPlan,
  noFinishedExtras,
  noHandoffFacts,
  type PrepareInput,
} from "./launch-plan.ts"
import { recordedText } from "./recorded-files.ts"
import type { SessionContext } from "./session-context.ts"
import {
  type ChangedPathsUnread,
  type FileNotUtf8,
  TaskFileChanged,
} from "./session-errors.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import { takeSnapshot } from "./handoff-facts.ts"

/** The owner's options for `implement`. */
export interface ImplementOptions {
  /**
   * `--waive`: the owner consents to waive a Claude quota hold for this launch.
   */
  readonly waive: boolean
  /**
   * The command with `--client` and `--reason` as given (dogfood-24 owner
   * ruling 7); one with neither when absent.
   */
  readonly command?: Implement
}

/**
 * Why an implementation stopped in its own steps, before or around the launch.
 */
export type ImplementFailure =
  | HandoffGitFailure
  | ChangedPathsUnread
  | TaskFileChanged
  | FileNotUtf8
  | ProfilePathUnsafe
  | CheckCommandRefused
  | StateFileFailed
  | TestLaunchRefusal
  | TestLaunchFailure
  | EditorFailure

/**
 * Runs `implement` (see attempt.ts for the protocol and its failures), its
 * client the session's recorded implementer, read from the fold the
 * launch reads under the lock (dogfood-24 owner rulings 7 and 13).
 */
export const implement = (context: SessionContext, options: ImplementOptions) =>
  runAttemptFor(context, (fold) => implementPlan(context, options, fold))

/**
 * The session's task file as text, read from its published copy. Fails
 * with {@link TaskFileChanged} when it is missing or its hash differs
 * from the record, which leaves the session close-only, and with
 * `FileNotUtf8` when its bytes are not UTF-8 (review finding R04).
 */
export const recordedTask = (context: SessionContext, session: OpenSession) =>
  Effect.catchTag(
    recordedText(context, session.opened.taskPath, session.opened.taskSha256),
    "RecordedFileChanged",
    () => Effect.fail(new TaskFileChanged({ path: session.opened.taskPath })),
  )

/**
 * The implementer's launch plan from the fold the launch reads under the
 * lock: the editor the flags choose over the session's recorded
 * implementer (Codex editing design, "Lifting the refusal"), with its
 * pieces from `editorFor`.
 */
const implementPlan = (
  context: SessionContext,
  options: ImplementOptions,
  fold: SessionFold,
): LaunchPlan<ImplementFailure> => {
  const command = implementCommand(options)
  const choice = editingChoiceOf(command, fold.state)
  const editor = editorFor(context, choice.chosen)
  return {
    command,
    role: Roles.Implementer,
    provider: choice.chosen,
    waive: options.waive,
    attest: false,
    observe: () => Effect.as(editor.verified, noHandoffFacts),
    snapshot: (session) => takeSnapshot(context, session),
    prepare: (input) =>
      implementPrepared(context, input, { editor, command, choice }),
    argv: editor.argv,
    environment: editor.environment,
    handoff: editor.handoff,
    decode: (lines) => ({
      client: editor.decoded(lines),
      findings: Option.none(),
    }),
    afterHandoff: () => Effect.void,
    finishedExtras: noFinishedExtras,
    afterExit: editor.afterExit,
  }
}

/** The command `options` carry, or one with no flag. */
const implementCommand = (options: ImplementOptions): Implement =>
  Option.getOrElse(Option.fromNullishOr(options.command), () => new Implement())

/**
 * The implementation's brief for the chosen editor, round 0, no consent
 * events, and a departure's `ClientChosen`.
 */
const implementPrepared = (
  context: SessionContext,
  input: PrepareInput,
  launch: EditingPlan,
) =>
  Effect.gen(function* () {
    const { session } = input
    const task = yield* recordedTask(context, session)
    const { checkCommands } = context.settings
    const start = yield* startTreeOf(input)
    const prepared = yield* launch.editor.prepared(session, start)
    const brief = implementBrief({
      task,
      rulings: session.rulings,
      checkCommands,
      client: launch.choice.chosen,
      ...briefTests(prepared),
    })
    return {
      brief,
      round: 0,
      consent: [],
      intentEvents: editingIntentEvents(session, launch.command, launch.choice),
      admitted: prepared.admitted,
    }
  })
