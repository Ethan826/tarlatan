import { describe, expect, it } from "@effect/vitest"
import { findingsAt, gitModule, removeTreeModule } from "./process-gate-scan.ts"
import {
  processesModule,
  versionModule,
  processModules,
} from "./spawn-gate-fixtures.ts"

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
})
