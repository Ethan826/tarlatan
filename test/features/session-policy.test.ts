// The policy `session open` records (dogfood-24 owner rulings 1, 2 and 4):
// the default and the plain map's expansions; `PolicyRecorded` round-trips
// and needs format 5; per field the flag, then the configuration, then the
// default, each field with its own source; `--reviewer X` sets first,
// between and gate to X and the scope to whole unless `--between-scope` is
// given. Counterexamples: a source recorded for the form, not the field; a
// fixed default.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { defaultPolicy, plainMap } from "../../src/domain/client-policy.ts"
import { Clients } from "../../src/domain/clients.ts"
import { PolicyRecorded } from "../../src/domain/events.ts"
import { formatNeeded } from "../../src/domain/log-format.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  PolicySources,
  resolvedPolicy,
} from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { SessionOpen } from "../../src/domain/session.ts"
import { openedPolicy } from "../../src/features/session-policy.ts"
import { decodeClientsSetting } from "../../src/format/clients-config.ts"
import { sessionId } from "./session-fixtures.ts"

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes
const flag = PolicySources.Flag
const configured = PolicySources.Configuration
const byDefault = PolicySources.Default

/** The configuration's resolved policy for a `clients` value. */
const configuredBy = (value: unknown) =>
  Result.getOrElse(decodeClientsSetting(value), () => defaultSourcedPolicy)

describe("the default policy and the plain map", () => {
  it("are as ruling 1 says", () => {
    expect(defaultPolicy).toEqual({
      implementer: Claude,
      corrector: Claude,
      review: {
        first: Codex,
        between: Claude,
        gate: Codex,
        betweenScope: SinceLast,
      },
    })
    expect(plainMap(Codex)).toEqual({
      first: Codex,
      between: Codex,
      gate: Codex,
      betweenScope: Whole,
    })
  })
})

describe("PolicyRecorded", () => {
  const recorded = new PolicyRecorded({
    sessionId,
    policy: defaultPolicy,
    sources: { ...defaultSourcedPolicy.sources, gate: flag },
  })
  const codec = Schema.toCodecJson(PolicyRecorded)

  it("round-trips through its schema and needs format 5", () => {
    const decoded = Result.flatMap(
      Schema.encodeUnknownResult(codec)(recorded),
      Schema.decodeUnknownResult(codec),
    )
    expect(decoded).toEqual(Result.succeed(recorded))
    expect(formatNeeded(recorded)).toBe(5)
  })

  it("decodes Codex in an editing role (Codex editing)", () => {
    const encoded = {
      _tag: "PolicyRecorded",
      sessionId,
      policy: { ...defaultPolicy, implementer: Codex, corrector: Codex },
      sources: defaultSourcedPolicy.sources,
    }
    expect(Result.isSuccess(Schema.decodeUnknownResult(codec)(encoded))).toBe(
      true,
    )
  })
})

describe("session open's resolution, per field", () => {
  it("records every field default with no configuration and no flag", () => {
    expect(openedPolicy(defaultSourcedPolicy, new SessionOpen())).toEqual(
      defaultSourcedPolicy,
    )
  })

  it("takes a flag over the configuration, and the rest as configured", () => {
    const opened = openedPolicy(
      configuredBy({ reviewer: Codex }),
      new SessionOpen({ gateReviewer: Option.some(Claude) }),
    )
    expect(opened).toEqual({
      policy: {
        ...defaultPolicy,
        review: { ...plainMap(Codex), gate: Claude },
      },
      sources: {
        implementer: byDefault,
        corrector: byDefault,
        first: configured,
        between: configured,
        gate: flag,
        betweenScope: configured,
      },
    })
  })

  it("expands --reviewer with --between-scope, every field a flag", () => {
    const opened = openedPolicy(
      defaultSourcedPolicy,
      new SessionOpen({
        reviewer: Option.some(Claude),
        betweenScope: Option.some(SinceLast),
      }),
    )
    expect(opened.policy.review).toEqual({
      first: Claude,
      between: Claude,
      gate: Claude,
      betweenScope: SinceLast,
    })
    expect(opened.sources).toEqual({
      ...defaultSourcedPolicy.sources,
      first: flag,
      between: flag,
      gate: flag,
      betweenScope: flag,
    })
  })

  it("gives --reviewer codex alone whole over a since-last scope", () => {
    const configuredSince = configuredBy({
      review: { betweenScope: SinceLast },
    })
    const opened = openedPolicy(
      configuredSince,
      new SessionOpen({ reviewer: Option.some(Codex) }),
    )
    expect(opened.policy.review).toEqual(plainMap(Codex))
    expect(opened.sources.betweenScope).toEqual(flag)
  })

  it("keeps a configured value equal to its default as configuration", () => {
    const resolved = resolvedPolicy(
      defaultSourcedPolicy,
      { ...noPolicySettings, first: Option.some(Codex) },
      configured,
    )
    expect(resolved.policy).toEqual(defaultPolicy)
    expect(resolved.sources.first).toEqual(configured)
  })
})
