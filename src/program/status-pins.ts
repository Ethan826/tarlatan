// The status report's pin checks (decision P4; Codex editing slice 2),
// apart from status-fields.ts so that module stays within its length:
// only a client with a pin configured is checked (client-pins.ts).
import { Array as Arr, Effect, Option, Record } from "effect"
import { pinOf } from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { pinReading } from "./command-start.ts"
import type { StatusContext } from "./status-context.ts"
import type { PinsMatch } from "./status-report.ts"

/**
 * Each pinned client's pin check; a client with no pin configured is left
 * out and its version is not read, so a Codex-only configuration shows no
 * Claude line and starts no `claude` (client-pins.ts).
 */
export const pinsMatchOf = (context: StatusContext) =>
  Effect.map(
    Effect.forEach(
      Arr.filter(Record.values(Clients), (client) =>
        Option.isSome(pinOf(context.settings.pins, client)),
      ),
      (client) =>
        Effect.map(
          pinReading(context, client),
          (matches) => [client, matches] as const,
        ),
    ),
    (entries): PinsMatch => Record.fromEntries(entries),
  )
