// `implement [--client claude] [--reason <text>] [--waive]` (plan "Slice
// A1"; dogfood-24 owner ruling 7): the session's first attempt, by the
// implementer of the session's recorded policy; `--client codex` and a
// reason with no departure are refused from the log and the flags before
// anything is staged. The launch protocol is attempt.ts; this file is only
// the implementer's plan: no handoff facts and no consent events; its
// step-2 snapshot, taken
// before admission, must pass the raw checks and equal the session's
// current tree, and its tree is the start kept by ref after admission
// (dogfood-22 owner ruling 8; attempt.ts, dogfood-8). The brief is
// Format's implementer brief of the session's recorded task file (checked
// against its hash) and the session's owner rulings, the profile is
// Claude's editing profile, published for the session's worktree before
// admission (batch review B03) with the configured check commands, which
// the brief names too (dogfood-3b). With configured test commands
// (dogfood-11) the launch is checked before admission and the profile,
// the launch files and the temporary directory follow admission
// (test-launch.ts, test-launch-admitted.ts); the brief names each command
// and the environment raises the default Bash timeout. Classification reads
// Claude's stream-json. The handoff is the final message of Claude's last
// `result` event, empty when it gave none (plan "Events", `ReportRecorded`).
import { Effect, Option } from "effect"
import type { EditingClient } from "../domain/client-policy.ts"
import { claudeEditingArgv } from "../domain/profiles.ts"
import { Roles } from "../domain/roles.ts"
import { Implement } from "../domain/session.ts"
import { policyOf } from "../features/review-schedule.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { implementBrief } from "../format/brief.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import {
  briefTests,
  editingEnvironment,
  preparedEditingLaunch,
  type TestLaunchFailure,
} from "./test-launch-admitted.ts"
import type { TestLaunchRefusal } from "./test-launch.ts"
import { runAttemptFor } from "./attempt.ts"
import {
  type LaunchPlan,
  noFinishedExtras,
  noHandoffFacts,
  noIntentEvents,
  nothingAfterExit,
} from "./launch-plan.ts"
import { claudeSettingsPath } from "./claude-profile.ts"
import { claudeDecoded, claudeHandoff } from "./client-output.ts"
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

/**
 * Runs `implement` (see attempt.ts for the protocol and its failures), its
 * client the session's recorded implementer, read from the fold the
 * launch reads under the lock (dogfood-24 owner rulings 7 and 13).
 */
export const implement = (context: SessionContext, options: ImplementOptions) =>
  runAttemptFor(context, (fold) =>
    implementPlan(context, options, policyOf(fold.state).implementer),
  )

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

/** The implementer's launch plan, launching `client`. */
const implementPlan = (
  context: SessionContext,
  options: ImplementOptions,
  client: EditingClient,
): LaunchPlan<ImplementFailure> => ({
  command: implementCommand(options),
  role: Roles.Implementer,
  provider: client,
  waive: options.waive,
  attest: false,
  observe: () => Effect.succeed(noHandoffFacts),
  snapshot: (session) => takeSnapshot(context, session),
  prepare: ({ session }) => implementPrepared(context, session),
  argv: (brief) =>
    claudeEditingArgv({
      brief,
      settingsFile: claudeSettingsPath(context.settings.stateDir),
    }),
  environment: editingEnvironment(context),
  handoff: (_files, lines) => claudeHandoff(lines),
  decode: (lines) => ({
    client: claudeDecoded(lines),
    findings: Option.none(),
  }),
  afterHandoff: () => Effect.void,
  finishedExtras: noFinishedExtras,
  afterExit: nothingAfterExit,
})

/** The command `options` carry, or one with no flag. */
const implementCommand = (options: ImplementOptions): Implement =>
  Option.getOrElse(Option.fromNullishOr(options.command), () => new Implement())

/** The implementation's brief, round 0 and no consent events. */
const implementPrepared = (context: SessionContext, session: OpenSession) =>
  Effect.gen(function* () {
    const task = yield* recordedTask(context, session)
    const { checkCommands } = context.settings
    const launch = yield* preparedEditingLaunch(context, session)
    const brief = implementBrief({
      task,
      rulings: session.rulings,
      checkCommands,
      ...briefTests(launch),
    })
    return {
      brief,
      round: 0,
      consent: [],
      intentEvents: noIntentEvents,
      admitted: launch.admitted,
    }
  })
