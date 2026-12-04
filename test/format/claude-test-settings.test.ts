// The editing profile with test commands (dogfood-11 ruling 5; design
// "The profile"): the whole rendered settings object, written out, so a
// rule added, dropped or moved fails; the second guard; and the
// two-argument template left as it was.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option, Result } from "effect"
import type { IdentityLookup } from "../../src/domain/path-containment.ts"
import type { ConfiguredTestCommand } from "../../src/domain/test-commands.ts"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import {
  CheckCommandRefused,
  claudeEditingSettings,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import {
  claudeTestSettings,
  type TestProfileInput,
  type TestProfilePlan,
  testProfileRefusal,
  TestCommandRefused,
} from "../../src/format/claude-test-settings.ts"

const worktree = "/Users/o/wt/dogfood"
const gitDir = "/Users/o/repo/.git/worktrees/dogfood"
const commonDir = "/Users/o/repo/.git"
const identity: RecordedGitIdentity = { path: worktree, gitDir, commonDir }

const stateDir = "/Users/o/state"
const launcher = `${stateDir}/tl-test.sh`
const launchFile = `${stateDir}/tl-test.json`
const tarlatanRoot = "/Users/o/tarlatan-release/v0.3.0"
const tmpDir = "/Users/o/.tarlatan/scratch/s-1.op-2.Ab3xYz"
const bunCache = "/Users/o/.cache/bun"

/** An identity lookup in which nothing exists: only text decides, as before ruling R2 reached the guard. */
const noIdentity: IdentityLookup = () => Option.none()

/** The macOS Data volume's prefix, under which `/Users/o` is also `/System/Volumes/Data/Users/o`. */
const dataVolume = "/System/Volumes/Data"

/** Every ordinary spelling an identity was handed out for, its position the inode. */
const spellings: Array<string> = []

/** A path without the Data volume's prefix. */
const ordinary = (path: string): string =>
  path.startsWith(`${dataVolume}/`) ? path.slice(dataVolume.length) : path

/** The inode of an ordinary spelling, handed out on first use. */
const inodeOf = (spelling: string): number => {
  if (!spellings.includes(spelling)) spellings.push(spelling)
  return spellings.indexOf(spelling)
}

/**
 * An identity lookup in which every path exists and a path under the Data
 * volume's prefix is the entry its ordinary spelling names, as a firmlink
 * makes it (owner's ruling R2; correction 5, finding F2).
 */
const throughDataVolume: IdentityLookup = (path) =>
  Option.some({ device: 1n, inode: BigInt(inodeOf(ordinary(path))) })

const unit: ConfiguredTestCommand = {
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 120,
  maxFiles: 50,
  writablePaths: [bunCache],
}

/** The additions of one launch: two `writablePaths` entries with one real path, which renders once. */
const tests: TestProfileInput = {
  testCommands: [unit],
  launcher,
  launchFile,
  stateDir,
  tarlatanRoot,
  tmpDir,
  writablePaths: [bunCache, bunCache],
  identityOf: noIdentity,
}

/** The launch's additions without the temporary directory, as known before admission. */
const plan: TestProfilePlan = {
  testCommands: [unit],
  launcher,
  launchFile,
  stateDir,
  tarlatanRoot,
  writablePaths: [bunCache],
  identityOf: noIdentity,
}

/** The whole profile with one check command and the launch's additions, written out. */
const expectedProfile = {
  permissions: {
    defaultMode: "dontAsk",
    disableBypassPermissionsMode: "disable",
    allow: [
      `Read(/${worktree}/**)`,
      `Edit(/${worktree}/**)`,
      "Bash(git status)",
      "Bash(git status *)",
      "Bash(git diff)",
      "Bash(git diff *)",
      "Bash(bun run verify)",
      `Bash(${launcher} *)`,
    ],
    deny: [
      `Edit(/${worktree}/.git)`,
      `Edit(/${worktree}/**/CLAUDE.md)`,
      `Edit(/${worktree}/**/CLAUDE.local.md)`,
      `Edit(/${worktree}/**/AGENTS.md)`,
      `Edit(/${worktree}/**/.claude/**)`,
      `Edit(/${worktree}/**/.codex/**)`,
      `Edit(/${worktree}/**/.mcp.json)`,
      `Edit(/${worktree}/**/.gitattributes)`,
      `Edit(/${worktree}/**/.gitmodules)`,
      "Bash(git commit)",
      "Bash(git commit *)",
      "Bash(git push)",
      "Bash(git push *)",
      "Bash(git config)",
      "Bash(git config *)",
      "Bash(curl)",
      "Bash(curl *)",
      "WebFetch",
      "WebSearch",
    ],
  },
  sandbox: {
    enabled: true,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    autoAllowBashIfSandboxed: false,
    filesystem: {
      denyWrite: [
        `${worktree}/.git`,
        `${worktree}/CLAUDE.md`,
        `${worktree}/CLAUDE.local.md`,
        `${worktree}/AGENTS.md`,
        `${worktree}/.claude`,
        `${worktree}/.codex`,
        `${worktree}/.mcp.json`,
        `${worktree}/.gitattributes`,
        `${worktree}/.gitmodules`,
        commonDir,
        gitDir,
        launcher,
        launchFile,
        stateDir,
        tarlatanRoot,
      ],
      allowWrite: [bunCache, tmpDir],
    },
    network: { allowedDomains: [] },
  },
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
}

describe("claudeTestSettings (dogfood-11 ruling 5)", () => {
  it("renders the whole profile: the launcher rule last, allowWrite sorted and unique, denyWrite extended", () => {
    expect(claudeTestSettings(identity, ["bun run verify"], tests)).toEqual(
      Result.succeed(
        `${Formatter.formatJson(expectedProfile, { space: 2 })}\n`,
      ),
    )
  })

  it("gives the same bytes for the same inputs", () => {
    expect(claudeTestSettings(identity, [], tests)).toEqual(
      claudeTestSettings(identity, [], tests),
    )
  })

  it("leaves the two-argument template as it was", () => {
    const without = Result.getOrElse(
      claudeEditingSettings(identity, ["bun run verify"]),
      () => "",
    )
    expect(without).not.toContain("tl-test")
    expect(without).not.toContain("allowWrite")
  })

  it("refuses a test command the decoder would refuse, as a second guard", () => {
    expect(
      claudeTestSettings(identity, [], {
        ...tests,
        testCommands: [{ ...unit, command: ["curl", "x"] }],
      }),
    ).toEqual(
      Result.fail(
        new TestCommandRefused({
          reason: 'the test command at index 0 ("unit") runs curl',
        }),
      ),
    )
  })

  it.each([
    [
      "the launcher",
      { launcher: "/Users/o/state dir/tl-test.sh" },
      "/Users/o/state dir/tl-test.sh",
    ],
    [
      "the temporary directory",
      { tmpDir: "/Users/o/scratch/a*b" },
      "/Users/o/scratch/a*b",
    ],
    [
      "a writable path",
      { writablePaths: ["/Users/o/.cache/a(b)"] },
      "/Users/o/.cache/a(b)",
    ],
  ])("refuses an unplain path: %s", (_name, override, path) => {
    expect(claudeTestSettings(identity, [], { ...tests, ...override })).toEqual(
      Result.fail(new ProfilePathUnsafe({ path })),
    )
  })

  it("refuses a worktree inside the state directory", () => {
    const inside: RecordedGitIdentity = {
      ...identity,
      path: `${stateDir}/worktree`,
    }
    expect(claudeTestSettings(inside, [], tests)).toEqual(
      Result.fail(new ProfilePathUnsafe({ path: `${stateDir}/worktree` })),
    )
  })

  it("refuses a worktree inside tarlatan's root, which the profile denies writing (review finding F6)", () => {
    const inside: RecordedGitIdentity = {
      ...identity,
      path: `${tarlatanRoot}/wt`,
    }
    expect(claudeTestSettings(inside, [], tests)).toEqual(
      Result.fail(new ProfilePathUnsafe({ path: `${tarlatanRoot}/wt` })),
    )
    expect(testProfileRefusal(inside, [], plan)).toEqual(
      Option.some(new ProfilePathUnsafe({ path: `${tarlatanRoot}/wt` })),
    )
  })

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
    "refuses %s spelled through /System/Volumes/Data, by device and inode (ruling R2)",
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

  it("refuses before admission a worktree spelled through /System/Volumes/Data in the state directory (ruling R2)", () => {
    const aliased: RecordedGitIdentity = {
      ...identity,
      path: `${dataVolume}${stateDir}/worktree`,
    }
    expect(
      testProfileRefusal(aliased, [], {
        ...plan,
        identityOf: throughDataVolume,
      }),
    ).toEqual(Option.some(new ProfilePathUnsafe({ path: aliased.path })))
    expect(testProfileRefusal(aliased, [], plan)).toEqual(Option.none())
  })

  it("renders the whole profile when the identities show nothing denied", () => {
    expect(
      claudeTestSettings(identity, ["bun run verify"], {
        ...tests,
        identityOf: throughDataVolume,
      }),
    ).toEqual(
      Result.succeed(
        `${Formatter.formatJson(expectedProfile, { space: 2 })}\n`,
      ),
    )
  })

  it("refuses an invalid pattern range as the decoder does (review finding F5)", () => {
    expect(
      claudeTestSettings(identity, [], {
        ...tests,
        testCommands: [{ ...unit, files: ["t/[z-a].ts"] }],
      }),
    ).toEqual(
      Result.fail(
        new TestCommandRefused({
          reason:
            'the test command at index 0 ("unit") has the file pattern "t/[z-a].ts", which cannot be compiled',
        }),
      ),
    )
  })
})

describe("testProfileRefusal before admission (ruling 3; review finding F3)", () => {
  it("passes what the profile would render", () => {
    expect(testProfileRefusal(identity, ["bun run verify"], plan)).toEqual(
      Option.none(),
    )
  })

  it("refuses an unplain writable real path, a refused test command and a check command, as the profile would", () => {
    const spaced = "/Users/o/.cache/b u n"
    expect(
      testProfileRefusal(identity, [], { ...plan, writablePaths: [spaced] }),
    ).toEqual(Option.some(new ProfilePathUnsafe({ path: spaced })))
    expect(
      claudeTestSettings(identity, [], { ...tests, writablePaths: [spaced] }),
    ).toEqual(Result.fail(new ProfilePathUnsafe({ path: spaced })))
    expect(
      testProfileRefusal(identity, [], {
        ...plan,
        testCommands: [{ ...unit, command: ["curl"] }],
      }),
    ).toEqual(
      Option.some(
        new TestCommandRefused({
          reason: 'the test command at index 0 ("unit") runs curl',
        }),
      ),
    )
    expect(testProfileRefusal(identity, ["git commit"], plan)).toEqual(
      Option.some(new CheckCommandRefused({ command: "git commit" })),
    )
  })

  it("refuses a writable path in the state directory", () => {
    expect(
      testProfileRefusal(identity, [], {
        ...plan,
        writablePaths: [`${stateDir}/c`],
      }),
    ).toEqual(Option.some(new ProfilePathUnsafe({ path: `${stateDir}/c` })))
  })

  it("refuses a check command first, as the template does", () => {
    expect(claudeTestSettings(identity, ["git commit"], tests)).toEqual(
      Result.fail(new CheckCommandRefused({ command: "git commit" })),
    )
  })
})
