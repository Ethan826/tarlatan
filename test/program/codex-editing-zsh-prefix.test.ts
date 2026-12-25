// Dogfood-52 part 1 (ruling 1), through Program with the fake Codex: for
// a Codex implement and a Codex correct, each with and without test
// commands, and with `TMPPREFIX` and the temporary variables planted in
// tarlatan's own environment, the client's whole environment is today's
// (the reviewer's own, `TMPDIR`, `TMP` and `TEMP` set to the launch's
// temporary directory) plus `TMPPREFIX` set to `<TMPDIR>/zsh`, and the
// `config.toml` the client found published is the whole profile for that
// same directory, `TMPPREFIX` right after `TEMP`. The directory is the one
// found on disk under the scratch root while the client ran, so a launch
// naming the stand-in or any path nobody made fails. Counterexamples: the
// variable missing from one launch, set to the directory itself or
// inherited; another variable added; only one of the two places changed;
// a profile naming the stand-in or another launch's directory; a line
// moved. New behavior; at 5b7029b neither place sets `TMPPREFIX`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { realpathSync } from "node:fs"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { codexOnlyClients, withScratch } from "./codex-editing-fixtures.ts"
import {
  editingCycle,
  type EditorScripts,
  expectedProfile,
  inheriting,
  over,
  planted,
  type Seen,
} from "./editing-zsh-prefix-fixtures.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { testLayout, withTestCommands } from "./test-launch-fixtures.ts"

/** The Codex editor's scripts; its launches need a waiver. */
const codexScripts: EditorScripts = {
  implementer: codexReview("Wrote the greeting."),
  corrector: codexReview("Named Ada."),
  waive: true,
}

/** The Codex editor without test commands, `planted` inherited. */
const withoutTests = (harness: Harness) => {
  const parent = { PATH: "/usr/bin", HOME: "/home/owner", ...planted }
  return {
    harness: over(harness, inheriting(withScratch(harness), parent)),
    path: "/usr/bin",
    scratch: `${harness.dir}/scratch`,
  }
}

/** The Codex editor with test commands, `planted` inherited. */
const withTests = (harness: Harness) => {
  const tested = withTestCommands(harness, { environment: planted })
  const layout = testLayout(harness)
  return {
    harness: tested,
    path: tested.context.capabilities.parentEnvironment.PATH ?? "",
    scratch: layout.scratchRoot,
  }
}

/** Where one cycle's launches ran: its setup, state and session. */
interface Cycle {
  readonly setup: { readonly path: string; readonly scratch: string }
  readonly stateDir: string
  readonly sessionId: string
}

/**
 * The session's directories under the scratch root while one launch ran,
 * read from the file system: those named `<sessionId>.`, which leaves out
 * the root's own `removed` area.
 */
const sessionDirectories = (seen: Seen, cycle: Cycle) => {
  const prefix = `${realpathSync(cycle.setup.scratch)}/${cycle.sessionId}.`
  const isSessions = (dir: string) => dir.startsWith(prefix)
  return seen.made.filter(isSessions)
}

/**
 * One launch's whole environment and profile, as written out, against
 * the one session directory that existed under the scratch root while it
 * ran (the stand-in, never made, is never among them); gives that
 * directory.
 */
const launchedWithPrefix = (seen: Seen, cycle: Cycle) => {
  const made = sessionDirectories(seen, cycle)
  expect(made).toHaveLength(1)
  const tmp = made[0] ?? ""
  const homes = codexHomePaths(cycle.stateDir)
  const { setup } = cycle
  expect(seen.env).toEqual({
    PATH: setup.path,
    HOME: homes.home,
    CODEX_HOME: homes.codexHome,
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    TMPPREFIX: `${tmp}/zsh`,
  })
  expect(seen.config).toEqual(
    Option.some(expectedProfile(homes.codexHome, tmp)),
  )
  return tmp
}

/** Both launches of a cycle under `setup` set and publish the prefix. */
const bothLaunches =
  (setup: (harness: Harness) => ReturnType<typeof withoutTests>) =>
  (base: Harness) =>
    Effect.gen(function* () {
      const chosen = setup(base)
      const { harness } = chosen
      const seen = yield* editingCycle(harness, codexScripts)
      expect(seen).toHaveLength(2)
      const cycle: Cycle = {
        setup: chosen,
        stateDir: harness.context.settings.stateDir,
        sessionId: yield* sessionIdOf(harness),
      }
      const checkedLaunch = (each: Seen) => launchedWithPrefix(each, cycle)
      const tmps = seen.map(checkedLaunch)
      expect(new Set(tmps).size).toBe(2)
    })

describe("a Codex editing launch's zsh prefix (dogfood-52 ruling 1)", () => {
  it.effect(
    "implement and correct without test commands",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        bothLaunches(withoutTests),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "implement and correct with test commands",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        bothLaunches(withTests),
      ),
    repositoryHarnessMillis,
  )
})
