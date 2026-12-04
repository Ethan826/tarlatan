// Shared steps of the ruling tests: a ruling id, a ruling, an overrule and the
// last event of a kind.
// Split from rulings.test.ts; its full header is in
// rulings-add-overrule.test.ts.
import { Array as Arr, Effect, Option } from "effect"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"

export const id = (n: number) => RulingId.make(`R${String(n)}`)

/**
 * Runs `ruling add --text <text>`, superseding ruling `supersedes` if given.
 */
export const ruling = (
  harness: Harness,
  text: string,
  supersedes: Option.Option<number> = Option.none(),
) =>
  addRuling(harness.context, { text, supersedes: Option.map(supersedes, id) })

/** Runs `overrule <findingId> --note <note>`. */
export const overruled = (harness: Harness, findingId: string, note: string) =>
  overrule(harness.context, { findingId, note, reviewOpId: Option.none() })

/** The last event `guard` accepts. */
export const lastWhere = <A extends ProjectEvent>(
  harness: Harness,
  guard: (event: ProjectEvent) => event is A,
) =>
  Effect.flatMap(eventsWhere(harness, guard), (events) =>
    Effect.fromOption(Arr.last(events)),
  )
