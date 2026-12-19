import { Effect } from "effect"
import { claudeReviewArgv } from "../domain/profiles.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { clientEnvironment } from "../features/client-environment.ts"
import {
  claudeReviewSettingsPath,
  publishClaudeReviewProfile,
} from "./claude-profile.ts"
import { claudeDecoded, claudeHandoff } from "./client-output.ts"
import { nothingAdmitted } from "./launch-prepared.ts"
import type { SessionContext } from "./session-context.ts"

/** The read-only Claude reviewer shared by session and task reviews. */
export const claudeReviewPieces = (context: {
  readonly capabilities: Pick<SessionContext["capabilities"], "stateFiles">
  readonly settings: Pick<SessionContext["settings"], "stateDir">
}) => ({
  /** Claude has no verified pin/model pair to check. */
  verified: Effect.void,
  /** Publishes the read-only settings for the recorded worktree identity. */
  prepare: (identity: RecordedGitIdentity) =>
    Effect.as(
      publishClaudeReviewProfile(
        context.capabilities.stateFiles,
        context.settings.stateDir,
        identity,
      ),
      nothingAdmitted,
    ),
  /** Starts Claude on the brief using the published review settings. */
  argv: (brief: string) =>
    claudeReviewArgv({
      brief,
      settingsFile: claudeReviewSettingsPath(context.settings.stateDir),
    }),
  /** Claude reviewers use the editing roles' filtered environment. */
  environment: clientEnvironment,
  /** The last decoded result message, as UTF-8 bytes. */
  handoff: claudeHandoff,
  /** Stream facts used to classify the reviewer's outcome. */
  decoded: claudeDecoded,
})
