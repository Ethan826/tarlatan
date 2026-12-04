import { describe, expect, it } from "@effect/vitest"
import {
  callsNamed,
  findingsAt,
  gitModule,
  processFindings,
  removeTreeModule,
  sources,
  testGroupModule,
  testHolderModule,
} from "./process-gate-scan.ts"
import {
  spawnModule,
  processesModule,
  versionModule,
} from "./git-process-gate-fixtures.ts"

describe(
  "only the seven process modules start a process, always with an " +
    "explicit environment",
  () => {
    it.each([
      [gitModule, 0, 1],
      [spawnModule, 0, 1],
      [processesModule, 0, 1],
      [versionModule, 0, 1],
      [testGroupModule, 0, 1],
      [testHolderModule, 0, 1],
      [removeTreeModule, 0, 1],
    ])(
      "scans %s with its process calls (scan minimum)",
      (path, execFiles, spawns) => {
        expect(Object.keys(sources).length).toBeGreaterThanOrEqual(40)
        expect(callsNamed("execFile", sources[path] ?? "")).toBe(execFiles)
        expect(callsNamed("spawn", sources[path] ?? "")).toBe(spawns)
      },
    )

    it.each(Object.entries(sources))("%s", (path, text) => {
      expect(findingsAt(path, text)).toEqual([])
    })
  },
)

describe("process gate must-fail cases", () => {
  it.each([
    [
      "an import",
      `import { execFile } from "node:child_process"`,
      ["imports node:child_process", "imports execFile"],
    ],
    [
      "an unprefixed import",
      `import { spawn } from "child_process"`,
      ["imports child_process"],
    ],
    [
      "a type-only import",
      `import type { ChildProcess } from "node:child_process"`,
      ["imports node:child_process"],
    ],
    ["a re-export", `export { spawn } from "bun"`, ["imports bun"]],
    [
      "a dynamic import",
      `const cp = await import("node:child_process")`,
      ["imports node:child_process"],
    ],
    [
      "a require",
      `const cp = require("child_process")`,
      ["imports child_process"],
    ],
    [
      "the Bun global",
      `Bun.spawn(["git"])`,
      ["reaches spawn as a property", "references Bun"],
    ],
    [
      "the parent environment",
      `const home = process.env.HOME`,
      ["references process"],
    ],
  ])("flags %s outside git.ts", (_name, text, expected) => {
    expect(processFindings(text, [], false)).toEqual(expected)
  })

  it.each([
    ["an unclosed import list", `import { execFile from "node:child_process"`],
    ["an unterminated string", `const program = "git`],
    ["a stray brace", `export const run = () => { startGit() }}`],
  ])("flags a module that does not parse: %s", (_name, text) => {
    expect(
      findingsAt(gitModule, text).filter((finding) =>
        finding.startsWith("does not parse:"),
      ),
    ).not.toEqual([])
  })

  it.each([
    ["no options", `execFile("git", [], cb)`],
    [
      "options without env",
      `execFile("git", [], { cwd, encoding: "utf8" }, cb)`,
    ],
    ["options passed by name", `execFile("git", [], options, cb)`],
  ])("flags execFile with %s, even in git.ts", (_name, text) => {
    expect(findingsAt(gitModule, text)).toEqual([
      "calls execFile",
      "execFile without env",
    ])
  })

  it.each([
    ["no options", `spawn("claude", [])`],
    ["options without env", `spawn("claude", [], { cwd, detached: true })`],
    ["options passed by name", `spawn("claude", [], options)`],
  ])(
    "flags spawn with %s, even in a module that may start processes",
    (_name, text) => {
      expect(findingsAt(spawnModule, text)).toEqual(["spawn without env"])
    },
  )

  it.each([
    [
      "execFile",
      `execFile("git", [], { cwd, env, encoding: "utf8" }, cb)`,
      ["calls execFile"],
    ],
    ["spawn", `spawn("git", [], { cwd, env, detached: true, stdio })`, []],
  ])(
    "flags git as the program of %s outside git.ts",
    (_name, text, alsoFound) => {
      expect(findingsAt(spawnModule, text)).toEqual([
        ...alsoFound,
        "runs git outside git.ts",
      ])
    },
  )

  it.each([
    [
      spawnModule,
      `import { spawn } from "node:child_process"; const child = spawn(file, ` +
        `args, { cwd, env: launch.env, detached: true })`,
    ],
    [
      processesModule,
      `import { spawn } from "node:child_process"; spawn(ps, args, { cwd, ` +
        `env: listing, stdio: drainedStdio })`,
    ],
    [
      versionModule,
      `import { spawn } from "node:child_process"; spawn(client, args, { ` +
        `cwd, env, stdio: drainedStdio })`,
    ],
    [
      gitModule,
      `import { spawn } from "node:child_process"; spawn("git", args, { cwd, ` +
        `env, stdio: drainedStdio })`,
    ],
  ])("passes a process start like its own in %s", (path, text) => {
    expect(findingsAt(path, text)).toEqual([])
  })
})
