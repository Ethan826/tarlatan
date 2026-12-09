// Dogfood-33 owner ruling R2: the Codex reviewer's `HOME`, in a session
// review and a task review, is `<tmp>/home`, made with mode 0700 inside
// the launch's temporary directory before Codex starts and removed with
// it. It overrides both the inherited `HOME` and the Codex home's
// `home/`; `CODEX_HOME` is unchanged. Counterexamples: `HOME` left at
// `<stateDir>/codex-home/home` (read-only under the profile, where
// Vitest 5.1 writes its API token); `HOME` named but not made, or made
// wider than 0700; the inherited `HOME` winning; the directory left after
// the review. New behavior.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { existsSync, lstatSync } from "node:fs"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { temporaryDirectories, tmpDirIn } from "./review-tmpdir-harness.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** Tarlatan's environment, with an owner's `HOME` the review overrides. */
const parent = { PATH: "/usr/bin", HOME: "/home/owner" }

/** What the client saw of its `HOME` while it ran. */
interface SeenHome {
  readonly home: string
  readonly directory: boolean
  readonly mode: number
}

/** `harness` with `parent` as tarlatan's environment. */
const withParent = (harness: Harness): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      parentEnvironment: parent,
    },
  },
})

/** A clean review that records what it sees of its `HOME` into `seen`. */
const seeingHome = (seen: Array<SeenHome>) => ({
  ...codexReviewClean,
  alongside: (launch: ClientLaunch) => {
    const home = launch.env.HOME ?? "/nowhere"
    const there = existsSync(home)
    seen.push({
      home,
      directory: there && lstatSync(home).isDirectory(),
      mode: there ? lstatSync(home).mode & 0o777 : 0,
    })
  },
})

/** The only launch's temporary directory; empty when there is none. */
const lastTmp = (harness: Harness) =>
  Option.getOrElse(
    tmpDirIn(Option.getOrUndefined(Arr.last(harness.client.launches))),
    () => "",
  )

/** Asserts the review's `HOME` was `<tmp>/home`, made 0700, then removed. */
const expectHomeIn = (harness: Harness, seen: ReadonlyArray<SeenHome>) => {
  const tmp = lastTmp(harness)
  const launch = Option.getOrUndefined(Arr.last(harness.client.launches))
  expect(tmp).not.toBe("")
  expect(seen).toEqual([{ home: `${tmp}/home`, directory: true, mode: 0o700 }])
  expect(launch?.env.HOME).toBe(`${tmp}/home`)
  expect(launch?.env.CODEX_HOME).toBe(codexHomePaths(harness.dir).codexHome)
  expect(existsSync(`${tmp}/home`)).toBe(false)
  expect(temporaryDirectories(`${harness.dir}/scratch`)).toEqual([])
}

const sessionReviewHome = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withParent(base)
    yield* afterImplement(harness)
    const seen: Array<SeenHome> = []
    yield* reviewed(harness, seeingHome(seen))
    expectHomeIn(harness, seen)
  })

const taskReviewHome = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withParent(base)
    yield* opened(harness)
    const seen: Array<SeenHome> = []
    yield* reviewedTask(harness, seeingHome(seen))
    expectHomeIn(harness, seen)
  })

describe("the Codex reviewer's HOME (ruling R2)", () => {
  it.effect(
    "a session review's HOME is <tmp>/home, 0700 while Codex runs",
    () => withHarness({ repository: true }, sessionReviewHome),
    repositoryHarnessMillis,
  )
  it.effect("a task review's HOME is <tmp>/home, 0700 while Codex runs", () =>
    withHarness({}, taskReviewHome),
  )
})
