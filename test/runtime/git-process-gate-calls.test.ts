// The git process gate's cases for calls: in `remove-tree.ts` a spawn with an
// environment other than `{}` is flagged and one with `env: {}` passes; the
// process modules may import only `node:child_process`, so `bun`, `cluster`
// and a `require` of `child_process` are flagged; and `git.ts` keeps its own
// policy, binding `child_process` only as a named spawn import.
// Split from git-process-gate.test.ts; its full header is in
// git-process-gate.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { findingsAt } from "./process-gate-scan.ts"
import {
  gitModule,
  removeTreeModule,
  testGroupModule,
  testHolderModule,
} from "./process-gate-modules.ts"
import {
  spawnModule,
  processesModule,
  versionModule,
} from "./git-process-gate-fixtures.ts"

describe("process gate must-fail cases", () => {
  it.each([
    ["a variable", `spawn(python, args, { cwd, env, stdio })`],
    ["an inherited one", `spawn(python, args, { cwd, env: parent, stdio })`],
    [
      "one with a member",
      `spawn(python, args, { cwd, env: { PATH: "/usr/bin" }, stdio })`,
    ],
    [
      "an inherited one under a quoted name",
      `spawn(python, args, { cwd, "env": parent, stdio })`,
    ],
    [
      "one with a member under a quoted name",
      `spawn(python, args, { cwd, "env": { PATH: "/usr/bin" }, stdio })`,
    ],
  ])(
    "flags in remove-tree.ts an environment other than {}: %s",
    (_name, text) => {
      expect(findingsAt(removeTreeModule, text)).toEqual([
        "spawn with an environment other than {}",
      ])
    },
  )

  it(
    "passes in remove-tree.ts a process start like its own, with env: " + "{}",
    () => {
      const text =
        `import { spawn } from "node:child_process"; spawn(python, ` +
        `args, { cwd, env: {}, stdio })`
      expect(findingsAt(removeTreeModule, text)).toEqual([])
      expect(
        findingsAt(
          removeTreeModule,
          `spawn(python, args, { cwd, "env": {}, stdio })`,
        ),
      ).toEqual([])
      expect(
        findingsAt(
          versionModule,
          `spawn(client, args, { cwd, env: parent, stdio })`,
        ),
      ).toEqual([])
    },
  )

  it.each(
    [
      spawnModule,
      processesModule,
      versionModule,
      testGroupModule,
      testHolderModule,
      removeTreeModule,
    ].flatMap((path) => [
      [path, `import { spawn } from "bun"`, ["imports bun"]],
      [path, `export { spawn } from "bun"`, ["imports bun"]],
      [path, `const cluster = await import("cluster")`, ["imports cluster"]],
      [path, `import cluster from "node:cluster"`, ["imports node:cluster"]],
      [path, `const cp = require("child_process")`, ["imports child_process"]],
    ]),
  )(
    "flags in %s, which may import only node:child_process: %s",
    (path, text, expected) => {
      expect(findingsAt(path, text)).toEqual(expected)
    },
  )

  it.each([
    `import { spawn } from "bun"`,
    `import cluster from "node:cluster"`,
    `import { spawn } from "child_process"`,
  ])("keeps git.ts's B11b policy, which passes %j", (text) => {
    expect(findingsAt(gitModule, text)).toEqual([])
  })

  it(
    "lets git.ts require child_process no longer, since review F1 binds it " +
      "only as a named spawn import",
    () => {
      expect(
        findingsAt(gitModule, `const cp = require("child_process")`),
      ).toEqual(["binds child_process other than as a named spawn import"])
    },
  )

  it.each([
    `import { Effect } from "effect"`,
    `import { Database } from "bun:sqlite"`,
    `const env = { PATH: "/usr/bin:/bin" }; spawn("git", [], { cwd, env, ` +
      `stdio })`,
    `const value = record.process`,
  ])("passes %j in git.ts", (text) => {
    expect(findingsAt(gitModule, text)).toEqual([])
  })
})
