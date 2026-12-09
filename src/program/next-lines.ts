// `next`'s judged lines (dogfood-28 ruling 1): each candidate judged as
// its command decides, the first step that refuses deciding with its
// reasons alone, in the command's order. The rules on the checks each
// command's first check builds (`checksFor`, its log phase first); the
// Codex reviewer's pin before them and its home and login after them
// (next-line-steps.ts); a Codex editor's own refusals after the rules'
// (next-editor-checks.ts; its order is the v0.4 design's, inventory #2 to
// #4); and close's HEAD once its first check passes (next-close-head.ts).
// Split from next.ts.
import { Effect, Option } from "effect"
import type { NextLine } from "../domain/next.ts"
import type { SessionCommand } from "../domain/session.ts"
import { judgedLines, nextCandidates } from "../features/next.ts"
import { withEditorRefusals } from "../features/next-editor.ts"
import { withSteps } from "../features/next-phases.ts"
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
  const stepped = withSteps(
    judgedLines(candidates, observed.state, checksOf),
    lineStepsFor({
      observed,
      pins: status.settings.pins,
      acceptedPins: status.settings.acceptedPins,
      models: status.settings.models,
      reviewerHome: reads.reviewerHome,
    }),
  )
  const edited = withEditorRefusals(
    stepped,
    editorRefusalsFor(observed, reads.codexHome, status.settings.testCommands),
  )
  return withCloseHead(edited, {
    state: observed.state,
    checksOf,
    readHead: status.capabilities.readSessionHead,
  })
}
