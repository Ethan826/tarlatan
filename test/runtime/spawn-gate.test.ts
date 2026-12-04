// The process gate's must-fail cases on reaching and calling a process
// function (dogfood-15, owner rulings 1 and 4, and its review F1), split
// from git-process-gate.test.ts, which states every rule of the gate and
// its blind spots. No module imports or calls `execFile`; no `spawn`
// passes `maxBuffer`, `timeout` or `killSignal`, or holds anything but
// plain properties in its options object; `node:child_process` is bound
// only as a named import of `spawn`, no process function is reached as a
// property, and the name `spawn` is used only as a callee. On `main` the
// per-module cases cover all seven process modules (dogfood-16, review
// I3), `tl-test`'s two and the removal's included.
import { describe, expect, it } from "@effect/vitest"
import {
  findingsAt,
  gitModule,
  processFindings,
  removeTreeModule,
  testGroupModule,
  testHolderModule,
} from "./process-gate-scan.ts"

const spawnModule = "../../src/runtime/spawn.ts"
const processesModule = "../../src/runtime/processes.ts"
const versionModule = "../../src/runtime/client-version.ts"

/** Every module that may start a process: git.ts and the six that may import only `node:child_process`. */
const processModules = [
  gitModule,
  spawnModule,
  processesModule,
  versionModule,
  testGroupModule,
  testHolderModule,
  removeTreeModule,
]

describe("process gate must-fail cases", () => {
  it.each(
    [...processModules, "../../src/runtime/child-output.ts"].flatMap((path) => [
      [
        path,
        `import { execFile } from "node:child_process"`,
        "imports execFile",
      ],
      [
        path,
        `import { execFile as run } from "node:child_process"`,
        "imports execFile",
      ],
      [
        path,
        `export { execFile } from "node:child_process"`,
        "imports execFile",
      ],
      [path, `execFile(file, args, { cwd, env }, cb)`, "calls execFile"],
      [path, `(execFile)(file, args, { cwd, env }, cb)`, "calls execFile"],
      [path, `((execFile))(file, args, { cwd, env }, cb)`, "calls execFile"],
      [
        path,
        `childProcess.execFile(file, args, { cwd, env }, cb)`,
        "calls execFile",
      ],
    ]),
  )(
    "flags execFile in %s, which no module may use: %s",
    (path, text, expected) => {
      expect(findingsAt(path, text)).toContain(expected)
    },
  )

  it.each(["maxBuffer", "timeout", "killSignal"])(
    "flags a spawn with %s, even in a module that may start one",
    (option) => {
      const text = `spawn(file, args, { cwd, env, ${option}: bound, stdio })`
      expect(findingsAt(processesModule, text)).toEqual([
        `spawn with ${option}`,
      ])
      expect(
        findingsAt(
          gitModule,
          `spawn("git", args, { cwd, env, "${option}": bound, stdio })`,
        ),
      ).toEqual([`spawn with ${option}`])
      expect(
        findingsAt(processesModule, `spawn(file, args, { cwd, env, stdio })`),
      ).toEqual([])
    },
  )

  it.each(["maxBuffer", "timeout", "killSignal"])(
    "flags a spawn with %s in remove-tree.ts, beside its empty environment",
    (option) => {
      expect(
        findingsAt(
          removeTreeModule,
          `spawn(python, args, { cwd, env: {}, ${option}: bound, stdio })`,
        ),
      ).toEqual([`spawn with ${option}`])
    },
  )

  it.each([
    ["a spread before env", `spawn(file, args, { ...opts, env })`],
    ["a spread after env", `spawn(file, args, { cwd, env, ...opts })`],
    ["a computed key", `spawn(file, args, { cwd, env, [key]: value })`],
    [
      "a getter",
      `spawn(file, args, { cwd, env, get timeout() { return bound } })`,
    ],
    ["a setter", `spawn(file, args, { cwd, env, set timeout(value) {} })`],
    [
      "a method",
      `spawn(file, args, { cwd, env, killSignal() { return "SIGKILL" } })`,
    ],
    ["a numeric key", `spawn(file, args, { cwd, env, 0: value })`],
  ])(
    "flags a spawn whose options hold %s, though env is written",
    (_name, text) => {
      expect(findingsAt(versionModule, text)).toEqual([
        "spawn options with a spread, computed key, getter or method",
      ])
    },
  )

  const binds = "binds node:child_process other than as a named spawn import"

  it.each([
    [
      "a namespace call with a spread and a timeout",
      `import * as childProcess from "node:child_process"; childProcess.spawn(file, args, { ...opts, env, timeout: 1 })`,
      [binds, "reaches spawn as a property"],
    ],
    [
      "execFile destructured under an alias from an import()",
      `const { execFile: run } = await import("node:child_process"); run(file, args, { env }, cb)`,
      ["imports execFile", binds],
    ],
    [
      "a default import",
      `import childProcess from "node:child_process"`,
      [binds],
    ],
    [
      "a namespace import",
      `import * as childProcess from "node:child_process"`,
      [binds],
    ],
    [
      "an aliased spawn",
      `import { spawn as run } from "node:child_process"`,
      [binds, "references spawn other than by calling it"],
    ],
    [
      "another named import",
      `import { fork } from "node:child_process"`,
      [binds],
    ],
    [
      "spawn beside a default import",
      `import childProcess, { spawn } from "node:child_process"`,
      [binds],
    ],
    ["a bare import", `import "node:child_process"`, [binds]],
    ["a re-export", `export { spawn } from "node:child_process"`, [binds]],
    [
      "a re-export of everything",
      `export * from "node:child_process"`,
      [binds],
    ],
    [
      "an import()",
      `const childProcess = await import("node:child_process")`,
      [binds],
    ],
    [
      "a require",
      `const childProcess = require("node:child_process")`,
      [binds],
    ],
    [
      "an import-equals require",
      `import childProcess = require("node:child_process")`,
      [binds],
    ],
  ])(
    "flags %s in a module that may import node:child_process",
    (_name, text, expected) => {
      expect(findingsAt(processesModule, text)).toEqual(expected)
    },
  )

  it.each(processModules)(
    "flags a namespace import of node:child_process in %s, as in every module that may import it",
    (path) => {
      expect(
        findingsAt(path, `import * as childProcess from "node:child_process"`),
      ).toEqual([binds])
    },
  )

  it.each([
    [
      "a member call",
      `childProcess.spawn(file, args, { cwd, env })`,
      ["reaches spawn as a property"],
    ],
    [
      "an element call",
      `childProcess["spawn"](file, args, { cwd, env })`,
      ["reaches spawn as a property"],
    ],
    [
      "an element call of execFile",
      `childProcess["execFile"](file, args, { cwd, env }, cb)`,
      ["calls execFile", "reaches execFile as a property"],
    ],
    [
      "an uncalled member",
      `const run = childProcess.spawn`,
      ["reaches spawn as a property"],
    ],
    [
      "a direct spawn with a timeout getter",
      `spawn(file, args, { cwd, env, get timeout() { return 1 } })`,
      ["spawn options with a spread, computed key, getter or method"],
    ],
    [
      "spawn held under another name",
      `const run = spawn; run(file, args, { cwd, env, timeout: 1 })`,
      ["references spawn other than by calling it"],
    ],
    [
      "spawn passed on",
      `start(spawn)`,
      ["references spawn other than by calling it"],
    ],
    [
      "spawn in parentheses",
      `(spawn)(file, args, { cwd, env })`,
      ["references spawn other than by calling it"],
    ],
    [
      "spawn's own call",
      `spawn.call(undefined, file, args, { cwd, env, timeout: 1 })`,
      ["references spawn other than by calling it"],
    ],
    [
      "a parameter named spawn",
      `const start = (spawn: Start) => 0`,
      ["references spawn other than by calling it"],
    ],
    [
      "spawn destructured",
      `const { spawn } = childProcess`,
      ["references spawn other than by calling it"],
    ],
  ])("flags %s, in any module", (_name, text, expected) => {
    expect(findingsAt(versionModule, text)).toEqual(expected)
    expect(processFindings(text, [], false)).toEqual(expected)
  })

  it("passes the same spawn without a spread", () => {
    expect(
      findingsAt(versionModule, `spawn(file, args, { cwd, env, stdio })`),
    ).toEqual([])
  })
})
