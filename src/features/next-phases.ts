// `next`'s verdict in the command's order (dogfood-28 ruling 1): the
// first step that refuses decides, and its reasons alone are shown. The
// rules' verdict is one step; a command's own checks around it are the
// others: before the rules, the Codex reviewer's pin (`review` with Codex
// as its client, `task review`); after them, its home and login, judged as
// `codexReviewer.prepare` and `requireLogin` judge them, a directory the
// command would create presumed (preparation, ruling 5). Program observes
// each and names a refusing step by its refusal tags.
import { Array as Arr, Match, Result, Schema } from "effect"
import type { CodexPinSettings } from "../domain/client-pins.ts"
import type { CodexHomeReading } from "../domain/codex-home.ts"
import {
  JudgedCommand,
  type NextLine,
  NextRefused,
  type NextVerdict,
} from "../domain/next.ts"
import type { SessionCommand } from "../domain/session.ts"
import {
  judgeCodexHomeBeforeLogin,
  loginPresent,
  requireTrustedReviewPin,
} from "./codex-home.ts"

/**
 * The refusal tags of a command's own steps around its rules, as Program
 * observed them for `next`: `before`, of the step the command takes before
 * its rules, and `after`, which judges the step it takes once they allow
 * it, called only then (F1 of correction 3); each empty when that step
 * passes or the command takes none.
 */
export interface LineSteps {
  /** The tags of the step before the rules; empty when it passes. */
  readonly before: ReadonlyArray<string>
  /**
   * Judges the step after the rules: its tags, empty when it passes.
   * Called only on a line whose earlier steps and rules allow it.
   */
  readonly after: () => ReadonlyArray<string>
}

/** No step of the command's own around its rules. */
export const noSteps: LineSteps = {
  before: Arr.empty(),
  after: () => Arr.empty(),
}

/**
 * `rules`, the rules' verdict, in the command's order with `steps`: the
 * step before alone when it refuses; else `rules` when they refuse; else
 * the step after alone when it refuses, judged only now; else `rules`, an
 * allowance with `--waive` kept.
 */
export const inCommandOrder = (
  rules: NextVerdict,
  steps: LineSteps,
): NextVerdict =>
  Arr.match(steps.before, {
    onNonEmpty: (tags) => new NextRefused({ refusals: tags }),
    onEmpty: () =>
      Match.valueTags(rules, {
        NextRefused: (refused): NextVerdict => refused,
        NextAllowed: () => afterRules(rules, steps.after),
        NextAllowedWithWaive: () => afterRules(rules, steps.after),
      }),
  })

/**
 * `lines` with each judged command's verdict put in its command's order
 * with the steps `stepsOf` gives for it ({@link inCommandOrder}); a line
 * with no judged command stays as it is.
 */
export const withSteps = (
  lines: ReadonlyArray<NextLine>,
  stepsOf: (command: SessionCommand) => LineSteps,
): ReadonlyArray<NextLine> =>
  Arr.map(lines, (line) =>
    Schema.is(JudgedCommand)(line)
      ? new JudgedCommand({
          command: line.command,
          verdict: inCommandOrder(line.verdict, stepsOf(line.command)),
          scheduled: line.scheduled,
          editor: line.editor,
        })
      : line,
  )

/**
 * The Codex reviewer's pin step (dogfood-28 rulings 2 and 3):
 * `CodexPinUnverified` unless the Codex pin in `settings` is verified for
 * the review profile or accepted by the owner (`requireTrustedReviewPin`,
 * which `codexReviewer.verified` and the task review run; dogfood-29
 * ruling 4).
 */
export const reviewerPinRefusals = (
  settings: CodexPinSettings,
): ReadonlyArray<string> =>
  Result.match(requireTrustedReviewPin(settings), {
    onFailure: () => ["CodexPinUnverified"],
    onSuccess: () => Arr.empty(),
  })

/**
 * The Codex reviewer's home and login step over `reading` of the Codex
 * home at `root` (dogfood-28 rulings 2 and 3): `CodexHomeRefused` for an
 * unsafe entry that already exists, else `CodexLoginMissing` unless the
 * login is there; none otherwise. A missing `codex-home`, `home/` or
 * `codex/` is not a reason: `review` creates it (presumed, ruling 5) and
 * `task review` passes it (`judgeCodexHomeBeforeLogin`), and a login is
 * found only under a real `codex/`, so both commands come to the same
 * verdict on one reading. Status's own judgment refuses an absent
 * directory; this one does not.
 */
export const reviewerHomeRefusals = (
  root: string,
  reading: CodexHomeReading,
): ReadonlyArray<string> =>
  Result.match(judgeCodexHomeBeforeLogin(root, reading), {
    onFailure: () => ["CodexHomeRefused"],
    onSuccess: () =>
      loginPresent(reading.login) ? Arr.empty() : ["CodexLoginMissing"],
  })

/**
 * `rules`, which allow, or the step after alone when it refuses; `after`
 * is judged here, once the rules allow.
 */
const afterRules = (
  rules: NextVerdict,
  after: () => ReadonlyArray<string>,
): NextVerdict =>
  Arr.match(after(), {
    onEmpty: () => rules,
    onNonEmpty: (tags) => new NextRefused({ refusals: tags }),
  })
