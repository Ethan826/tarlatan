// The process gate's must-fail cases for modules: a namespace or default
// import, an aliased destructuring or a `require` of `node:child_process`, and
// `spawn` reached as a property, held, passed on or given options with a
// spread, computed key, getter or method.
// Split from spawn-gate.test.ts; its full header is in spawn-gate.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { findingsAt, processFindings } from "./process-gate-scan.ts"
import {
  processesModule,
  versionModule,
  processModules,
} from "./spawn-gate-fixtures.ts"

describe("process gate must-fail cases", () => {
  const binds = "binds node:child_process other than as a named spawn import"

  it.each([
    [
      "a namespace call with a spread and a timeout",
      `import * as childProcess from "node:child_process"; ` +
        `childProcess.spawn(file, args, { ...opts, env, timeout: 1 })`,
      [binds, "reaches spawn as a property"],
    ],
    [
      "execFile destructured under an alias from an import()",
      `const { execFile: run } = await import("node:child_process"); ` +
        `run(file, args, { env }, cb)`,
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
    "flags a namespace import of node:child_process in %s, as in every " +
      "module that may import it",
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
