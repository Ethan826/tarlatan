// What `implement` and `correct` share of an editing launch's plan (Codex
// editing design, "Lifting the refusal"): the command, the editor the flags
// choose over the session's policy, its pieces, and the start tree the
// preparation reads, which is the snapshot step 2 took.
import { Effect, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import type { Correct, Implement } from "../domain/session.ts"
import type { EditingChoice } from "../features/command-rules-gate.ts"
import type { SnapshotCheck } from "../features/command-checks.ts"
import type { Editor } from "./editor-clients.ts"
import type { StdoutLine } from "../domain/process.ts"
import { workIncompleteReason } from "../format/review-incomplete.ts"
import {
  type LaunchPlan,
  noFinishedExtras,
  type PrepareInput,
} from "./launch-plan.ts"

/** An editing launch's command, its choice of editor and that editor. */
export interface EditingPlan {
  readonly command: Implement | Correct
  readonly choice: EditingChoice
  readonly editor: Editor
}

/** The steps of a plan that {@link editorRun} gives. */
export type EditorRun = Pick<
  LaunchPlan<never>,
  | "argv"
  | "environment"
  | "handoff"
  | "decode"
  | "afterHandoff"
  | "finishedExtras"
  | "afterExit"
>

/**
 * The start tree: the snapshot step 2 took, which batch I keeps as the
 * start. Fails with `NoSuchElementError` only when no snapshot was taken,
 * which the protocol never allows before `prepare`.
 */
export const startTreeOf = (input: PrepareInput) =>
  Effect.fromOption(
    Option.map(input.snapshot, (taken: SnapshotCheck): Revision => taken.tree),
  )

/**
 * The plan's client run, handoff and steps after the exit for `editor`:
 * its argv, environment, handoff and decoding, including the transient
 * incomplete-work fact from the final message (dogfood-45). No findings,
 * no extra events, and its events after the exit (a Codex editor's rollout).
 */
export const editorRun = (editor: Editor): EditorRun => ({
  argv: editor.argv,
  environment: editor.environment,
  handoff: editor.handoff,
  decode: (
    lines: ReadonlyArray<StdoutLine>,
    handoff: Option.Option<string>,
  ) => ({
    client: editor.decoded(lines),
    findings: Option.none(),
    workIncomplete: Option.isSome(
      Option.flatMap(handoff, workIncompleteReason),
    ),
  }),
  afterHandoff: () => Effect.void,
  finishedExtras: noFinishedExtras,
  afterExit: editor.afterExit,
})
