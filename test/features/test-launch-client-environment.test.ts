// The client environment with test commands: it adds `BASH_DEFAULT_TIMEOUT_MS`
// and drops an inherited value, and leaves the other launches alone.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { describe, it, expect } from "@effect/vitest"
import {
  testingEnvironment,
  clientEnvironment,
  reviewerEnvironment,
} from "../../src/features/client-environment.ts"
import { Record } from "effect"

describe("the client environment with test commands (ruling 6)", () => {
  const parent = {
    PATH: "/usr/bin",
    GIT_DIR: "/x",
    BASH_MAX_TIMEOUT_MS: "1000",
    HOME: "/Users/o",
  }

  it(
    "adds BASH_DEFAULT_TIMEOUT_MS=600000 and drops an inherited " +
      "BASH_MAX_TIMEOUT_MS",
    () => {
      expect(testingEnvironment(parent)).toEqual({
        PATH: "/usr/bin",
        HOME: "/Users/o",
        BASH_DEFAULT_TIMEOUT_MS: "600000",
      })
    },
  )

  it(
    "leaves clientEnvironment and the " + "reviewer's environment without it",
    () => {
      expect(clientEnvironment(parent)).toEqual({
        PATH: "/usr/bin",
        BASH_MAX_TIMEOUT_MS: "1000",
        HOME: "/Users/o",
      })
      const reviewer = reviewerEnvironment(parent, {
        home: "/s/h",
        codexHome: "/s/c",
      })
      expect(Record.has(reviewer, "BASH_DEFAULT_TIMEOUT_MS")).toBe(false)
    },
  )
})
