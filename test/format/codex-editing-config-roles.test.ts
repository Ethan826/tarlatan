// Codex in the editing roles of the configuration (Codex editing design,
// "Lifting the refusal") and the pins a configuration must name
// (coordinator ruling of 2026-12-07): `clients.implementer` and
// `clients.corrector` take `codex`; a pin is required only for a client
// some role uses (implementer, corrector, any reviewer, the task review),
// so a Codex-only configuration needs no Claude pin, and a configuration
// that uses Claude still refuses one without it. Counterexamples: a
// Codex-only configuration refused for its missing Claude pin; a missing
// pin of a client in use accepted.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { PolicySources } from "../../src/domain/policy-sources.ts"
import { decodeClientsSetting } from "../../src/format/clients-config.ts"
import { decoded, file, pins } from "./tarlatan-config-fixtures.ts"

const codexOnly = {
  implementer: Clients.Codex,
  corrector: Clients.Codex,
  reviewer: Clients.Codex,
}

const codexPin = { [Clients.Codex]: pins[Clients.Codex] }

/** The reason a configuration is refused with, or none when it decodes. */
const reasonOf = (value: unknown) =>
  Result.match(decoded(value), {
    onFailure: (failure) => failure.reason,
    onSuccess: () => "decoded",
  })

describe("Codex in the configuration's editing roles", () => {
  it("decodes codex as implementer and as corrector", () => {
    const resolved = Result.getOrUndefined(
      decodeClientsSetting({ implementer: Clients.Codex }),
    )
    expect(resolved?.policy.implementer).toBe(Clients.Codex)
    expect(resolved?.sources.implementer).toBe(PolicySources.Configuration)
    const corrector = Result.getOrUndefined(
      decodeClientsSetting({ corrector: Clients.Codex }),
    )
    expect(corrector?.policy.corrector).toBe(Clients.Codex)
  })
})

describe("the pins a configuration must name", () => {
  it("decodes a Codex-only configuration with no Claude pin", () => {
    const config = Result.getOrUndefined(
      decoded(file({ clients: codexOnly, pins: codexPin })),
    )
    expect(config?.pins).toEqual(codexPin)
    expect(config?.pins[Clients.Claude]).toBeUndefined()
  })

  it("refuses a configuration missing the pin of a client in use", () => {
    expect(reasonOf(file({ pins: codexPin }))).toBe(
      "pins: no pin for claude, which the implementer uses",
    )
    const claudePin = { [Clients.Claude]: pins[Clients.Claude] }
    expect(reasonOf(file({ pins: claudePin }))).toBe(
      "pins: no pin for codex, which the first reviewer uses",
    )
    const claudeOnly = {
      implementer: Clients.Claude,
      corrector: Clients.Claude,
      reviewer: Clients.Claude,
    }
    expect(reasonOf(file({ clients: claudeOnly, pins: claudePin }))).toBe(
      "pins: no pin for codex, which the task reviewer uses",
    )
    expect(
      reasonOf(
        file({
          clients: claudeOnly,
          pins: claudePin,
          taskReview: { client: Clients.Claude, required: true },
        }),
      ),
    ).toBe("decoded")
    expect(
      reasonOf(
        file({
          clients: claudeOnly,
          pins: claudePin,
          taskReview: { client: Clients.Codex, required: false },
        }),
      ),
    ).toBe("pins: no pin for codex, which the task reviewer uses")
  })

  it("keeps both pins as before when every client is in use", () => {
    expect(Result.getOrUndefined(decoded(file()))?.pins).toEqual(pins)
    expect(reasonOf(file({ pins: {} }))).toBe(
      "pins: no pin for claude, which the implementer uses",
    )
  })
})
