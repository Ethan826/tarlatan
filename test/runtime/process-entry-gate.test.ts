// The process gate's two narrowings of "any reference to `process`"
// (git-process-gate.test.ts states the gate). First, the table of modules
// that may name `process` members, as dotted property accesses and
// nothing else (owner ruling on A1, 2026-11-19; dogfood-10 ruling 9):
// src/facade/main.ts and src/facade/tl-test.ts `argv`, `env` and `exit`;
// src/runtime/test-group.ts `kill`, `pid`, `on` and `off`;
// src/runtime/test-holder.ts `kill`, `pid`, `on`, `argv` and `exit`;
// src/runtime/processes.ts `pid` (dogfood-21 owner ruling, 2026-12-05).
// The same text anywhere else is flagged, and so is any other member in
// these five. Second, the name of an ambient `declare const` or
// `declare var` declaration is not a reference (owner ruling,
// 2026-11-20), so src/facade/process.d.ts may declare the global; every
// use of the name, in that file or any other, still counts.
import { describe, expect, it } from "@effect/vitest"
import { findingsAt, processFindings } from "./process-gate-scan.ts"
import {
  entryMembers,
  entryModule,
  sources,
  testEntryModule,
  testGroupModule,
  testHolderModule,
} from "./process-gate-modules.ts"

describe("the entry module's process members (owner ruling on A1)", () => {
  const entry =
    `const code = await run(main(process.argv.slice(2), ` +
    `process.env)); process.exit(code)`

  it(
    "scans the entry module, which reads process.argv and process.env and " +
      "calls process.exit",
    () => {
      const text = sources[entryModule] ?? ""
      expect(text).toContain("process.argv")
      expect(text).toContain("process.env")
      expect(text).toContain("process.exit")
    },
  )

  it(
    "passes process.argv, process.env and process.exit in the entry " +
      "module",
    () => {
      expect(findingsAt(entryModule, entry)).toEqual([])
    },
  )

  it("flags the same three members in any other module", () => {
    expect(processFindings(entry, [], false, [])).toEqual([
      "references process",
      "references process",
      "references process",
    ])
  })

  it.each([
    ["another member", `process.cwd()`],
    ["a member read by index", `process["argv"]`],
    ["process passed on whole", `run(process)`],
    ["process aliased", `const proc = process; proc.exit(1)`],
    ["a destructured member", `const { argv } = process`],
  ])("flags %s in the entry module", (_name, text) => {
    expect(findingsAt(entryModule, text)).toEqual(["references process"])
  })

  it("flags the Bun global in the entry module", () => {
    expect(findingsAt(entryModule, `Bun.exit(1)`)).toEqual(["references Bun"])
  })

  it("flags a process import in the entry module", () => {
    expect(
      findingsAt(entryModule, `import { spawn } from "node:child_process"`),
    ).toEqual(["imports node:child_process"])
  })
})

describe(
  "tl-test's modules and their process members (dogfood-10 ruling " + "9)",
  () => {
    it("lists exactly the five modules with their members", () => {
      expect(entryMembers).toEqual({
        [entryModule]: ["argv", "env", "exit"],
        [testEntryModule]: ["argv", "env", "exit"],
        [testGroupModule]: ["kill", "pid", "on", "off"],
        [testHolderModule]: ["kill", "pid", "on", "argv", "exit"],
        // dogfood-21 owner ruling, 2026-12-05: the launcher's own pid.
        "../../src/runtime/processes.ts": ["pid"],
      })
    })

    it.each([
      [testEntryModule, "process.argv", "process.env", "process.exit"],
      [testGroupModule, "process.kill", "process.on", "process.off"],
      [testHolderModule, "process.pid", "process.on", "process.exit"],
    ])("scans %s, which uses its members", (path, ...members) => {
      const text = sources[path] ?? ""
      expect(members.filter((member) => !text.includes(member))).toEqual([])
      expect(findingsAt(path, text)).toEqual([])
    })

    it.each([
      [
        testEntryModule,
        `process.exit(process.argv.length + Object.keys(process.env).length)`,
      ],
      [
        testGroupModule,
        `process.kill(-group, "SIGKILL"); process.on("SIGTERM", f); ` +
          `process.off("SIGTERM", f); process.pid`,
      ],
      [
        testHolderModule,
        `process.kill(-process.pid, "SIGKILL"); process.on("SIGTERM", f); ` +
          `process.exit(process.argv.length)`,
      ],
    ])("passes the members of %s there", (path, text) => {
      expect(findingsAt(path, text)).toEqual([])
    })

    it.each([
      ["src/runtime/spawn.ts", "../../src/runtime/spawn.ts"],
      ["src/runtime/processes.ts", "../../src/runtime/processes.ts"],
      ["the CLI's entry", entryModule],
      ["tl-test's entry", testEntryModule],
      ["a module the table does not name", "../../src/program/test-run.ts"],
    ])("flags process.kill in %s", (_name, path) => {
      expect(findingsAt(path, `process.kill(-group, "SIGKILL")`)).toEqual([
        "references process",
      ])
    })

    it.each([entryModule, testEntryModule, testGroupModule, testHolderModule])(
      "flags process.cwd in %s",
      (path) => {
        expect(findingsAt(path, `process.cwd()`)).toEqual([
          "references process",
        ])
      },
    )

    it.each([
      [testGroupModule, `process.exit(1)`],
      [testGroupModule, `process.argv`],
      [testHolderModule, `process.off("SIGTERM", f)`],
      [testHolderModule, `process.env.PATH`],
      [testEntryModule, `process.on("SIGTERM", f)`],
    ])("flags in %s a member outside its list: %s", (path, text) => {
      expect(findingsAt(path, text)).toEqual(["references process"])
    })
  },
)

describe("an ambient declaration of process (owner ruling, 2026-11-20)", () => {
  const declared = `declare const process: Process;`

  it.each([
    ["declare const", `declare const process: Process`],
    ["declare var", `declare var process: Process`],
  ])("passes the name of a %s declaration alone", (_name, text) => {
    expect(processFindings(text, [], false)).toEqual([])
  })

  it.each([
    ["process aliased", `${declared} const proc = process`],
    ["another member", `${declared} process.cwd()`],
  ])("flags %s in a module that also declares process", (_name, text) => {
    expect(processFindings(text, [], false)).toEqual(["references process"])
  })

  it.each([
    ["a declaration without declare", `const process = { argv: [] }`],
    ["a declare let", `declare let process: Process`],
    [
      "a declaration ambient only inside declare global",
      `declare global { const process: Process }`,
    ],
  ])("flags the name of %s", (_name, text) => {
    expect(processFindings(text, [], false)).toEqual(["references process"])
  })
})
