// The Codex home's `config.toml` rule (Codex editing design, D1): the
// file leaves the forbidden list, since a Codex editing launch writes its
// named permission profile there, and a review stays unaffected because
// its argv keeps `--ignore-user-config`. The global instructions and user
// skills stay forbidden.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { writeFileSync } from "node:fs"
import {
  codexConfigForbidden,
  codexHomeForbidden,
} from "../../src/domain/codex-home.ts"
import { codexReviewArgv } from "../../src/domain/profiles.ts"
import { judgedCodexHome } from "../../src/program/codex-home.ts"
import {
  inStateDir,
  judgedReasons,
  plantedCodexLogin,
} from "./codex-home-fixtures.ts"

/** The profile a Codex editing launch would leave in the home. */
const editingConfig = 'default_permissions = "tl"\n'

const acceptsConfigToml = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    writeFileSync(`${paths.codexHome}/config.toml`, editingConfig)
    const judged = yield* judgedCodexHome(paths)
    expect(judged.home).toEqual(Result.void)
    expect(judged.loginPresent).toBe(true)
  })

const stillRefusesInstructions = (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    writeFileSync(`${paths.codexHome}/config.toml`, editingConfig)
    writeFileSync(`${paths.codexHome}/AGENTS.md`, "")
    expect(yield* judgedReasons(paths)).toEqual({
      reasons: ["holds codex/AGENTS.md, which the reviewer would load"],
      loginPresent: true,
    })
  })

describe("the Codex home's config.toml (D1)", () => {
  it("is not among the forbidden entries; the others stay", () => {
    expect(codexConfigForbidden).toEqual([
      "AGENTS.md",
      "AGENTS.override.md",
      "skills",
    ])
    expect(codexHomeForbidden).toEqual([
      "codex/AGENTS.md",
      "codex/AGENTS.override.md",
      "codex/skills",
      "home/.agents",
      "home/.codex",
    ])
  })

  it("is never loaded by a review, whose argv ignores user config", () => {
    const argv = codexReviewArgv({
      brief: "b",
      lastMessageFile: "/m",
      model: "gpt-6.2-sol",
      permissions: ["-c", 'default_permissions="tl-review"'],
    })
    expect(argv).toContain("--ignore-user-config")
  })

  it.effect("leaves a home holding it usable", () =>
    inStateDir(acceptsConfigToml),
  )

  it.effect("still refuses a home holding the global instructions", () =>
    inStateDir(stillRefusesInstructions),
  )
})
