// Publishing Claude's editing profile (batch review B03; owner ruling of
// 2026-11-20): the settings file Format renders from the fixed template
// for the session's recorded git identity (the worktree, its git
// directory and the common git directory, whose writes the sandbox denies;
// owner ruling of 2026-11-23) and the configured check commands
// (dogfood-3b), published atomically at one path in the state directory.
// `implement` and `correct` publish it in their prepare step, after the
// rules allow the command and before admission, and launch Claude with
// `--settings` naming that path, so the client reads the bytes just
// published. Whatever was at the path before, such as a file the owner or
// a client left there, is replaced.
import { Effect } from "effect"
import type { RecordedGitIdentity } from "../domain/session.ts"
import {
  type CheckCommandRefused,
  claudeEditingSettings,
  type ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import { claudeReviewSettings } from "../format/claude-review-settings.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { utf8Bytes } from "./client-output.ts"

/**
 * Publishes the profile for the session's recorded git identity
 * `identity`, which `SessionOpened` records, allowing the configured
 * `checkCommands`; fails without publishing on an unsafe path or a
 * refused check command.
 */
export type PublishClaudeProfile = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
) => Effect.Effect<
  void,
  ProfilePathUnsafe | CheckCommandRefused | StateFileFailed
>

/** Where the profile is published in the state directory `stateDir`. */
export const claudeSettingsPath = (stateDir: string): string =>
  `${stateDir}/claude-settings.json`

/**
 * Where the Claude reviewer's settings are published in the state
 * directory `stateDir` (dogfood-23 owner ruling 8).
 */
export const claudeReviewSettingsPath = (stateDir: string): string =>
  `${stateDir}/claude-review-settings.json`

/**
 * Publishes the Claude reviewer's read-only settings for the session's
 * recorded git identity `identity` at {@link claudeReviewSettingsPath},
 * replacing whatever was there, as the editing profile is published; fails
 * without publishing on an unsafe path. A Claude review runs it in its
 * prepare step, after the rules allow the review and before admission.
 */
export const publishClaudeReviewProfile = (
  files: Pick<StateFiles, "publish">,
  stateDir: string,
  identity: RecordedGitIdentity,
) =>
  Effect.gen(function* () {
    const text = yield* Effect.fromResult(claudeReviewSettings(identity))
    yield* files.publish(
      claudeReviewSettingsPath(stateDir),
      yield* utf8Bytes(text),
    )
  })

/**
 * The production {@link PublishClaudeProfile}: renders the template for
 * the recorded identity and the check commands and publishes it with
 * `files` at {@link claudeSettingsPath}.
 */
export const publishClaudeProfileWith =
  (files: StateFiles, stateDir: string): PublishClaudeProfile =>
  (identity, checkCommands) =>
    Effect.gen(function* () {
      const text = yield* Effect.fromResult(
        claudeEditingSettings(identity, checkCommands),
      )
      yield* files.publish(claudeSettingsPath(stateDir), yield* utf8Bytes(text))
    })
