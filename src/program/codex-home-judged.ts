// The Codex home as status judges it (dogfood-9 owner ruling 9), without
// creating anything; split from codex-home.ts so `next` can judge one
// reading of the home both as status does and as a Codex reviewer's
// commands do (dogfood-28 ruling 2).
import { Effect, type Result } from "effect"
import type {
  CodexHomeReading,
  CodexHomeRefused,
} from "../domain/codex-home.ts"
import {
  judgeCodexHome,
  loginPresent,
  nothingCreated,
} from "../features/codex-home.ts"
import { readCodexHome } from "../runtime/codex-home.ts"
import type { CodexHomePaths } from "./codex-home.ts"

/** What `status` shows of the Codex home, judged without creating anything. */
export interface CodexHomeJudged {
  /** The home's judgment; refused, with every reason, when it is missing. */
  readonly home: Result.Result<void, CodexHomeRefused>
  /**
   * Whether the reviewer's login file is there, a regular file under a real
   * `codex/`, by `lstat` alone.
   */
  readonly loginPresent: boolean
}

/**
 * The Codex home at `paths` as status shows it (dogfood-9 owner ruling
 * 9): judged as `preparedCodexHome` judges it, without creating anything,
 * so a missing home is refused, and whether the login file is there,
 * found only under a real `codex/`. Never fails.
 */
export const judgedCodexHome = (
  paths: CodexHomePaths,
): Effect.Effect<CodexHomeJudged> =>
  Effect.map(readCodexHome(paths.root), (reading) =>
    codexHomeJudgedOf(paths, reading),
  )

/**
 * {@link judgedCodexHome} over `reading`, a reading of the home at `paths`
 * already made, so one reading can be judged more than one way.
 */
export const codexHomeJudgedOf = (
  paths: CodexHomePaths,
  reading: CodexHomeReading,
): CodexHomeJudged => ({
  home: judgeCodexHome(paths.root, reading, nothingCreated),
  loginPresent: loginPresent(reading.login),
})
