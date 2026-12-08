// The configuration file decoder (plan "Slice A1", Format
// `tarlatan-config.ts`; decisions P4 and P5): strict JSON, every path
// absolute, both client pins present, unknown keys refused, and no
// per-role grant estimate (decision P5, batch review B10). Check commands
// are optional, and a malformed one refuses the file with a reason that
// names it (dogfood-3b; owner ruling of 2026-11-24).
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { waxwingRootLine } from "../../src/domain/attribute-allowance.ts"
import { Clients } from "../../src/domain/clients.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  ConfigUndecodable,
  decodeTarlatanConfig,
  type TarlatanConfig,
  ledgerDirOf,
} from "../../src/format/tarlatan-config.ts"
import { pins, file, decoded } from "./tarlatan-config-fixtures.ts"

const refused = (value: unknown) => {
  const result = decoded(value)
  expect(Result.isFailure(result)).toBe(true)
  Result.match(result, {
    onSuccess: () => undefined,
    onFailure: (failure) => {
      expect(failure).toBeInstanceOf(ConfigUndecodable)
    },
  })
}

describe("decodeTarlatanConfig", () => {
  it("decodes every field", () => {
    const config = Result.getOrUndefined(decoded(file()))
    expect(config).toEqual({
      projectId: "tarlatan",
      stateDir: "/state",
      ownerCheckout: "/owner",
      supervisor: { path: "/state/worktree", name: "assisted" },
      ledgerDir: Option.none(),
      attributeAllowance: { rootLines: [waxwingRootLine] },
      pins,
      checkCommands: [],
      testCommands: [],
      taskReview: { client: Clients.Codex, required: false },
      clients: defaultSourcedPolicy,
      checks: Option.none(),
    })
  })

  // Dogfood-24 owner ruling 18: the `clients` key decodes with the file,
  // and its refusal refuses the whole file with its exact reason.
  it("decodes clients and refuses the file for a refused one", () => {
    expect(
      Result.map(
        decoded(file({ clients: { reviewer: Clients.Codex } })),
        (config) => config.clients.policy.review.between,
      ),
    ).toEqual(Result.succeed(Clients.Codex))
    expect(
      Result.mapError(
        decoded(file({ clients: { implementer: Clients.Codex } })),
        (failure) => failure.reason,
      ),
    ).toEqual(
      Result.fail(
        "clients.implementer: Codex has no editing profile yet; " +
          "only claude can implement or correct",
      ),
    )
  })

  it(
    "keeps a configured ledger directory and refuses a relative or " +
      "unnormalized one",
    () => {
      expect(
        Result.map(
          decoded(file({ ledgerDir: "/ledger" })),
          (config) => config.ledgerDir,
        ),
      ).toEqual(Result.succeed(Option.some("/ledger")))
      refused(file({ ledgerDir: "ledger" }))
      refused(file({ ledgerDir: "/a/../ledger" }))
    },
  )

  it(
    "refuses estimates: every role reserves the policy's initialEstimate " +
      "(P5, B10)",
    () => {
      refused(
        file({
          estimates: {
            [Roles.Implementer]: 15,
            [Roles.Reviewer]: 15,
            [Roles.Corrector]: 15,
          },
        }),
      )
      refused(
        file({
          estimates: {
            [Roles.Implementer]: 0,
            [Roles.Reviewer]: 0,
            [Roles.Corrector]: 0,
          },
        }),
      )
    },
  )

  it(
    "puts the ledger in the configured directory, else in " +
      "<HOME>/.tarlatan",
    () => {
      const decodedConfig = (value: unknown): TarlatanConfig =>
        Result.getOrElse(decoded(value), () =>
          expect.unreachable("the file decodes"),
        )
      expect(
        ledgerDirOf(
          decodedConfig(file({ ledgerDir: "/ledger" })),
          Option.some("/home/o"),
        ),
      ).toEqual(Result.succeed("/ledger"))
      expect(
        ledgerDirOf(decodedConfig(file()), Option.some("/home/o")),
      ).toEqual(Result.succeed("/home/o/.tarlatan"))
      expect(
        Result.isFailure(ledgerDirOf(decodedConfig(file()), Option.none())),
      ).toBe(true)
      expect(
        Result.isFailure(
          ledgerDirOf(decodedConfig(file()), Option.some("home")),
        ),
      ).toBe(true)
    },
  )

  it("refuses text that is not JSON", () => {
    expect(
      Result.isFailure(decodeTarlatanConfig("{ projectId: tarlatan")),
    ).toBe(true)
  })

  it("refuses an unknown key at the top level", () => {
    refused(file({ bypass: true }))
  })

  it("refuses an unknown key inside the supervisor object", () => {
    refused(file({ supervisor: { path: "/w", name: "a", branch: "main" } }))
  })

  it("refuses a relative path", () => {
    refused(file({ stateDir: "state" }))
    refused(file({ supervisor: { path: "worktree", name: "assisted" } }))
  })

  it(
    "refuses a Claude settings file: tarlatan writes the editing profile " +
      "itself (B03)",
    () => {
      refused(file({ claudeSettings: "/state/claude-settings.json" }))
    },
  )

  it("refuses a missing pin", () => {
    refused(file({ pins: { [Clients.Claude]: "2.1.328 (Claude Code)" } }))
  })

  it("refuses an empty pin", () => {
    refused(file({ pins: { ...pins, [Clients.Codex]: "" } }))
  })

  it(
    "refuses any allowance line but Waxwing's, and Waxwing's twice " + "(B06)",
    () => {
      refused(file({ attributeAllowance: { rootLines: ["a\nb"] } }))
      refused(file({ attributeAllowance: { rootLines: ["* text=auto"] } }))
      refused(
        file({ attributeAllowance: { rootLines: ["*.txt filter=evil"] } }),
      )
      refused(
        file({ attributeAllowance: { rootLines: ["[attr]binary -diff"] } }),
      )
      refused(
        file({
          attributeAllowance: { rootLines: [waxwingRootLine, waxwingRootLine] },
        }),
      )
      refused(
        file({ attributeAllowance: { rootLines: [`${waxwingRootLine} `] } }),
      )
    },
  )

  it("keeps no allowance line", () => {
    expect(
      Result.map(
        decoded(file({ attributeAllowance: { rootLines: [] } })),
        (config) => config.attributeAllowance,
      ),
    ).toEqual(Result.succeed({ rootLines: [] }))
  })

  it("refuses a missing required key", () => {
    const missing: Record<string, unknown> = file()
    delete missing.ownerCheckout
    refused(missing)
  })
})
