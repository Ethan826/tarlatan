// The Codex model the configuration chooses (dogfood-31 rulings 1 to 3):
// `models.codex`, absent meaning the model both verified profiles run, and
// the rule a model name must meet, which `models.codex` and an
// `acceptedPins` entry's `model` share. One model serves the review and
// the editing profile, as one pin does; each profile's trust is judged
// against its own verified (version, model) pair (Features'
// codex-pin.ts).
import { Option, Schema } from "effect"
import { Clients } from "./clients.ts"
import { verifiedReviewProfile } from "./profiles.ts"

/**
 * The model each client runs, as the configuration names it: Codex's
 * alone (dogfood-31 ruling 1). Claude's model is fixed (`claudeModel`) for
 * every Claude launch, editing and review alike.
 */
export type ClientModels = Readonly<Record<typeof Clients.Codex, string>>

/**
 * A model name (dogfood-31 ruling 1): 1 to 100 characters of ASCII
 * letters, digits, `.`, `-` and `_`, the first a letter or digit, so it is
 * passed to `-m` as one argument and never read as an option. Every model
 * name so far fits.
 */
export const CodexModel = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/),
)

/**
 * The model of an absent `models.codex` and of an `acceptedPins` entry
 * with no `model`: the one both verified profiles run, `gpt-6.2-sol`, so
 * every configuration written before dogfood-31 reads as before.
 */
export const defaultCodexModel: string = verifiedReviewProfile.model

/** The models of a configuration that names none. */
export const defaultClientModels: ClientModels = {
  [Clients.Codex]: defaultCodexModel,
}

/**
 * The model an entry accepts its version with: its own `model`, or
 * `verifiedModel` when it names none (dogfood-31 ruling 2), so an entry
 * written before dogfood-31 accepts its version with the verified model
 * only.
 */
export const entryModel = (
  entry: { readonly model?: string },
  verifiedModel: string,
): string =>
  Option.getOrElse(Option.fromUndefinedOr(entry.model), () => verifiedModel)
