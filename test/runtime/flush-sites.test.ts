// Dogfood-38 ruling 2, every site (task review F8): the real callers
// flush through the injected capability. A publish flushes its temporary
// file, then its directory; the binding's exclusive creation flushes its
// temporary file, then its directory; the launcher's write flushes the
// launcher. Each recorded flush names what it was opened on, and whether
// its descriptor is a regular file's is read from the descriptor. And no
// module in src/ but the capability's calls or names `node:fs`'s fsync,
// the ambient declaration aside. Counterexamples: a site left on
// `fsyncSync`; a site that drops its flush. New behavior; at the base
// (v0.3.7) the sites take no flush, so the base run needs stubs of
// `stateFilesWith`, `createExclusiveWith`, `writeLauncherWith` and
// `src/runtime/full-flush.ts`.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync } from "node:fs"
import { createExclusiveWith } from "../../src/runtime/binding-file.ts"
import { stateFilesWith } from "../../src/runtime/state-files.ts"
import { writeLauncherWith } from "../../src/runtime/test-launch-files.ts"
import { recordingFlush } from "./flush-spies.ts"
import { callsNamed } from "./process-gate-scan.ts"
import { sources } from "./process-gate-modules.ts"
import { withScratch } from "./scratch-directory.ts"

const bytes = new Uint8Array([0x61, 0x62, 0x63])

/** The one module that may call fsync. */
const capabilityModule = "../../src/runtime/full-flush.ts"

/** The ambient declaration of `fsyncSync`, which is not a call. */
const declarationModule = "../../src/runtime/node-fs-io.d.ts"

const publishFlushes = (dir: string) =>
  Effect.gen(function* () {
    const shared = recordingFlush()
    yield* stateFilesWith(shared.flush).publish(`${dir}/shared`, bytes)
    expect(shared.flushed).toEqual([
      { path: `${dir}/shared.tmp`, isFile: true },
      { path: dir, isFile: false },
    ])
    const owned = recordingFlush()
    yield* stateFilesWith(owned.flush).publishPrivate(`${dir}/owned`, bytes)
    expect(owned.flushed).toEqual([
      { path: `${dir}/owned.tmp`, isFile: true },
      { path: dir, isFile: false },
    ])
    expect(readFileSync(`${dir}/owned`, "utf8")).toBe("abc")
  })

const bindingFlushes = (dir: string) =>
  Effect.gen(function* () {
    const recording = recordingFlush()
    const created = yield* createExclusiveWith(recording.flush)(
      `${dir}/target-binding.json`,
      `${dir}/target-binding.json.7.tmp`,
      bytes,
    )
    expect(created).toBe(true)
    expect(recording.flushed).toEqual([
      { path: `${dir}/target-binding.json.7.tmp`, isFile: true },
      { path: dir, isFile: false },
    ])
    expect(readFileSync(`${dir}/target-binding.json`, "utf8")).toBe("abc")
  })

const launcherFlushes = (dir: string) =>
  Effect.gen(function* () {
    const recording = recordingFlush()
    yield* writeLauncherWith(recording.flush)(`${dir}/tl-test.sh`, "exit 0\n")
    expect(recording.flushed).toEqual([
      { path: `${dir}/tl-test.sh`, isFile: true },
    ])
    expect(readFileSync(`${dir}/tl-test.sh`, "utf8")).toBe("exit 0\n")
  })

describe("every flush site uses the capability (ruling 2)", () => {
  it.effect("a publish flushes its temporary file, then its directory", () =>
    withScratch(publishFlushes),
  )
  it.effect(
    "the binding's creation flushes its temporary file, then its directory",
    () => withScratch(bindingFlushes),
  )
  it.effect("the launcher's write flushes the launcher", () =>
    withScratch(launcherFlushes),
  )
})

describe("node:fs's fsync is called only in the capability's module", () => {
  it("scans every module of src/, the capability's among them", () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(40)
    expect(callsNamed("fsyncSync", sources[capabilityModule] ?? "")).toBe(1)
    expect(sources[declarationModule] ?? "").toMatch(/function fsyncSync\(/)
  })

  it.each(
    Object.entries(sources).filter(([path]) => path !== capabilityModule),
  )("%s calls no fsyncSync", (path, text) => {
    expect(callsNamed("fsyncSync", text)).toBe(0)
    expect(path === declarationModule || !/\bfsyncSync\b/.test(text)).toBe(true)
  })
})
