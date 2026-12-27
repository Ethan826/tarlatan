// Dogfood-38 ruling 2, Program injects the implementation: production's
// publishes, the binding and the launcher take Program's one flush.
// Runtime keeps a `stateFiles` constant that flushes with fsync alone,
// for reads and for tests; this guard reads src/ as text and fails when a
// Program module other than the two that only read imports it, or when a
// production site stops naming Program's flush. Counterexample: a
// production publish left on the fsync-only constant. New behavior; at
// the base (v0.3.7) production-capabilities.ts imports the constant, so
// the first test fails there with no stub.
import { describe, expect, it } from "@effect/vitest"
import { sources } from "../runtime/process-gate-modules.ts"

/** An import of Runtime's `stateFiles` value from a Program module. */
const importsRuntimeStateFiles =
  /import \{[^}]*\bstateFiles\b[^}]*\} from "\.\.\/runtime\/state-files\.ts"/

/** The Program modules that may: each only reads through it. */
const readers = [
  "../../src/program/production-target.ts",
  "../../src/program/status-state-reads.ts",
]

const textOf = (path: string) => sources[path] ?? ""

describe("production flushes through Program's flush (ruling 2)", () => {
  it("only the reading modules import Runtime's fsync-only stateFiles", () => {
    const importers = Object.entries(sources)
      .filter(([path]) => path.startsWith("../../src/program/"))
      .filter(([, text]) => importsRuntimeStateFiles.test(text))
      .map(([path]) => path)
      .sort()
    expect(importers).toEqual(readers)
  })

  it.each(readers)("%s publishes nothing", (path) => {
    expect(textOf(path)).not.toBe("")
    expect(textOf(path)).not.toMatch(/\.publish(Private)?\(/)
  })

  it("the capabilities publish through productionStateFiles", () => {
    expect(textOf("../../src/program/production-capabilities.ts")).toMatch(
      /const stateFiles = productionStateFiles\n/,
    )
  })

  it("the binding and the launcher take productionFlush", () => {
    expect(textOf("../../src/program/target-binding.ts")).toMatch(
      /createExclusiveWith\(productionFlush\)\(/,
    )
    expect(textOf("../../src/program/test-launch-writing.ts")).toMatch(
      /writeLauncherWith\(productionFlush\)\(/,
    )
  })

  it("production's flush is built from the host platform, once", () => {
    const wiring = textOf("../../src/program/production-flush.ts")
    expect(wiring).toMatch(/flushOn\(hostPlatform, calls\)/)
    expect(wiring).toMatch(
      /productionFlush: Flush = productionFlushWith\(productionFlushCalls\)/,
    )
    expect(wiring).toMatch(/stateFilesWith\(productionFlush\)/)
  })
})
