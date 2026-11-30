// A review through the CLI (dogfood-9): production launches the fake
// `codex` with ruling 2's argv, `--` before the brief, and the reviewer's
// own environment (no CODEX_* or OPENAI_* from tarlatan's, HOME and
// CODEX_HOME in the state directory's Codex home); the fake writes its
// rollout under that CODEX_HOME, and batch F records it. A review over a
// state directory with no Codex home makes the home, 0700, and is refused
// with the login command; tarlatan never logs in.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { existsSync, lstatSync } from "node:fs"
import { LogPosition, ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { codexReviewArgv } from "../../src/domain/profiles.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import {
  cli,
  endToEndMillis,
  failureTag,
  type Layout,
  openedSession,
  openedSessionWithoutHome,
  recorded,
  succeeded,
  withLayout,
} from "./production-harness.ts"

/** How long a test's log read waits for a writer, in milliseconds. */
const busyMillis = 1_000

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** Owner read, write and search only. */
const privateMode = 0o700

/** Tarlatan's environment in these tests adds Codex's and the OpenAI client's variables. */
const leakingEnvironment = { CODEX_HOME: "/home/owner/.codex", CODEX_API_KEY: "k", OPENAI_API_KEY: "o" }

/** Every event in the layout's log, in order. */
const loggedEvents = (layout: Layout) =>
  Effect.scoped(
    Effect.flatMap(openProjectLog(`${layout.state}/log.sqlite`, busyMillis), (log) =>
      Effect.map(log.readFrom(LogPosition.make(0)), (logged) => Arr.map(logged, (entry) => entry.event)),
    ),
  )

const reviewsControlled = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      yield* succeeded(layout, ["review", "--waive", "--attest"], { env: leakingEnvironment })
      const lines = String.split(recorded(layout, "codex-argv") ?? "", "\n")
      const lastMessageFile = Option.getOrElse(
        Option.flatMap(Arr.findFirstIndex(lines, isLastMessageFlag), (flag) => Arr.get(lines, flag + 1)),
        () => "",
      )
      const beforeBrief = Arr.drop(Arr.dropRight(codexReviewArgv({ brief: "", lastMessageFile }), 1), 1)
      expect(Arr.take(lines, beforeBrief.length)).toEqual(beforeBrief)
      expect(Arr.get(lines, beforeBrief.length - 1)).toEqual(Option.some("--"))
      expect(Option.exists(Arr.get(lines, beforeBrief.length), String.isNonEmpty)).toBe(true)
      expect(recorded(layout, "codex-env")).toBe(`CODEX_HOME=${paths.codexHome}\nHOME=${paths.home}\n`)
      const rollouts = Arr.filter(yield* loggedEvents(layout), Schema.is(ReviewRolloutRecorded))
      expect(rollouts).toMatchObject([{ threadId: codexThreadId }])
      expect(Option.exists(Arr.head(rollouts), (rollout) => String.startsWith(`${paths.sessions}/`)(rollout.sourcePath))).toBe(
        true,
      )
    }),
  )

/** Whether an argv element is the flag before the final message's file. */
const isLastMessageFlag = (element: string) => element === "--output-last-message"

const missingHomeMadeAndLoginAsked = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const paths = codexHomePaths(layout.state)
      yield* openedSessionWithoutHome(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      expect(existsSync(paths.root)).toBe(false)
      const run = yield* cli(layout, ["review", "--waive", "--attest"])
      expect(run.status).toBe(1)
      expect(failureTag(run)).toBe("CodexLoginMissing")
      expect(Arr.join(run.err, "\n")).toContain("cli_auth_credentials_store")
      expect(recorded(layout, "codex-launches")).toBeUndefined()
      expect(Arr.map([paths.root, paths.home, paths.codexHome], modeOf)).toEqual([privateMode, privateMode, privateMode])
    }),
  )

/** The permission bits of the entry at `path`, read without following a link. */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

describe("review through the CLI (dogfood-9)", () => {
  it.effect("launches codex with ruling 2's argv and the reviewer's environment, and records its rollout", reviewsControlled, endToEndMillis)
  it.effect("makes a missing Codex home and refuses the review with the login command", missingHomeMadeAndLoginAsked, endToEndMillis)
})
