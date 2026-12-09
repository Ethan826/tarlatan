// A review through the CLI (dogfood-9): production launches the fake
// `codex` with ruling 2's argv, `--` before the brief, and the reviewer's
// own environment (no CODEX_* or OPENAI_* from tarlatan's, CODEX_HOME in
// the state directory's Codex home and, since owner ruling R2, HOME the
// launch's `<tmp>/home`); the fake writes its
// rollout under that CODEX_HOME, and batch F records it. A review over a
// state directory with no Codex home makes the home, 0700, and is refused
// with the login command; tarlatan never logs in.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { LogPosition, ReviewRolloutRecorded } from "../../src/domain/events.ts"
import {
  codexReviewArgv,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import { shellWord } from "../../src/format/shell-word.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import { expectedLoginLine } from "./codex-home-fixtures.ts"
import {
  cli,
  failureTag,
  openedSession,
  openedSessionWithoutHome,
  succeeded,
} from "./production-harness-run.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { recorded } from "./production-harness-ledger.ts"
import { withHome } from "./production-harness-home.ts"

/** How long a test's log read waits for a writer, in milliseconds. */
const busyMillis = 1_000

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** Owner read, write and search only. */
const privateMode = 0o700

/**
 * Where the recorded argv's profile arguments start: the recording holds
 * the arguments after the executable, so `exec` is at 0 and `-c`
 * approval at 1 and 2; the three `-c` pairs follow at 3, immediately
 * before `-m` (check C5). Their bytes are checked independently in
 * `review-tmpdir-argv.test.ts` (dogfood-33 ruling 8).
 */
const permissionsFrom = 3

/** The temporary directory the profile's `write` grant names in `lines`. */
const writableIn = (lines: ReadonlyArray<string>): string =>
  Option.getOrElse(
    Option.flatMap(Arr.get(lines, permissionsFrom + 3), (grant) =>
      Option.fromNullishOr(/,"([^"]+)"="write"\}$/.exec(grant)?.[1]),
    ),
    () => "",
  )

/**
 * Tarlatan's environment in these tests adds Codex's and the OpenAI client's
 * variables.
 */
const leakingEnvironment = {
  CODEX_HOME: "/home/owner/.codex",
  CODEX_API_KEY: "k",
  OPENAI_API_KEY: "o",
}

/** Every event in the layout's log, in order. */
const loggedEvents = (layout: Layout) =>
  Effect.scoped(
    Effect.flatMap(
      openProjectLog(`${layout.state}/log.sqlite`, busyMillis),
      (log) =>
        Effect.map(log.readFrom(LogPosition.make(0)), (logged) =>
          Arr.map(logged, (entry) => entry.event),
        ),
    ),
  )

const reviewsControlled = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout, { env: leakingEnvironment }),
      )
      const lines = String.split(recorded(layout, "codex-argv") ?? "", "\n")
      const lastMessageFile = Option.getOrElse(
        Option.flatMap(Arr.findFirstIndex(lines, isLastMessageFlag), (flag) =>
          Arr.get(lines, flag + 1),
        ),
        () => "",
      )
      const beforeBrief = Arr.drop(
        Arr.dropRight(
          codexReviewArgv({
            brief: "",
            lastMessageFile,
            model: verifiedReviewProfile.model,
            permissions: Arr.take(Arr.drop(lines, permissionsFrom), 6),
          }),
          1,
        ),
        1,
      )
      expect(Arr.take(lines, beforeBrief.length)).toEqual(beforeBrief)
      expect(Arr.get(lines, beforeBrief.length - 1)).toEqual(Option.some("--"))
      expect(
        Option.exists(Arr.get(lines, beforeBrief.length), String.isNonEmpty),
      ).toBe(true)
      expect(writableIn(lines)).not.toBe("")
      expect(recorded(layout, "codex-env")).toBe(
        `CODEX_HOME=${paths.codexHome}\nHOME=${writableIn(lines)}/home\n`,
      )
      const rollouts = Arr.filter(
        yield* loggedEvents(layout),
        Schema.is(ReviewRolloutRecorded),
      )
      expect(rollouts).toMatchObject([{ threadId: codexThreadId }])
      expect(
        Option.exists(Arr.head(rollouts), (rollout) =>
          String.startsWith(`${paths.sessions}/`)(rollout.sourcePath),
        ),
      ).toBe(true)
    }),
  )

/** Whether an argv element is the flag before the final message's file. */
const isLastMessageFlag = (element: string) =>
  element === "--output-last-message"

/**
 * The POSIX temporary directory, whose canonical path needs no shell quoting or
 * JSON escape.
 */
const posixTemporary = "/tmp"

/**
 * Whether `path` is one shell word as it is, so the login line writes it bare
 * and JSON leaves it alone.
 */
const isPlain = (path: string) => shellWord(path) === path

/**
 * The canonical temporary directory when its path is plain, otherwise the
 * canonical `/tmp` (dogfood-9b finding F2): the raw-stderr test needs a
 * state directory whose login line JSON shows unchanged, whatever `TMPDIR`
 * holds. Only this test uses it; the shared harness keeps `TMPDIR`.
 */
const plainParent = () => {
  const preferred = realpathSync(tmpdir())
  return isPlain(preferred) ? preferred : realpathSync(posixTemporary)
}

/**
 * Runs `use` with a fresh, empty state directory under a plain parent, removed
 * afterwards.
 */
const inPlainStateDir = <A, E>(
  use: (stateDir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${plainParent()}/tarlatan-plain-state-`)),
    ),
    use,
    (stateDir) =>
      Effect.sync(() => {
        rmSync(stateDir, { recursive: true, force: true })
      }),
  )

/**
 * `layout` with its configuration pointed at `stateDir` as the state directory.
 */
const withStateDir = (layout: Layout, stateDir: string): Layout => {
  const moved: Layout = { ...layout, state: stateDir }
  writeConfig(moved, configOf(moved))
  return moved
}

const missingHomeMadeAndLoginAsked = () =>
  withLayout((shared) =>
    inPlainStateDir((stateDir) =>
      Effect.gen(function* () {
        const layout = withStateDir(shared, stateDir)
        const paths = codexHomePaths(layout.state)
        expect(Arr.map([paths.home, paths.codexHome], isPlain)).toEqual([
          true,
          true,
        ])
        yield* openedSessionWithoutHome(layout)
        yield* succeeded(layout, ["implement", "--waive"])
        expect(existsSync(paths.root)).toBe(false)
        const run = yield* cli(layout, ["review", "--waive", "--attest"])
        const rawError = Arr.join(run.err, "\n")
        expect(run.status).toBe(1)
        expect(failureTag(run)).toBe("CodexLoginMissing")
        expect(rawError).toContain("cli_auth_credentials_store")
        expect(rawError).toContain(
          `HOME=${paths.home} CODEX_HOME=${paths.codexHome} codex -c ` +
            `cli_auth_credentials_store=file login`,
        )
        expect(rawError).toContain(JSON.stringify(expectedLoginLine(paths)))
        expect(recorded(layout, "codex-launches")).toBeUndefined()
        expect(
          Arr.map([paths.root, paths.home, paths.codexHome], modeOf),
        ).toEqual([privateMode, privateMode, privateMode])
      }),
    ),
  )

/**
 * The permission bits of the entry at `path`, read without following a link.
 */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

describe("review through the CLI (dogfood-9)", () => {
  it.effect(
    "launches codex with ruling 2's argv and the reviewer's environment, " +
      "and records its rollout",
    reviewsControlled,
    endToEndMillis,
  )
  it.effect(
    "makes a missing Codex home and refuses the review with the login command",
    missingHomeMadeAndLoginAsked,
    endToEndMillis,
  )
})
