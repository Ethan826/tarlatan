// Batch I's departure event of an editing launch (Codex editing design,
// "Lifting the refusal"): when `implement`'s or `correct`'s `--client`
// departs from the session's recorded editor, a `ClientChosen` with the
// owner's reason comes first, as a review's does (dogfood-23 owner ruling
// 17), its choices with no scope; a launch that follows the policy records
// none.
import { Array as Arr, Option } from "effect"
import { ClientChosen } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import type { Correct, Implement } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type EditingChoice,
  editorChoice,
} from "../features/command-rules-gate.ts"
import type { IntentEvents } from "./launch-plan.ts"

/**
 * Batch I's events around the editing attempt `opId`: the departure first
 * when `choice` departs (with the command's reason), nothing after the
 * intent.
 */
export const editingIntentEvents =
  (session: OpenSession, command: Implement | Correct, choice: EditingChoice) =>
  (opId: OpId): IntentEvents => ({
    first: Option.toArray(
      Option.map(
        departedReason(command, choice),
        (reason) =>
          new ClientChosen({
            sessionId: session.opened.sessionId,
            opId,
            scheduled: editorChoice(choice.scheduled),
            chosen: editorChoice(choice.chosen),
            reason,
          }),
      ),
    ),
    afterIntent: Arr.empty(),
  })

/** The command's reason when `choice` departs; none when it follows. */
const departedReason = (
  command: Implement | Correct,
  choice: EditingChoice,
): Option.Option<string> =>
  choice.chosen === choice.scheduled ? Option.none() : command.reason
