// Lines a launch prints on stderr after its result (dogfood-31 ruling 6):
// a launch returns its result, which the CLI prints on stdout once the
// command is done, so a line that must follow the result is held until
// then. `linesAfterResult` holds them for the run it wraps and prints
// them, in order, once that run has ended, its result printed; outside
// it, as in a test that runs a command directly, a line is printed at
// once. Today the only such line is a refused model's.
import { Array as Arr, Console, Context, Effect, Ref } from "effect"
import { Clients } from "../domain/clients.ts"
import type { ClientModels } from "../domain/codex-model.ts"
import type {
  AttemptExit,
  ClaudeDecoded,
  CodexDecoded,
} from "../features/step-outcome.ts"
import { modelRefused } from "../features/model-refused.ts"
import { modelRefusedLine } from "../format/model-refused.ts"

/** Where a line printed after the result goes. */
export interface AfterResultLines {
  /** Adds `line`, printed on stderr after the command's result. */
  readonly add: (line: string) => Effect.Effect<void>
}

/** A sink that prints each line on stderr at once. */
const printedAtOnce: AfterResultLines = {
  add: (line) => Console.error(line),
}

/**
 * The sink of lines printed after the result: by default each is printed
 * on stderr at once; {@link linesAfterResult} provides one that holds them
 * until its run has ended.
 */
export const AfterResult = Context.Reference<AfterResultLines>(
  "tarlatan/program/AfterResult",
  { defaultValue: () => printedAtOnce },
)

/**
 * `run` with the lines it adds to {@link AfterResult} held, then printed
 * on stderr, in order, once `run` has ended, however it ended. The CLI
 * wraps the command and its printing in it, so each line follows the
 * result on stdout (or the failure on stderr).
 */
export const linesAfterResult = <A, E, R>(run: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Ref.make<ReadonlyArray<string>>(Arr.empty()), (held) =>
    Effect.ensuring(
      Effect.provideService(run, AfterResult, heldIn(held)),
      Effect.flatMap(Ref.get(held), printedInOrder),
    ),
  )

/**
 * After a launch: when Codex ended the run because it does not offer the
 * model (Features' `modelRefused`), the line naming the configured
 * `models.codex` of `settings` and the fix goes to {@link AfterResult};
 * otherwise nothing. The outcome is not changed.
 */
export const modelRefusedNotice = (
  settings: { readonly models: ClientModels },
  client: ClaudeDecoded | CodexDecoded,
  exit: AttemptExit,
) =>
  Effect.flatMap(AfterResult, (after) =>
    Effect.when(
      after.add(modelRefusedLine(settings.models[Clients.Codex])),
      Effect.succeed(modelRefused(client, exit)),
    ),
  )

/** A sink that holds each line in `held`. */
const heldIn = (held: Ref.Ref<ReadonlyArray<string>>): AfterResultLines => ({
  add: (line) => Ref.update(held, Arr.append(line)),
})

/** Prints `lines` on stderr, in order. */
const printedInOrder = (lines: ReadonlyArray<string>) =>
  Effect.forEach(lines, (line) => Console.error(line), { discard: true })
