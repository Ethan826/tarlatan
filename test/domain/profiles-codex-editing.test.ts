// Codex's editing profile (design 2026-12-07-codex-editing-design.md,
// "Argv"; probe E1): the exact argv, byte for byte; no `--sandbox`, which
// would override the named profile; no `--ignore-user-config`, which would
// skip the profile's file; no bypass or resume flag; and the verified
// editing profile beside the review's.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  codexEditingArgv,
  verifiedEditingProfile,
} from "../../src/domain/codex-editing-profile.ts"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import { forbiddenFlags } from "./forbidden-flags.ts"

const brief = "Implement the task in task.md."

const argv = codexEditingArgv({
  brief,
  lastMessageFile: "/state/op-1.last.txt",
  worktree: "/work/tree",
  model: verifiedEditingProfile.model,
})

describe("codexEditingArgv", () => {
  it("is exactly the design's editing argv, executable first", () => {
    expect(argv).toEqual([
      Clients.Codex,
      "exec",
      "-c",
      'approval_policy="never"',
      "-m",
      "gpt-6.2-sol",
      "-c",
      'model_reasoning_effort="medium"',
      "-c",
      'cli_auth_credentials_store="file"',
      "--strict-config",
      "--ignore-rules",
      "-c",
      "skills.bundled.enabled=false",
      "--disable",
      "plugins",
      "--disable",
      "apps",
      "--disable",
      "hooks",
      "--disable",
      "multi_agent",
      "--disable",
      "goals",
      "--disable",
      "memories",
      "--disable",
      "image_generation",
      "-c",
      "agents.enabled=false",
      "-c",
      'web_search="disabled"',
      "-c",
      "tools.experimental_request_user_input.enabled=false",
      "--json",
      "--output-last-message",
      "/state/op-1.last.txt",
      "-C",
      "/work/tree",
      "--",
      brief,
    ])
  })

  it("has no --sandbox, which would override the named profile", () => {
    expect(Arr.filter(argv, (arg) => arg.includes("sandbox"))).toEqual([])
  })

  it("has no --ignore-user-config, which would skip the profile", () => {
    expect(argv).not.toContain("--ignore-user-config")
  })

  it("holds no bypass, trust or resume flag", () => {
    expect(Arr.filter(argv, (arg) => forbiddenFlags.includes(arg))).toEqual([])
  })

  it("keeps a brief that starts with a dash as the prompt, after --", () => {
    const dashBrief = "-a brief that starts with a dash"
    const dashed = codexEditingArgv({
      brief: dashBrief,
      lastMessageFile: "/state/op-1.last.txt",
      worktree: "/work/tree",
      model: verifiedEditingProfile.model,
    })
    expect(Arr.takeRight(dashed, 2)).toEqual(["--", dashBrief])
  })
})

describe("verifiedEditingProfile", () => {
  it("is the version, model and effort probes p1 to p3, E1, E2 ran", () => {
    expect(verifiedEditingProfile).toEqual({
      codexVersion: "codex-cli 0.170.0",
      model: "gpt-6.2-sol",
      effort: "medium",
    })
  })

  it("is the review profile's version, so one pin serves both", () => {
    expect(verifiedEditingProfile.codexVersion).toBe(
      verifiedReviewProfile.codexVersion,
    )
  })
})
