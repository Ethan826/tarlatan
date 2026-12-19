// The configuration's `pins` key (decision P4) and the check that every
// client in use has one (coordinator ruling of 2026-12-07, Codex editing
// slice 2; client-pins.ts), apart from tarlatan-config.ts so the decoder
// of the file stays within its length.
import { Option, Result, Schema } from "effect"
import {
  type ClientInUse,
  type ClientPins,
  unpinnedInUse,
} from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import type { TaskReviewSetting } from "../domain/task-rulings.ts"
import type { SourcedPolicy } from "../domain/policy-sources.ts"
import { ConfigUndecodable } from "./config-paths.ts"

/**
 * A client version pin: the client's `--version` output, trimmed (decision P4).
 */
const Pin = Schema.String.check(Schema.isNonEmpty())

/**
 * The pins as written: each client's optional, since only a client some
 * role uses needs one (client-pins.ts).
 */
export const Pins = Schema.Struct({
  [Clients.Claude]: Schema.optionalKey(Pin),
  [Clients.Codex]: Schema.optionalKey(Pin),
})

/** What the pin check reads of a decoded configuration. */
export interface PinnedConfig {
  readonly clients: SourcedPolicy
  readonly pins: ClientPins
  readonly taskReview: TaskReviewSetting
}

/**
 * The configuration when every client in use has a pin; otherwise the
 * refusal naming the first role whose client has none,
 * `pins: no pin for <client>, which <role> uses`.
 */
export const withPinsInUse = <Config extends PinnedConfig>(
  config: Config,
): Result.Result<Config, ConfigUndecodable> =>
  Option.match(
    unpinnedInUse(config.clients.policy, config.pins, config.taskReview.client),
    {
      onNone: () => Result.succeed(config),
      onSome: (used) => Result.fail(unpinned(used)),
    },
  )

/** The refusal of a configuration with no pin for `used`'s client. */
const unpinned = (used: ClientInUse) =>
  new ConfigUndecodable({
    reason: `pins: no pin for ${used.client}, which ${used.role} uses`,
  })
