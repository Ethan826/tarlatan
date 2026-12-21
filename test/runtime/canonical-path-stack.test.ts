import { expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { PathUnreadable } from "../../src/domain/worktree-errors.ts"
import { canonicalPathWith } from "../../src/runtime/canonical-path.ts"

it.effect("inspects missing ancestors in order before resolving once", () =>
  Effect.gen(function* () {
    const trace: Array<string> = []
    const canonical = canonicalPathWith({
      exists: (path) =>
        Effect.sync(() => {
          trace.push(`lstat ${path}`)
          return path === "/link"
        }),
      resolve: (path) =>
        Effect.sync(() => {
          trace.push(`realpath ${path}`)
          return "/actual"
        }),
    })
    expect(yield* canonical("/link/a/b/c")).toBe("/actual/a/b/c")
    expect(trace).toEqual([
      "lstat /link/a/b/c",
      "lstat /link/a/b",
      "lstat /link/a",
      "lstat /link",
      "realpath /link",
    ])
  }),
)

it.effect("stops at an unreadable ancestor before resolving", () =>
  Effect.gen(function* () {
    const trace: Array<string> = []
    const failure = new PathUnreadable({ path: "/bad", reason: "denied" })
    const canonical = canonicalPathWith({
      exists: (path) =>
        Effect.suspend(() => {
          trace.push(path)
          return path === "/bad" ? Effect.fail(failure) : Effect.succeed(false)
        }),
      resolve: () => Effect.die("must not resolve"),
    })
    expect(yield* Effect.exit(canonical("/bad/a/b/c"))).toEqual(
      Exit.fail(failure),
    )
    expect(trace).toEqual(["/bad/a/b/c", "/bad/a/b", "/bad/a", "/bad"])
  }),
)
