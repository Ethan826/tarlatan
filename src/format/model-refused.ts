// The line a launch prints on stderr, after its result, when Codex ended
// the run because it does not offer the configured model (dogfood-31
// ruling 6): the model, and the fix. No event records it.
import { String } from "effect"

/**
 * The one line naming `model`, the configured `models.codex`, and the fix:
 * set `models.codex` to a model the login offers, and accept the
 * (version, model) pair in `acceptedPins` after vetting it.
 */
export const modelRefusedLine = (model: string): string =>
  String.ReducerConcat.combineAll([
    `tarlatan: Codex does not offer the model "${model}" to this login; `,
    "set models.codex in the configuration to a model the login offers, ",
    "and accept the (version, model) pair in acceptedPins after vetting it.",
  ])
