// The two fixed permission profiles (plan "Profiles, environment and
// briefs", decision P4): the exact argv each builds from a brief, with no
// bypass flag and no session reuse for either client. Claude's argv loads
// no user settings and no MCP server (owner ruling of 2026-11-20).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, String } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  claudeEditingArgv,
  claudeModel,
  codexReviewArgv,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import { forbiddenFlags } from "./forbidden-flags.ts"

const brief = "Implement the task in task.md."

const forbidden = forbiddenFlags

const claude = claudeEditingArgv({
  brief,
  settingsFile: "/state/claude-settings.json",
})
/** The rendered profile's filesystem table for `/c` and `/t`. */
const filesystem =
  'permissions.tl-review.filesystem={":root"="read","/c"="deny","/t"="write"}'

/** A rendered review profile, as Program passes it in (dogfood-33). */
const permissions = [
  "-c",
  'default_permissions="tl-review"',
  "-c",
  filesystem,
  "-c",
  "permissions.tl-review.network.enabled=false",
]

const codex = codexReviewArgv({
  brief,
  lastMessageFile: "/state/op-1.last.txt",
  model: verifiedReviewProfile.model,
  permissions,
})

/** Whether `arg` is the model flag. */
const isModelFlag = (arg: string): boolean => arg === "--model"

describe("claudeEditingArgv", () => {
  it("is exactly the editing profile's argv, executable first", () => {
    expect(claude).toEqual([
      Clients.Claude,
      "-p",
      brief,
      "--output-format",
      "stream-json",
      "--verbose",
      "--model",
      "claude-opus-5-5",
      "--permission-mode",
      "dontAsk",
      "--permission-prompts",
      "none",
      "--settings",
      "/state/claude-settings.json",
      "--setting-sources",
      "project,local",
      "--strict-mcp-config",
    ])
  })

  it("names the model once, so the account default never applies", () => {
    expect(claude.filter(isModelFlag)).toEqual(["--model"])
    expect(claude[claude.indexOf("--model") + 1]).toBe(claudeModel)
    expect(claudeModel).toBe("claude-opus-5-5")
  })

  it("loads no MCP configuration of its own", () => {
    expect(claude).not.toContain("--mcp-config")
  })

  it("holds no bypass or resume flag", () => {
    expect(claude.filter((arg) => forbidden.includes(arg))).toEqual([])
  })
})

describe("codexReviewArgv", () => {
  it(
    "is exactly the read-only review profile's argv of owner ruling 2 " +
      "(dogfood-9) with the editing argv's tool switches and " +
      "--strict-config (Codex editing design, \"The review profile's " +
      'gaps"), executable first, brief last',
    () => {
      expect(codex).toEqual([
        Clients.Codex,
        "exec",
        "-c",
        'approval_policy="never"',
        "-c",
        'default_permissions="tl-review"',
        "-c",
        filesystem,
        "-c",
        "permissions.tl-review.network.enabled=false",
        "-m",
        "gpt-6.2-sol",
        "-c",
        'model_reasoning_effort="medium"',
        "-c",
        'cli_auth_credentials_store="file"',
        "--ignore-user-config",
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
        "--",
        brief,
      ])
    },
  )

  it(
    "puts -- immediately before a brief that starts with a dash, which " +
      "stays one element, unchanged",
    () => {
      const dashBrief = "-a brief that starts with a dash"
      const argv = codexReviewArgv({
        brief: dashBrief,
        lastMessageFile: "/state/op-1.last.txt",
        model: verifiedReviewProfile.model,
        permissions,
      })
      expect(Arr.takeRight(argv, 2)).toEqual(["--", dashBrief])
      expect(Arr.filter(argv, (arg) => arg === "--")).toEqual(["--"])
      expect(Arr.filter(argv, (arg) => arg === dashBrief)).toEqual([dashBrief])
    },
  )

  it("holds no element with shell quotes around it", () => {
    expect(
      Arr.filter(
        codex,
        (arg) => String.startsWith("'")(arg) || String.endsWith("'")(arg),
      ),
    ).toEqual([])
  })

  it("holds no bypass or resume flag", () => {
    expect(codex.filter((arg) => forbidden.includes(arg))).toEqual([])
  })
})

describe("verifiedReviewProfile", () => {
  it(
    "is the version, model and effort the coordinator verified (owner " +
      "ruling 1, dogfood-9)",
    () => {
      expect(verifiedReviewProfile).toEqual({
        codexVersion: "codex-cli 0.170.0",
        model: "gpt-6.2-sol",
        effort: "medium",
      })
    },
  )
})
