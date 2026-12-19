// The configuration's `taskReview` (dogfood-18 owner ruling 5): optional,
// with either `client` and `required` a boolean, both keys required
// when it is there; absent, Codex and not required. The strict decoder
// refuses `{}`, each missing key, `null`, another client, a non-boolean
// and an extra key at either level.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { waxwingRootLine } from "../../src/domain/attribute-allowance.ts"
import { Clients } from "../../src/domain/clients.ts"
import { decodeTarlatanConfig } from "../../src/format/tarlatan-config.ts"

const pins = {
  [Clients.Claude]: "2.1.328 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

const file = (overrides: Record<string, unknown> = {}) => ({
  projectId: "tarlatan",
  stateDir: "/state",
  ownerCheckout: "/owner",
  supervisor: { path: "/state/worktree", name: "assisted" },
  attributeAllowance: { rootLines: [waxwingRootLine] },
  pins,
  ...overrides,
})

const taskReviewOf = (value: unknown) =>
  Result.map(
    decodeTarlatanConfig(JSON.stringify(value)),
    (config) => config.taskReview,
  )

const refused = (taskReview: unknown) =>
  Result.isFailure(taskReviewOf(file({ taskReview })))

describe("the configuration's taskReview", () => {
  it(
    "decodes Codex with either boolean, and defaults to Codex and not " +
      "required when absent",
    () => {
      expect(
        taskReviewOf(
          file({ taskReview: { client: Clients.Codex, required: true } }),
        ),
      ).toEqual(Result.succeed({ client: Clients.Codex, required: true }))
      expect(
        taskReviewOf(
          file({ taskReview: { client: Clients.Codex, required: false } }),
        ),
      ).toEqual(Result.succeed({ client: Clients.Codex, required: false }))
      expect(
        taskReviewOf(
          file({ taskReview: { client: Clients.Claude, required: true } }),
        ),
      ).toEqual(Result.succeed({ client: Clients.Claude, required: true }))
      expect(taskReviewOf(file())).toEqual(
        Result.succeed({ client: Clients.Codex, required: false }),
      )
    },
  )

  it(
    "refuses {}, each missing key, null, another client and a " + "non-boolean",
    () => {
      expect(refused({})).toBe(true)
      expect(refused({ client: Clients.Codex })).toBe(true)
      expect(refused({ required: true })).toBe(true)
      expect(refused(null)).toBe(true)
      expect(refused({ client: "gpt", required: true })).toBe(true)
      expect(refused({ client: Clients.Codex, required: "true" })).toBe(true)
      expect(refused({ client: Clients.Codex, required: 1 })).toBe(true)
    },
  )

  it(
    "refuses an extra key inside it, and an extra key at the top level " +
      "beside it",
    () => {
      expect(
        refused({ client: Clients.Codex, required: true, pace: true }),
      ).toBe(true)
      expect(
        Result.isFailure(
          taskReviewOf(
            file({
              taskReview: { client: Clients.Codex, required: true },
              taskReviews: {},
            }),
          ),
        ),
      ).toBe(true)
    },
  )
})
