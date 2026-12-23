// A Codex editor's own checks as `next` judges them (Codex editing
// design, "The pin"), from what `status` read; split from next-checks.ts.
// They are added to a line only where the command's log phase passes,
// since a command its log phase refuses stops there with that phase's
// reasons alone, before it checks its editor (dogfood-27 owner ruling R9;
// correction 6, F2 of review mxezsfjl-askovh).
import { Array as Arr, Result, Schema } from "effect"
import { Clients } from "../domain/clients.ts"
import { PinUnverified } from "../domain/profiles.ts"
import { Correct, Implement, type SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import { editingChoiceOf } from "../features/command-rules-gate.ts"
import { codexEditorRefusals } from "../features/next-editor.ts"
import type { CodexHomeJudged } from "./codex-home.ts"
import { logPhaseRefuses, type Observed } from "./next-checks.ts"
import type { StatusReport } from "./status-report.ts"

/**
 * The refusal tags of `command`'s own checks outside the rules: for an
 * `implement` or `correct` whose editor in `observed.state` is Codex, the
 * editing pin's trust as `status` reported it (verified or accepted
 * passes; dogfood-29), whether a test command of
 * `testCommands` names `writablePaths` (D5; review finding R3 of
 * 2026-12-08), and the Codex home and login as `codexHome` judged them;
 * none for any other command or editor, and none where the command's log
 * phase refuses it (`logPhaseRefuses`; see the module comment).
 */
export const editorRefusalsFor =
  (
    observed: Observed,
    codexHome: CodexHomeJudged,
    testCommands: ReadonlyArray<ConfiguredTestCommand>,
  ) =>
  (command: SessionCommand): ReadonlyArray<string> =>
    logPhaseRefuses(command, observed)
      ? Arr.empty()
      : editorRefusalsOf(
          observed.state,
          observed.status.report,
          codexHome,
          testCommands,
        )(command)

/**
 * The refusal tags of `command`'s own editor checks, as
 * {@link editorRefusalsFor} gives them where the log phase passes.
 */
const editorRefusalsOf =
  (
    state: SessionState,
    report: StatusReport,
    codexHome: CodexHomeJudged,
    testCommands: ReadonlyArray<ConfiguredTestCommand>,
  ) =>
  (command: SessionCommand): ReadonlyArray<string> =>
    Schema.is(Implement)(command) || Schema.is(Correct)(command)
      ? editingChoiceOf(command, state).chosen === Clients.Codex
        ? codexEditorRefusals({
            pinVerified: pinTrusted(report),
            writablePaths: Arr.some(testCommands, namesWritablePaths),
            homeUsable: Result.isSuccess(codexHome.home),
            loginPresent: codexHome.loginPresent,
          })
        : Arr.empty()
      : Arr.empty()

/**
 * Whether the editing profile's pin, as `status` reported it, is verified
 * or accepted by the owner: judged by its trust, not by `matches`, as
 * `codexEditor.verified` judges it (dogfood-29 ruling 4).
 */
const pinTrusted = (report: StatusReport): boolean =>
  !Schema.is(PinUnverified)(report.editingProfile.trust)

/** Whether `command` names any `writablePaths`. */
const namesWritablePaths = (command: ConfiguredTestCommand): boolean =>
  Arr.isReadonlyArrayNonEmpty(command.writablePaths)
