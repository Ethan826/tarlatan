// Dogfood-33 rulings 1 to 4 through the CLI's `main`, the production
// wiring: with `reviewerCacheVariables` configured, a session review and
// a task review each launch Codex with the argv written out independently
// (review-tmpdir-argv-bytes.ts; review F5), the temporary directory made
// 0700 and its variables set, the two configured names at
// `<tmp>/cache/<NAME>`, every value overriding the one tarlatan inherited;
// changing only the list leaves the target binding's bytes unchanged; and
// with `ledgerDir` set and `HOME` unset a Codex review is refused with the
// editor's `homeUnset`, no Codex launched. The fake Codex records its whole
// environment and its temporary directory's mode as it runs.
// Counterexamples: a cache variable unset or two sharing a path; an
// inherited `TMPDIR` winning; the cache list entering the binding; a
// fallback to the system temporary directory. New behavior; at the base
// (fe5c0d1) the key is refused as unknown and a review sets no `TMPDIR`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Record, String as Str } from "effect"
import { readFileSync, realpathSync } from "node:fs"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { bindingPath } from "../../src/program/target-binding.ts"
import {
  endToEndMillis,
  fakeCodex,
  script,
} from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { recorded } from "./production-harness-ledger.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import { expectedArgv } from "./review-tmpdir-argv-bytes.ts"
import { scratchVariables } from "./review-tmpdir-fixtures.ts"

/** The names the configuration lists. */
const cacheNames = ["GOCACHE", "GOLANGCI_LINT_CACHE"]

/** Values tarlatan inherits, each of which the review must override. */
const inherited = {
  TMPDIR: "/inherited/tmp",
  TMP: "/inherited/tmp",
  TEMP: "/inherited/tmp",
  TMPPREFIX: "/inherited/zsh",
  XDG_CACHE_HOME: "/inherited/cache",
  xcrun_db: "/inherited/xcrun_db",
  GOCACHE: "/inherited/go",
  GOLANGCI_LINT_CACHE: "/inherited/lint",
}

/**
 * The fake Codex, which first records, on any run but `--version`, its
 * whole environment and the mode of its `TMPDIR` as `ls -ld` shows it,
 * which reads the same on macOS and on Linux (review F3: BSD's
 * `stat -f %Lp` means something else to GNU `stat`); the first ten
 * characters, before any `@` or `+` macOS adds.
 */
const recordingCodex = fakeCodex.replace(
  "#!/bin/sh\n",
  "#!/bin/sh\n" +
    'if [ "$1" != "--version" ]; then ' +
    'env > "$FAKE_RECORD/codex-full-env"; ' +
    'ls -ld "$TMPDIR" | cut -c1-10 > "$FAKE_RECORD/codex-tmp-mode"; fi\n',
)

/** A directory with its owner's read, write and search alone, as `ls`. */
const privateDirectoryListing = "drwx------\n"

/**
 * Asserts the last Codex run's argv, as the fake recorded it (the
 * arguments after the executable, one per line), against the bytes
 * written out independently in review-tmpdir-argv-bytes.ts, up to the
 * `--` before the brief, whose own lines follow (review F5).
 */
const argvIsExpected = (layout: Layout, tmp: string) => {
  const lines = Str.split(recorded(layout, "codex-argv") ?? "", "\n")
  const lastMessage = Option.getOrElse(
    Arr.get(lines, lines.indexOf("--output-last-message") + 1),
    () => "",
  )
  const expected = expectedArgv({
    codexHome: codexHomePaths(layout.state).codexHome,
    tmp,
    lastMessage,
    brief: "",
  })
  const beforeBrief = Arr.dropRight(Arr.drop(expected, 1), 1)
  expect(Arr.take(lines, beforeBrief.length)).toEqual(beforeBrief)
  expect(
    Option.exists(Arr.get(lines, beforeBrief.length), Str.isNonEmpty),
  ).toBe(true)
  expect(lines).not.toContain("--sandbox")
}

/** The configuration with the cache names listed. */
const withCacheNames = (layout: Layout) =>
  writeConfig(layout, configOf(layout, { reviewerCacheVariables: cacheNames }))

/** The environment the fake Codex last recorded, as variables. */
const recordedEnvironment = (layout: Layout) =>
  Record.fromEntries(
    Arr.map(
      Arr.filter(
        Str.split(recorded(layout, "codex-full-env") ?? "", "\n"),
        Str.includes("="),
      ),
      (line) => {
        const at = line.indexOf("=")
        return [line.slice(0, at), line.slice(at + 1)] as const
      },
    ),
  )

/** Asserts the last Codex run's temporary directory and variables. */
const launchedWithScratch = (layout: Layout, prefix: string) => {
  const environment = recordedEnvironment(layout)
  const tmp = environment.TMPDIR ?? ""
  const scratch = realpathSync(`${layout.home}/.tarlatan/scratch`)
  expect(tmp.startsWith(`${scratch}/${prefix}`)).toBe(true)
  const set = Record.filter(environment, (_value, name) => name in inherited)
  expect(set).toEqual(scratchVariables(tmp, cacheNames))
  expect(recorded(layout, "codex-tmp-mode")).toBe(privateDirectoryListing)
  argvIsExpected(layout, tmp)
}

const sessionReviewWired = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, recordingCodex)
      withCacheNames(layout)
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout, { env: inherited }),
      )
      launchedWithScratch(layout, "")
    }),
  )

const taskReviewWired = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, recordingCodex)
      withCacheNames(layout)
      yield* openedSession(layout)
      yield* succeeded(
        layout,
        ["task", "review", layout.taskFile],
        withHome(layout, { env: inherited }),
      )
      launchedWithScratch(layout, "task-review.")
    }),
  )

const bindingUnchanged = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const bound = readFileSync(bindingPath(layout.state), "utf8")
      withCacheNames(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      expect(readFileSync(bindingPath(layout.state), "utf8")).toBe(bound)
    }),
  )

const homeUnsetRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const run = yield* cli(layout, ["review", "--waive", "--attest"])
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "TestLaunchPathRefused",
      ])
      expect(run.err.join("\n")).toContain("HOME is unset")
      expect(recorded(layout, "codex-launches")).toBeUndefined()
    }),
  )

describe("the reviewer's temporary directory through the CLI", () => {
  it.effect(
    "a session review sets the configured cache variables (ruling 3)",
    sessionReviewWired,
    endToEndMillis,
  )
  it.effect(
    "a task review sets the configured cache variables (ruling 3)",
    taskReviewWired,
    endToEndMillis,
  )
  it.effect(
    "the cache list stays out of the target binding (ruling 4)",
    bindingUnchanged,
    endToEndMillis,
  )
  it.effect(
    "with ledgerDir set and HOME unset, a review is refused homeUnset",
    homeUnsetRefused,
    endToEndMillis,
  )
})
