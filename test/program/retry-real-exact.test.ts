// `retry` over a real repository: it restores the ended attempt exactly, and a
// pre-check refusal appends nothing and leaves the files as they were.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Option,
  Order,
  Schema,
  String as Str,
} from "effect"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import {
  Intended,
  RetryRequested,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtStart } from "../../src/domain/kept-points.ts"
import { OpenNoAttempt } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { RetryRefused } from "../../src/program/session-errors.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { git } from "../runtime/git-repo.ts"
import { commandOf } from "./session-tracing.ts"
import { implemented } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith } from "./session-steps.ts"
import { retried, endedImplement, failureOf } from "./retry-fixtures.ts"

/**
 * The ignore rules the real repository's worktree holds, untracked, before the
 * session opens.
 */
const ignoreRules = "*.log\n"

/** The kept start tree of attempt `opId`, from the log. */
const keptStartOf = (events: ReadonlyArray<ProjectEvent>, opId: OpId) =>
  Effect.fromOption(
    Arr.findFirst(
      Arr.filter(events, Schema.is(SnapshotKept)),
      (kept) => Schema.is(KeptAtStart)(kept.point) && kept.point.opId === opId,
    ),
  )

const restoresExactly = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/.gitignore`, ignoreRules)
    const intent = yield* endedImplement(harness, implemented)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello, world.\n")
    writeFileSync(`${path}/kept.log`, "ignored output\n")
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const kept = yield* keptStartOf(yield* eventsOf(harness), intent.opId)
    const result = yield* retried(harness)
    expect(result).toMatchObject({
      _tag: "StepRetried",
      endedOpId: intent.opId,
    })
    const identity = {
      path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    }
    expect(
      yield* harness.context.capabilities
        .handoffGit(identity)
        .snapshot(harness.base),
    ).toBe(kept.tree)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello.\n")
    expect(readFileSync(`${path}/.gitignore`, "utf8")).toBe(ignoreRules)
    expect(existsSync(`${path}/stray.txt`)).toBe(false)
    expect(readFileSync(`${path}/kept.log`, "utf8")).toBe("ignored output\n")
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    const events = yield* eventsOf(harness)
    expect(
      Option.getOrUndefined(Arr.findLast(events, Schema.is(RetryRequested))),
    ).toMatchObject({
      tree: kept.tree,
      excludeDigest: kept.excludeDigest,
    })
    const state = foldSession(events).state
    expect(state).toBeInstanceOf(OpenNoAttempt)
    expect(state).toMatchObject({
      session: { opened: { baseRevision: harness.base }, corrections: 0 },
    })
    yield* implemented(harness)
    const after = yield* eventsOf(harness)
    const intents = Arr.filter(after, Schema.is(Intended))
    expect(Arr.length(intents)).toBe(2)
    expect(Arr.map(intents, (it) => it.opId)).toEqual(
      Arr.dedupe(Arr.map(intents, (it) => it.opId)),
    )
    const refs = Arr.map(
      Arr.filter(after, Schema.is(SnapshotKept)),
      (it) => it.ref,
    )
    expect(refs).toEqual(Arr.dedupe(refs))
    const listing = yield* git(
      path,
      "for-each-ref",
      "--format=%(refname)",
      "refs/tarlatan/",
    )
    const listed = Arr.filter(Str.split("\n")(listing), Str.isNonEmpty)
    expect(listed).toEqual(Arr.dedupe(listed))
    const relaunched = yield* Effect.fromOption(Arr.get(intents, 1))
    expect(
      Arr.filter(listed, Str.includes(`/${relaunched.opId}/`)),
    ).toHaveLength(2)
    const written = refsWritten(harness.refGitCalls)
    expect(written).toEqual(Arr.dedupe(written))
    expect(Arr.sort(written, Order.String)).toEqual(
      Arr.sort(listed, Order.String),
    )
    expect(Arr.filter(written, Str.includes(`/${intent.opId}/`))).toHaveLength(
      2,
    )
  })

/**
 * The refs the real keeper's `update-ref` calls wrote, in order, from the
 * harness's trace of its git calls; deletions (`-d`) are left out. A ref
 * written twice appears twice, which a ref listing never shows (task
 * review finding F4).
 */
const refsWritten = (
  calls: ReadonlyArray<GitInvocation>,
): ReadonlyArray<string> =>
  Arr.getSomes(Arr.map(calls, (call) => refWrittenBy(commandOf(call))))

/**
 * The ref an `update-ref --no-deref <ref> ...` writes; none for any other
 * command or a deletion.
 */
const refWrittenBy = (args: ReadonlyArray<string>): Option.Option<string> =>
  Arr.contains(args, "update-ref") && !Arr.contains(args, "-d")
    ? Option.flatMap(
        Arr.findFirstIndex(args, (arg) => arg === "--no-deref"),
        (index) => Arr.get(args, index + 1),
      )
    : Option.none()

const realRefusalTouchesNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* endedImplement(harness, implemented)
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const info = `${harness.worktree.commonDir}/info`
    if (!existsSync(info)) mkdirSync(info)
    const exclude = `${info}/exclude`
    writeFileSync(
      exclude,
      `${existsSync(exclude) ? readFileSync(exclude, "utf8") : ""}*.tmp\n`,
    )
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryRefused))
    expect(failureOf(exit)).toMatchObject({
      _tag: "RetryRefused",
      refusal: { paths: [".git/info/exclude"] },
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello, world.\n")
    expect(readFileSync(`${path}/stray.txt`, "utf8")).toBe("partial\n")
  })

describe("retry over a real repository", () => {
  it.effect(
    "restores the ended attempt's start tree exactly, keeps ignored " +
      "files, moves no HEAD, and the relaunch writes new refs",
    () => withHarness({ repository: true }, restoresExactly),
    repositoryHarnessMillis,
  )
  it.effect(
    "a pre-check refusal appends nothing and leaves the files as they were",
    () => withHarness({ repository: true }, realRefusalTouchesNothing),
    repositoryHarnessMillis,
  )
})
