// `next`'s judgment of a Codex editing step by the editor's own checks
// (Codex editing design, "The pin"): the rules judge the client's pin and
// holds; a Codex editor also needs a verified or owner-accepted editing
// pin (dogfood-29) and a
// usable Codex home with its login and no test command that names
// `writablePaths`, which `implement` and `correct` check
// outside the rules. Program names the failed checks by their refusal
// tags, and a line with any is refused with them after the rules' own.
import { Array as Arr, Schema } from "effect"
import {
  JudgedCommand,
  type NextLine,
  NextRefused,
  type NextVerdict,
} from "../domain/next.ts"
import type { SessionCommand } from "../domain/session.ts"

/**
 * `lines` with each judged command's verdict joined to the tags
 * `refusalsOf` gives for its command; a line with none, or with no
 * judged command, stays as it is.
 */
export const withEditorRefusals = (
  lines: ReadonlyArray<NextLine>,
  refusalsOf: (command: SessionCommand) => ReadonlyArray<string>,
): ReadonlyArray<NextLine> =>
  Arr.map(lines, (line) =>
    Schema.is(JudgedCommand)(line)
      ? new JudgedCommand({
          command: line.command,
          verdict: withRefusals(line.verdict, refusalsOf(line.command)),
          scheduled: line.scheduled,
          editor: line.editor,
        })
      : line,
  )

/**
 * `verdict` refused with `extra` after any refusals it has; `verdict`
 * itself when `extra` is empty.
 */
export const withRefusals = (
  verdict: NextVerdict,
  extra: ReadonlyArray<string>,
): NextVerdict =>
  Arr.match(extra, {
    onEmpty: () => verdict,
    onNonEmpty: (tags) =>
      new NextRefused({
        refusals: Schema.is(NextRefused)(verdict)
          ? Arr.appendAll(verdict.refusals, tags)
          : tags,
      }),
  })

/** What `next` read of a Codex editor's own checks. */
export interface CodexEditorReading {
  /**
   * Whether the configured Codex pin passes the editing profile's check:
   * the verified editing version or one the owner accepted in
   * `acceptedPins` (dogfood-29).
   */
  readonly pinVerified: boolean
  /**
   * Whether a configured test command names `writablePaths`, which a Codex
   * editor refuses (D5).
   */
  readonly writablePaths: boolean
  /** Whether the Codex home passed its judgment. */
  readonly homeUsable: boolean
  /** Whether the login file is there. */
  readonly loginPresent: boolean
}

/**
 * The refusal tags of a Codex editing step from `reading`, in the order
 * the command meets them: `CodexPinUnverified` (before the rules), then
 * `WritablePathsNeedClaude` (review finding R3 of 2026-12-08), then
 * `CodexHomeRefused`, else `CodexLoginMissing` (its preparation).
 */
export const codexEditorRefusals = (
  reading: CodexEditorReading,
): ReadonlyArray<string> => [
  ...(reading.pinVerified ? Arr.empty() : ["CodexPinUnverified"]),
  ...(reading.writablePaths ? ["WritablePathsNeedClaude"] : Arr.empty()),
  ...(reading.homeUsable
    ? reading.loginPresent
      ? Arr.empty()
      : ["CodexLoginMissing"]
    : ["CodexHomeRefused"]),
]
