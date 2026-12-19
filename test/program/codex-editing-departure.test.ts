// Departures to and from a Codex editor through Program (Codex editing
// design, "Lifting the refusal"): under the default policy, `implement
// --client codex --reason <text>` launches Codex and records `ClientChosen`
// first in batch I, Claude scheduled, Codex chosen, no scope; under a
// Codex policy a whole Codex cycle runs: Codex implements, Codex reviews
// with findings, and `correct` launches Codex with Codex's brief and no
// `ClientChosen`. Counterexamples: a departure recorded with no event; the
// corrector launched as Claude under a Codex policy.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { ClientChosen, Intended } from "../../src/domain/events.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { Correct, Implement } from "../../src/domain/session.ts"
import { denialsWithoutTests } from "../format/codex-denials-goldens.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import {
  codexEdit,
  codexOnlyClients,
  withChecksOnly,
  withScratch,
} from "./codex-editing-fixtures.ts"
import { briefOf } from "./back-up-repository-fixtures.ts"
import { eventsWhere, ownerFindings } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

const reason = Option.some("Claude is near its window's end")

const departsToCodex = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    harness.client.enqueue(codexEdit)
    const command = new Implement({
      client: Option.some(Clients.Codex),
      reason,
    })
    yield* implement(context, { waive: true, command })
    const chosen = yield* eventsWhere(harness, Schema.is(ClientChosen))
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(
      Arr.map(chosen, (event) => [event.scheduled, event.chosen, event.opId]),
    ).toEqual([
      [
        { client: Clients.Claude, scope: Option.none() },
        { client: Clients.Codex, scope: Option.none() },
        Arr.getUnsafe(intents, 0).opId,
      ],
    ])
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([Clients.Codex])
  })

const codexCycle = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withChecksOnly(harness)
    harness.client.enqueue(codexEdit)
    yield* implement(context, { waive: true })
    harness.client.enqueue(codexFindings.codexReviewFindings)
    yield* review(context, { waive: true, attest: true })
    const findingsFile = yield* ownerFindings(harness)
    harness.client.enqueue(codexEdit)
    yield* correct(context, {
      findingsFile,
      waive: true,
      attest: true,
      command: new Correct(),
    })
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([
      Clients.Codex,
      Clients.Codex,
      Clients.Codex,
    ])
    expect(yield* eventsWhere(harness, Schema.is(ClientChosen))).toEqual([])
    const corrector = Arr.getUnsafe(harness.client.launches, 2)
    expect(Arr.take(corrector.argv, 2)).toEqual([Clients.Codex, "exec"])
    expect(Option.getOrElse(Arr.last(corrector.argv), () => "")).toEqual(
      expect.stringContaining(denialsWithoutTests),
    )
    const brief = yield* briefOf(harness, Arr.getUnsafe(intents, 2))
    expect(brief.split("\n\n## Denials\n\n")[1]).toBe(
      `${denialsWithoutTests}\n`,
    )
    expect(brief).toContain("`bun run docs`, `bun run check`")
    expect(brief).not.toContain("tl-test")
  })

describe("Codex editing departures and a Codex cycle", () => {
  it.effect(
    "records a departure to Codex and launches it",
    () =>
      withHarness(
        { repository: true, clients: defaultSourcedPolicy },
        departsToCodex,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "runs implement, review and correct all as Codex",
    () =>
      withHarness({ repository: true, clients: codexOnlyClients }, codexCycle),
    repositoryHarnessMillis,
  )
})
