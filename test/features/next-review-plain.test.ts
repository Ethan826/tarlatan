// The plain map is today's (dogfood-24 owner ruling 1; design G3, C4): under
// `plainMap(codex)`, `plainMap(claude)` and `legacyPolicy`, every review the
// schedule owes names that client on the whole tree, over generated lines
// (next-review-run.ts) at every step; and rule 4, reached by a passing
// departure with no standing gate, names the same. Counterexamples: a plain
// map with a since-last scope; a Codex-only expansion.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Option, Schema } from "effect"
import {
  legacyPolicy,
  plainMap,
  type ReviewSchedule,
} from "../../src/domain/client-policy.ts"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { ReviewDue } from "../../src/domain/next-review.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { reviewedBy } from "./gate-model.ts"
import { initialUnder } from "./next-review-reference.ts"
import { foldedNextOf, reviewRun, type ReviewStep } from "./next-review-run.ts"

/** Each plain map with the client it names. */
const plainMaps: ReadonlyArray<readonly [string, ReviewSchedule, Client]> = [
  ["plainMap(codex)", plainMap(Clients.Codex), Clients.Codex],
  ["plainMap(claude)", plainMap(Clients.Claude), Clients.Claude],
  ["legacyPolicy", legacyPolicy, Clients.Codex],
]

const choices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
  ),
  { minLength: 1, maxLength: 14 },
)

/** Whether every review owed along the run of `picks` is `client`, whole. */
const namesOnly =
  (policy: ReviewSchedule, client: Client) =>
  ({ picks }: { readonly picks: ReadonlyArray<number> }) => {
    const shown = Arr.map(dueAlong(policy, picks), (due) => ({
      client: due.client,
      scope: due.scope,
    }))
    expect(shown).toEqual(
      Arr.map(shown, () => ({ client, scope: ReviewScopes.Whole })),
    )
    return true
  }

/** The `ReviewDue` the fold owes after `step`, if it owes one. */
const dueAfter = (step: ReviewStep): ReadonlyArray<ReviewDue> =>
  Option.toArray(
    Option.filter(foldedNextOf(step.after.events), Schema.is(ReviewDue)),
  )

/** Every `ReviewDue` the fold owes after each step of a run. */
const dueAlong = (policy: ReviewSchedule, picks: ReadonlyArray<number>) =>
  Arr.flatMap(reviewRun({ policy, opening: "none", choices: picks }), dueAfter)

describe("the plain map", () => {
  it("expands to one client on every round, the scope whole", () => {
    expect(plainMap(Clients.Claude)).toEqual({
      first: Clients.Claude,
      between: Clients.Claude,
      gate: Clients.Claude,
      betweenScope: ReviewScopes.Whole,
    })
    expect(plainMap(Clients.Codex)).toEqual(legacyPolicy)
  })

  plainMaps.forEach(([name, policy, client]) => {
    it.prop(
      `under ${name} names ${client} on the whole tree`,
      { picks: choices },
      namesOnly(policy, client),
      { arbitrary: { runs: 100, seed: 20261207 } },
    )

    it(`under ${name}, rule 4 after a passing departure is ${client}`, () => {
      const other = client === Clients.Codex ? Clients.Claude : Clients.Codex
      const passed = reviewedBy(
        initialUnder(policy),
        { client: other, scope: ReviewScopes.Whole },
        { outcome: Option.some(new Success()), findings: Option.some([]) },
      )
      expect(foldedNextOf(passed.events)).toEqual(
        Option.some(
          new ReviewDue({ client, scope: ReviewScopes.Whole, gateOwed: true }),
        ),
      )
    })
  })
})
