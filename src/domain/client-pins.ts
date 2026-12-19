// The client version pins (decision P4) and which of them a configuration
// must name (coordinator ruling of 2026-12-07, Codex editing slice 2): a
// pin is required only for a client some role uses, so a Codex-only
// configuration names no Claude pin, and a configuration that uses Claude
// still names Claude's. Task review uses its configured client.
import { Array as Arr, Option, Schema } from "effect"
import type { ClientPolicy } from "./client-policy.ts"
import { Client, Clients } from "./clients.ts"
import type { ClientModels } from "./codex-model.ts"

/**
 * Each client's pinned `--version` output, trimmed (decision P4); a client
 * no role uses may have none.
 */
export type ClientPins = Readonly<Partial<Record<Client, string>>>

/**
 * A Codex version the owner accepted (dogfood-29 ruling 1): `version`
 * exactly as `codex --version` prints it, and `note`, why, which names the
 * probe record the owner keeps (ruling 7). Only Codex has a verified
 * version to depart from, so no entry names Claude. `model`, when present,
 * is the model the version is accepted with (dogfood-31 ruling 2); an
 * entry without it accepts its version with the verified model only
 * (`entryModel`). The key is optional, not an `Option`, because the entry
 * mirrors the configuration's own entry, which omits it.
 */
export interface AcceptedPin {
  readonly client: typeof Clients.Codex
  readonly version: string
  readonly note: string
  readonly model?: string
}

/**
 * What a Codex pin's trust is judged from (dogfood-29 ruling 4;
 * dogfood-31 ruling 2): the configured pins, the owner's accepted
 * versions, empty when the configuration names none, and the configured
 * models, the verified model when it names none.
 */
export interface CodexPinSettings {
  readonly pins: ClientPins
  readonly acceptedPins: ReadonlyArray<AcceptedPin>
  readonly models: ClientModels
}

/**
 * A profile's verified Codex version and model (dogfood-31 ruling 2), as
 * `verifiedReviewProfile` and `verifiedEditingProfile` hold them: the pair
 * a configured (pin, model) is verified when it equals.
 */
export interface VerifiedCodexPair {
  readonly codexVersion: string
  readonly model: string
}

/** One role and the client that fills it, as a refusal names them. */
export interface ClientInUse {
  /** The role as a reason names it, such as `the implementer`. */
  readonly role: string
  readonly client: Client
}

/**
 * The pinned version of `client` in `pins`; none when the configuration
 * names no pin for it.
 */
export const pinOf = (
  pins: ClientPins,
  client: Client,
): Option.Option<string> => Option.fromNullishOr(pins[client])

/**
 * Every role of `policy` with its client, in the order a refusal names
 * the first: the implementer, the corrector, the first, between and gate
 * reviewers, then the configured task reviewer.
 */
export const clientsInUse = (
  policy: ClientPolicy,
  taskReviewer: Client,
): ReadonlyArray<ClientInUse> => [
  { role: "the implementer", client: policy.implementer },
  { role: "the corrector", client: policy.corrector },
  { role: "the first reviewer", client: policy.review.first },
  { role: "the between reviewer", client: policy.review.between },
  { role: "the gate reviewer", client: policy.review.gate },
  { role: "the task reviewer", client: taskReviewer },
]

/**
 * The first role of `policy` whose client has no pin in `pins`, in the
 * order of {@link clientsInUse}; none when every client in use is pinned.
 */
export const unpinnedInUse = (
  policy: ClientPolicy,
  pins: ClientPins,
  taskReviewer: Client,
): Option.Option<ClientInUse> =>
  Arr.findFirst(clientsInUse(policy, taskReviewer), (used) =>
    Option.isNone(pinOf(pins, used.client)),
  )

const clientUnpinnedClass = Schema.TaggedError<ClientUnpinned>()

/**
 * `session open` refused: the policy its flags resolve, over the
 * configuration's, gives `role` to `client`, for which the configuration
 * names no pin (review finding R2 of 2026-12-08). The task copy was not
 * published, no snapshot was kept and nothing was appended.
 */
export class ClientUnpinned extends clientUnpinnedClass("ClientUnpinned", {
  role: Schema.String,
  client: Client,
}) {}
