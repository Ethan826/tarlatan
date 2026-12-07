// The configuration's `clients` key (client selection design,
// "Configuration"; dogfood-24 owner rulings 3 and 18): the plain form and
// the review form decode into the resolved policy with each field's source;
// `reviewer` with `review`, an unknown key at either level and Codex in an
// editing role are refused with their exact reasons; a key left out keeps
// the default, still `default`; a value equal to its default given in the
// file is `configuration`. Counterexample: a silent default for a refused
// value.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { defaultPolicy, plainMap } from "../../src/domain/client-policy.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  defaultSourcedPolicy,
  PolicySources,
} from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { decodeClientsSetting } from "../../src/format/clients-config.ts"

const configured = PolicySources.Configuration
const byDefault = PolicySources.Default

/** The reason a `clients` value is refused with, or the decoded policy. */
const decoded = (value: unknown) => Result.merge(decodeClientsSetting(value))

describe("the configuration's clients key", () => {
  it("is the default policy, every source default, when absent", () => {
    expect(decoded(undefined)).toEqual(defaultSourcedPolicy)
  })

  it("decodes the plain form: reviewer sets every round, scope whole", () => {
    expect(decoded({ reviewer: Clients.Codex })).toEqual({
      policy: { ...defaultPolicy, review: plainMap(Clients.Codex) },
      sources: {
        implementer: byDefault,
        corrector: byDefault,
        first: configured,
        between: configured,
        gate: configured,
        betweenScope: configured,
      },
    })
  })

  it("decodes the review form with one key, the rest default", () => {
    expect(decoded({ review: { gate: Clients.Claude } })).toEqual({
      policy: {
        ...defaultPolicy,
        review: { ...defaultPolicy.review, gate: Clients.Claude },
      },
      sources: { ...defaultSourcedPolicy.sources, gate: configured },
    })
  })

  it("records a configured value equal to its default as configuration", () => {
    const value = {
      implementer: Clients.Claude,
      review: { betweenScope: ReviewScopes.SinceLast },
    }
    expect(decoded(value)).toEqual({
      policy: defaultPolicy,
      sources: {
        ...defaultSourcedPolicy.sources,
        implementer: configured,
        betweenScope: configured,
      },
    })
  })

  it("decodes the review form with every key, and both editing roles", () => {
    const review = {
      first: Clients.Claude,
      between: Clients.Codex,
      gate: Clients.Claude,
      betweenScope: ReviewScopes.Whole,
    }
    const value = {
      implementer: Clients.Claude,
      corrector: Clients.Claude,
      review,
    }
    expect(decoded(value)).toEqual({
      policy: { ...defaultPolicy, review },
      sources: {
        implementer: configured,
        corrector: configured,
        first: configured,
        between: configured,
        gate: configured,
        betweenScope: configured,
      },
    })
  })

  it("refuses reviewer and review together", () => {
    expect(
      decoded({ reviewer: Clients.Codex, review: { gate: Clients.Codex } }),
    ).toEqual("clients: reviewer and review are exclusive")
  })

  it("refuses an unknown key at either level", () => {
    expect(decoded({ reviewers: Clients.Codex })).toEqual(
      "clients: unknown key reviewers",
    )
    expect(decoded({ review: { last: Clients.Codex } })).toEqual(
      "clients.review: unknown key last",
    )
  })

  it("refuses Codex in each editing role with ruling 3's reason", () => {
    const reason =
      "Codex has no editing profile yet; only claude can implement or correct"
    expect(decoded({ implementer: Clients.Codex })).toEqual(
      `clients.implementer: ${reason}`,
    )
    expect(decoded({ corrector: Clients.Codex })).toEqual(
      `clients.corrector: ${reason}`,
    )
  })

  it("refuses an unknown client or scope, and a value of another shape", () => {
    expect(decoded({ reviewer: "gpt" })).toEqual(
      "clients.reviewer: expected claude or codex",
    )
    expect(decoded({ review: { betweenScope: "partial" } })).toEqual(
      "clients.review.betweenScope: expected whole or since-last",
    )
    expect(decoded([])).toEqual("clients: expected an object")
    expect(decoded({ review: null })).toEqual(
      "clients.review: expected an object",
    )
  })
})
