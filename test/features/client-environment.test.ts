// The client environment (plan "Profiles, environment and briefs",
// decision P2): the parent's environment with every variable whose name
// starts with `GIT_` removed, and nothing else changed.
import { describe, expect, it } from "@effect/vitest"
import {
  clientEnvironment,
  reviewerEnvironment,
} from "../../src/features/client-environment.ts"

describe("clientEnvironment", () => {
  it("removes every variable whose name starts with GIT_", () => {
    expect(
      clientEnvironment({
        PATH: "/usr/bin:/bin",
        GIT_DIR: "/repo/.git",
        GIT_WORK_TREE: "/repo",
        GIT_INDEX_FILE: "/repo/.git/index",
        GIT_: "bare prefix",
        HOME: "/home/owner",
      }),
    ).toEqual({ PATH: "/usr/bin:/bin", HOME: "/home/owner" })
  })

  it("keeps a variable that only contains GIT_ or differs in case", () => {
    const parent = {
      MY_GIT_DIR: "/x",
      git_dir: "/y",
      GITHUB_TOKEN: "z",
      GIT: "w",
    }
    expect(clientEnvironment(parent)).toEqual(parent)
  })

  it("keeps values exactly, including empty ones", () => {
    expect(clientEnvironment({ EMPTY: "", SPACED: " a b " })).toEqual({
      EMPTY: "",
      SPACED: " a b ",
    })
  })

  it("is empty for an empty parent", () => {
    expect(clientEnvironment({})).toEqual({})
  })
})

// The reviewer's environment (dogfood-9 owner ruling 3): the client
// environment minus every CODEX_* and OPENAI_* variable, with HOME and
// CODEX_HOME set to the provisioned paths whether or not the parent had
// them, and nothing else changed.
describe("reviewerEnvironment", () => {
  const homes = {
    home: "/state/codex-home/home",
    codexHome: "/state/codex-home/codex",
  }

  it(
    "drops CODEX_*, OPENAI_* and GIT_* and replaces the parent's HOME " +
      "and CODEX_HOME",
    () => {
      const parent = {
        PATH: "/usr/bin:/bin",
        HOME: "/home/owner",
        CODEX_HOME: "/home/owner/.codex",
        CODEX_API_KEY: "codex-key",
        CODEX_: "bare prefix",
        OPENAI_API_KEY: "openai-key",
        OPENAI_BASE_URL: "https://example.invalid",
        GIT_DIR: "/repo/.git",
        LANG: "en_US.UTF-8",
      }
      expect(reviewerEnvironment(parent, homes)).toEqual({
        PATH: "/usr/bin:/bin",
        LANG: "en_US.UTF-8",
        HOME: "/state/codex-home/home",
        CODEX_HOME: "/state/codex-home/codex",
      })
    },
  )

  it("sets HOME and CODEX_HOME when the parent has neither", () => {
    expect(reviewerEnvironment({ PATH: "/usr/bin" }, homes)).toEqual({
      PATH: "/usr/bin",
      HOME: "/state/codex-home/home",
      CODEX_HOME: "/state/codex-home/codex",
    })
  })

  it("sets both from an empty parent", () => {
    expect(reviewerEnvironment({}, homes)).toEqual({
      HOME: homes.home,
      CODEX_HOME: homes.codexHome,
    })
  })

  it(
    "keeps names that only contain the prefixes or differ in case, with " +
      "their values exactly",
    () => {
      const kept = {
        MY_CODEX_HOME: "/x",
        codex_home: "/y",
        openai_api_key: "z",
        OPENAI: "w",
        CODEX: "v",
        EMPTY: "",
      }
      expect(reviewerEnvironment(kept, homes)).toEqual({
        ...kept,
        HOME: homes.home,
        CODEX_HOME: homes.codexHome,
      })
    },
  )

  it(
    "leaves the implementer's environment as it was: HOME and CODEX_* " +
      "pass through clientEnvironment",
    () => {
      const parent = {
        HOME: "/home/owner",
        CODEX_HOME: "/home/owner/.codex",
        OPENAI_API_KEY: "k",
        GIT_DIR: "/g",
      }
      expect(clientEnvironment(parent)).toEqual({
        HOME: "/home/owner",
        CODEX_HOME: "/home/owner/.codex",
        OPENAI_API_KEY: "k",
      })
    },
  )
})
