// `next`'s judged lines (dogfood-28 ruling 1): each candidate judged as
// its command decides, the first step that refuses deciding with its
// reasons alone, in the command's order. The rules on the checks each
// command's first check builds (`checksFor`, its log phase first); the
// Codex reviewer's pin before them and its home and login after them
// (next-line-steps.ts); a Codex editor's own refusals after the rules'
// (next-editor-checks.ts; its order is the v0.4 design's, inventory #2 to
// #4), except on a line whose step before the rules refuses, which that
// step decides alone, as the command stops there (`correct`'s failed read
// of a stopped review's handoff precedes its editor's pin; F1 of review
// mxgw1knp-etwsmu); and close's HEAD once its first check passes
// (next-close-head.ts). Split from next.ts.
import { Array as Arr, Effect, Option } from "effect"
import type { NextLine } from "../domain/next.ts"
import type { SessionCommand } from "../domain/session.ts"
import { judgedLines, nextCandidates } from "../features/next.ts"
import { withEditorRefusals } from "../features/next-editor.ts"
import { type LineSteps, withSteps } from "../features/next-phases.ts"
import type { CodexHomeJudged } from "./codex-home.ts"
import { checksFor, type Observed } from "./next-checks.ts"
import { withCloseHead } from "./next-close-head.ts"
import { editorRefusalsFor } from "./next-editor-checks.ts"
import { lineStepsFor } from "./next-line-steps.ts"
import type { StatusContext } from "./status-context.ts"

/** What `next` judges its lines with, besides `status`'s context. */
export interface LineReads {
  /** What `status` and the integrity reads observed. */
  readonly observed: Observed
  /** The Codex home as `status` judges it, for a Codex editor's line. */
  readonly codexHome: CodexHomeJudged
  /**
   * Judges the Codex reviewer's home and login step over the same reading
   * (`reviewerHomeRefusals`), for a Codex review's and the task review's
   * lines; called only on a line that reaches that step, its pin, hold and
   * rules passed (F1 of correction 3).
   */
  readonly reviewerHome: () => ReadonlyArray<string>
}

/** A Codex editor's own refusals over `status`'s settings and `reads`. */
const editorRefusalsOf = (status: StatusContext, reads: LineReads) =>
  editorRefusalsFor(
    reads.observed,
    reads.codexHome,
    status.settings.testCommands,
  )

/**
 * The editor's refusals `editorOf` gives for a command, or none where the
 * step `stepsOf` gives before its rules refuses: that step decides alone
 * (F1 of review mxgw1knp-etwsmu).
 */
const afterBeforeSteps =
  (
    stepsOf: (command: SessionCommand) => LineSteps,
    editorOf: (command: SessionCommand) => ReadonlyArray<string>,
  ) =>
  (command: SessionCommand): ReadonlyArray<string> =>
    Arr.isReadonlyArrayNonEmpty(stepsOf(command).before)
      ? Arr.empty()
      : editorOf(command)

/**
 * `next`'s judged lines over `status`'s context and `reads` (see the
 * module comment). Reads close's HEAD at most once, and only where close's
 * first check passes.
 */
export const judgedLinesOf = (
  status: StatusContext,
  reads: LineReads,
): Effect.Effect<ReadonlyArray<NextLine>> => {
  const { observed } = reads
  const checksOf = (command: SessionCommand) => checksFor(command, observed)
  const candidates = nextCandidates(
    observed.state,
    Option.map(observed.status.awaitedReview, (review) => review.opId),
  )
  const stepsOf = lineStepsFor({
    observed,
    pins: status.settings.pins,
    acceptedPins: status.settings.acceptedPins,
    models: status.settings.models,
    reviewerHome: reads.reviewerHome,
  })
  const edited = withEditorRefusals(
    withSteps(judgedLines(candidates, observed.state, checksOf), stepsOf),
    afterBeforeSteps(stepsOf, editorRefusalsOf(status, reads)),
  )
  return withCloseHead(edited, {
    state: observed.state,
    checksOf,
    readHead: status.capabilities.readSessionHead,
  })
}
