// `claudeTestSettings` refuses a grant a denial would cover, also when it is
// written in another case or through the Data volume (by device and inode),
// and a path with a dot component; the template's own rule is left untouched.
// Split from claude-test-settings.test.ts; its full header is in
// claude-test-settings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import {
  claudeEditingSettings,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import {
  claudeTestSettings,
  testProfileRefusal,
} from "../../src/format/claude-test-settings.ts"
import {
  identity,
  stateDir,
  tarlatanRoot,
  dataVolume,
  throughDataVolume,
  tests,
  plan,
} from "./claude-test-settings-fixtures.ts"

describe("claudeTestSettings (dogfood-11 ruling 5)", () => {
  it.each([
    [
      "the temporary directory in tarlatan's root",
      { tmpDir: `${tarlatanRoot}/scratch/s.op.x` },
      `${tarlatanRoot}/scratch/s.op.x`,
    ],
    [
      "the temporary directory in the state directory",
      { tmpDir: `${stateDir}/scratch/s.op.x` },
      `${stateDir}/scratch/s.op.x`,
    ],
    [
      "a writable path in tarlatan's root",
      { writablePaths: [`${tarlatanRoot}/cache`] },
      `${tarlatanRoot}/cache`,
    ],
  ])(
    "refuses a grant a denial would cover: %s (review finding F6)",
    (_name, override, path) => {
      expect(
        claudeTestSettings(identity, [], { ...tests, ...override }),
      ).toEqual(Result.fail(new ProfilePathUnsafe({ path })))
    },
  )

  // Correction 3, F4: the template's own rule accepts `.` and `..`
  // components, so each of these rendered before.
  it.each([
    [
      "a launcher through ..",
      { launcher: "/Users/o/state/../other/tl-test.sh" },
      "/Users/o/state/../other/tl-test.sh",
    ],
    [
      "a launch file through .",
      { launchFile: "/Users/o/state/./tl-test.json" },
      "/Users/o/state/./tl-test.json",
    ],
    [
      "a temporary directory through .. into the state directory",
      { tmpDir: "/Users/o/scratch/../state/new" },
      "/Users/o/scratch/../state/new",
    ],
    [
      "a writable path ending in ..",
      { writablePaths: ["/Users/o/.cache/bun/.."] },
      "/Users/o/.cache/bun/..",
    ],
  ])(
    "refuses a path with a dot component: %s (correction 3, F4)",
    (_name, override, path) => {
      expect(
        claudeTestSettings(identity, [], { ...tests, ...override }),
      ).toEqual(Result.fail(new ProfilePathUnsafe({ path })))
    },
  )

  it("refuses a dot component before admission too (correction 3, F4)", () => {
    const path = "/Users/o/.cache/../.claude"
    expect(
      testProfileRefusal(identity, [], { ...plan, writablePaths: [path] }),
    ).toEqual(Option.some(new ProfilePathUnsafe({ path })))
  })

  it("leaves the template's own rule for the worktree it binds", () => {
    const dotted: RecordedGitIdentity = {
      ...identity,
      path: "/Users/o/wt/./dogfood",
    }
    expect(Result.isSuccess(claudeEditingSettings(dotted, []))).toBe(true)
  })

  // Owner's ruling R1 (correction 3, F1): a denied directory written in
  // another case still covers what lies in it.
  it.each([
    [
      "the worktree in the state directory in another case",
      { path: "/Users/o/State/worktree" },
      {},
      "/Users/o/State/worktree",
    ],
    [
      "the worktree in tarlatan's root in upper case",
      { path: "/USERS/O/TARLATAN-RELEASE/V0.3.0/wt" },
      {},
      "/USERS/O/TARLATAN-RELEASE/V0.3.0/wt",
    ],
    [
      "the temporary directory in the state directory in another case",
      {},
      { tmpDir: "/Users/o/STATE/scratch/x" },
      "/Users/o/STATE/scratch/x",
    ],
    [
      "a writable path in tarlatan's root in another case",
      {},
      { writablePaths: ["/users/o/tarlatan-release/v0.3.0/c"] },
      "/users/o/tarlatan-release/v0.3.0/c",
    ],
  ])("refuses %s (ruling R1)", (_name, identityOverride, override, path) => {
    expect(
      claudeTestSettings({ ...identity, ...identityOverride }, [], {
        ...tests,
        ...override,
      }),
    ).toEqual(Result.fail(new ProfilePathUnsafe({ path })))
  })

  // Owner's ruling R2 (correction 5, finding F2): a spelling through the
  // Data volume names the same directory, so text alone passes each.
  it.each([
    [
      "the worktree in the state directory",
      { path: `${dataVolume}${stateDir}/worktree` },
      {},
      `${dataVolume}${stateDir}/worktree`,
    ],
    [
      "the worktree in tarlatan's root",
      { path: `${dataVolume}${tarlatanRoot}/wt` },
      {},
      `${dataVolume}${tarlatanRoot}/wt`,
    ],
    [
      "the temporary directory in the state directory",
      {},
      { tmpDir: `${dataVolume}${stateDir}/scratch/x` },
      `${dataVolume}${stateDir}/scratch/x`,
    ],
    [
      "a writable path in tarlatan's root",
      {},
      { writablePaths: [`${dataVolume}${tarlatanRoot}/c`] },
      `${dataVolume}${tarlatanRoot}/c`,
    ],
  ])(
    "refuses %s spelled through /System/Volumes/Data, by device and inode " +
      "(ruling R2)",
    (_name, identityOverride, override, path) => {
      const aliased: RecordedGitIdentity = { ...identity, ...identityOverride }
      expect(
        claudeTestSettings(aliased, [], {
          ...tests,
          ...override,
          identityOf: throughDataVolume,
        }),
      ).toEqual(Result.fail(new ProfilePathUnsafe({ path })))
      expect(
        Result.isSuccess(
          claudeTestSettings(aliased, [], { ...tests, ...override }),
        ),
      ).toBe(true)
    },
  )
})
