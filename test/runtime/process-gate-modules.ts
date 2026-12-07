// The process gate's tables, split from process-gate-scan.ts, which re-exports
// every name this file had there: the source text of every module in src/, the
// modules that may start a process, the `process` members each may use and
// the process modules each may import.
import { type RawModule, rawTexts } from "../raw-modules.ts"

/** Every module in src/, by path relative to this directory, as text. */
export const sources = rawTexts(
  import.meta.glob<RawModule>("../../src/**/*.ts", {
    query: "?raw",
    eager: true,
  }),
)

/** The one module that may start git. */
export const gitModule = "../../src/runtime/git.ts"

/** `tl-test`'s group module (dogfood-10 ruling 9). */
export const testGroupModule = "../../src/runtime/test-group.ts"

/** `tl-test`'s holder (dogfood-10 ruling 9). */
export const testHolderModule = "../../src/runtime/test-holder.ts"

/**
 * The removal of a launch's temporary directory (dogfood-11 ruling 8): it
 * runs `/usr/bin/python3` and nothing else, with an empty environment.
 */
export const removeTreeModule = "../../src/runtime/remove-tree.ts"

/**
 * The modules besides git.ts that may start a process: the three of the
 * owner's ruling on A1 (2026-11-19), `tl-test`'s two (dogfood-10 ruling
 * 9) and the removal of a launch's temporary directory (dogfood-11 ruling
 * 8).
 */
export const clientStarters = [
  "../../src/runtime/spawn.ts",
  "../../src/runtime/processes.ts",
  "../../src/runtime/client-version.ts",
  testGroupModule,
  testHolderModule,
  removeTreeModule,
]

/**
 * The CLI's entry module (owner ruling on A1, 2026-11-19), one of the
 * modules in {@link entryMembers}.
 */
export const entryModule = "../../src/facade/main.ts"

/** `tl-test`'s entry module (dogfood-10 ruling 9). */
export const testEntryModule = "../../src/facade/tl-test.ts"

/**
 * The process listing, which reads the launcher's own pid as
 * `process.pid` for the launcher record (dogfood-21 owner ruling,
 * 2026-12-05).
 */
const launcherPidModule = "../../src/runtime/processes.ts"

/**
 * The modules that may reference `process`, each with the members it may
 * read or call, written as a dotted property access (owner ruling on A1,
 * 2026-11-19; dogfood-10 ruling 9; dogfood-21 owner ruling, 2026-12-05).
 * Every other module may name none.
 */
export const entryMembers: Readonly<Record<string, ReadonlyArray<string>>> = {
  [entryModule]: ["argv", "env", "exit"],
  [testEntryModule]: ["argv", "env", "exit"],
  [testGroupModule]: ["kill", "pid", "on", "off"],
  [testHolderModule]: ["kill", "pid", "on", "argv", "exit"],
  [launcherPidModule]: ["pid"],
}

/** The `process` members the module at `path` may use; none for a path the
 * table does not name. */
export const membersAt = (path: string): ReadonlyArray<string> =>
  entryMembers[path] ?? []

export const processModules = [
  "node:child_process",
  "child_process",
  "node:cluster",
  "cluster",
  "bun",
]

/**
 * The process modules each module may import, by path. git.ts keeps the
 * policy it had under B11b, every process module. The owner's ruling on
 * A1 (2026-11-19) lets the three client starters import
 * `node:child_process` and nothing else: not `bun`, `cluster`,
 * `node:cluster` or the unprefixed `child_process` (review B16). Every
 * other module, the entry module included, gets none.
 */
const importPolicy: Readonly<Record<string, ReadonlyArray<string>>> = {
  [gitModule]: processModules,
  ...Object.fromEntries(
    clientStarters.map((path) => [path, ["node:child_process"]]),
  ),
}

/** The process modules the module at `path` may import; none for a path the
 * policy does not name. */
export const permittedImports = (path: string): ReadonlyArray<string> =>
  importPolicy[path] ?? []
