// The corrector's brief (correct.ts), apart so the corrector's plan stays
// within its length: from the recorded task, the session's rulings, the
// owner's findings, the prior handoff and the changes logged since the
// review, and, after a review its reviewer stopped, the reviewer's reason
// (dogfood-34 ruling 8).
import { Effect } from "effect"
import type { Client } from "../domain/clients.ts"
import { correctBrief } from "../format/brief.ts"
import { briefWithin } from "./change-patches.ts"
import { briefTreesOf, type CorrectionInputs } from "./correct-consent.ts"
import { handoffTextOf } from "./handoff-facts.ts"
import { recordedTask } from "./implement.ts"
import type { PrepareInput } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"
import { stoppedBriefInput } from "./stopped-review-observed.ts"
import { briefTests } from "./test-launch-admitted.ts"

/** The editor a correction launches and the launch its brief describes. */
export interface CorrectionEditing {
  readonly launch: Parameters<typeof briefTests>[0]
  readonly client: Client
}

/**
 * The corrector's brief from the recorded task, the session's rulings,
 * `inputs` and the prior handoff, bounded to one argument's limit with the
 * largest patches as pointers as far as needed; `BriefTooLarge` when it
 * does not fit with every patch a pointer (finding F1 of review
 * mxdl9zjt-ac9eg2). After a review its reviewer stopped with findings, the
 * brief also gives the reviewer's reason, from the fact the rules judged.
 */
export const correctionBriefOf = (
  context: SessionContext,
  input: PrepareInput,
  inputs: CorrectionInputs,
  editing: CorrectionEditing,
) =>
  Effect.gen(function* () {
    const task = yield* recordedTask(context, input.session)
    const priorHandoff = yield* handoffTextOf(
      context,
      input.session,
      inputs.edit.intent.opId,
    )
    return yield* briefWithin(inputs.logged, (loggedChanges) =>
      correctBrief({
        task,
        rulings: input.session.rulings,
        findingsFile: inputs.findings.text,
        priorHandoff,
        ...briefTreesOf(inputs),
        loggedChanges,
        ...editorInputs(context, editing, input.stoppedReview),
      }),
    )
  })

/**
 * What the brief takes from the configuration, the editor's launch and the
 * rules' facts: the check commands, the client, the test commands and,
 * after a stopped review, its reason.
 */
const editorInputs = (
  context: SessionContext,
  editing: CorrectionEditing,
  stopped: PrepareInput["stoppedReview"],
) => ({
  checkCommands: context.settings.checkCommands,
  client: editing.client,
  ...briefTests(editing.launch),
  ...stoppedBriefInput(stopped),
})
