import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { Clients, type Client } from "../../src/domain/clients.ts"
import {
  TaskReviewIntended,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { Success, Unclassified } from "../../src/domain/outcomes.ts"
import {
  claudeReviewClean,
  claudeReview,
} from "../fixtures/clients/claude-review.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import * as messages from "../fixtures/clients/review-incomplete-messages.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import {
  endToEndMillis,
  fakeClaude,
  pins,
  printed,
  script,
} from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import {
  loggedEvents,
  recorded,
  ledgerPath,
} from "./production-harness-ledger.ts"
import { cli, failureTag, succeeded } from "./production-harness-run.ts"
import { openedWith } from "./production-open-check-fixtures.ts"

const configure = (layout: Layout, client: Client, overrides = {}) =>
  writeConfig(
    layout,
    configOf(layout, {
      taskReview: { client, required: true },
      ...overrides,
    }),
  )

const fakeReview = (layout: Layout, lines: ReadonlyArray<string>) => {
  script(
    `${layout.bin}/claude`,
    fakeClaude.replace(printed(claudeSuccess.lines), printed(lines)),
  )
}

const words = (layout: Layout, client?: Client) => [
  "task",
  "review",
  layout.taskFile,
  ...(client === undefined ? [] : ["--client", client]),
]

const lastIntent = (layout: Layout) =>
  Effect.flatMap(loggedEvents(layout), (events) =>
    Effect.fromOption(Arr.findLast(events, Schema.is(TaskReviewIntended))),
  )

const lastRecord = (layout: Layout) =>
  Effect.flatMap(loggedEvents(layout), (events) =>
    Effect.fromOption(Arr.findLast(events, Schema.is(TaskReviewRecorded))),
  )

const review = (layout: Layout, client?: Client) =>
  Effect.gen(function* () {
    yield* succeeded(layout, words(layout, client), withHome(layout))
    return yield* lastRecord(layout)
  })

const configuredAndOverrides = (layout: Layout) =>
  Effect.gen(function* () {
    fakeReview(layout, claudeReviewClean.lines)
    configure(layout, Clients.Claude, {
      pins: { ...pins, [Clients.Codex]: "unverified" },
    })
    yield* succeeded(layout, ["worktree", "create"])
    const next = yield* succeeded(layout, ["next"])
    expect(next.out.join("\n")).toContain("task review <task file>: allowed")
    yield* succeeded(layout, words(layout))
    expect((yield* lastIntent(layout)).client).toBe(Clients.Claude)
    expect(recorded(layout, "claude-launches")).toBe("ran\n")
    expect(recorded(layout, "codex-launches")).toBeUndefined()
    expect(existsSync(`${layout.state}/codex-home`)).toBe(false)
    expect(existsSync(layout.home)).toBe(false)
    configure(layout, Clients.Codex)
    const refusedNext = yield* succeeded(layout, ["next"])
    expect(refusedNext.out.join("\n")).toContain("CodexLoginMissing")
    const refused = yield* cli(layout, words(layout))
    expect(failureTag(refused)).toBe("CodexLoginMissing")
    yield* succeeded(layout, words(layout, Clients.Claude))
    expect((yield* lastIntent(layout)).client).toBe(Clients.Claude)
    configure(layout, Clients.Claude)
    plantedCodexLogin(layout.state)
    yield* review(layout, Clients.Codex)
    expect((yield* lastIntent(layout)).client).toBe(Clients.Codex)
    expect(recorded(layout, "codex-launches")).toBe("ran\n")
    configure(layout, Clients.Codex)
    const allowedNext = yield* succeeded(layout, ["next"])
    expect(allowedNext.out.join("\n")).toContain(
      "task review <task file>: allowed",
    )
    yield* review(layout)
    expect(recorded(layout, "codex-launches")).toBe("ran\nran\n")
  })

const onlyClaude = (layout: Layout) =>
  Effect.gen(function* () {
    fakeReview(layout, claudeReviewClean.lines)
    configure(layout, Clients.Claude, {
      pins: { [Clients.Claude]: pins[Clients.Claude] },
      clients: {
        implementer: Clients.Claude,
        corrector: Clients.Claude,
        reviewer: Clients.Claude,
      },
    })
    yield* succeeded(layout, ["worktree", "create"])
    const before = yield* loggedEvents(layout)
    const refused = yield* cli(layout, words(layout, Clients.Codex))
    expect(failureTag(refused)).toBe("ClientUnpinned")
    expect(refused.err.join("\n")).toContain("the task reviewer")
    expect(yield* loggedEvents(layout)).toEqual(before)
    expect(recorded(layout, "codex-launches")).toBeUndefined()
    const reviewed = yield* review(layout)
    const { run } = yield* openedWith(layout)
    expect(run.err.join("\n")).toContain(
      `task review: ${reviewed.opId} claude Success at HEAD`,
    )
  })

const mixed = (first: Client, second: Client) => (layout: Layout) =>
  Effect.gen(function* () {
    configure(layout, Clients.Claude)
    yield* succeeded(layout, ["worktree", "create"])
    plantedCodexLogin(layout.state)
    fakeReview(layout, claudeReviewClean.lines)
    yield* review(layout, first)
    const latest = yield* review(layout, second)
    expect(latest.outcome).toEqual(new Success())
    fakeReview(layout, claudeReview(messages.incompleteWithFindings).lines)
    const stopped = yield* succeeded(layout, words(layout, Clients.Claude))
    expect((yield* lastRecord(layout)).outcome).toBeInstanceOf(Unclassified)
    expect(stopped.err.join("\n")).toContain(
      "run the checks the reviewer could not",
    )
    expect(stopped.err.join("\n")).toContain("--include <file>")
    const { run } = yield* openedWith(layout)
    expect(run.err.join("\n")).toContain(
      `task review: ${latest.opId} ${second} Success at HEAD`,
    )
    const status = yield* succeeded(layout, ["task", "status", layout.taskFile])
    const text = status.out.join("\n")
    expect(text).toContain(`review ${latest.opId} ${second} Success`)
    expect(text).toContain("claude Unclassified")
    expect(text).toContain("codex Success")
    const json = yield* succeeded(layout, [
      "task",
      "status",
      layout.taskFile,
      "--json",
    ])
    expect(json.out.join("\n")).toContain('"client": "claude"')
    expect(json.out.join("\n")).toContain('"client": "codex"')
  })

const unreadableLedger = (layout: Layout) =>
  Effect.gen(function* () {
    configure(layout, Clients.Claude)
    fakeReview(layout, claudeReviewClean.lines)
    yield* succeeded(layout, ["worktree", "create"])
    writeFileSync(ledgerPath(layout), "not a database")
    yield* succeeded(layout, words(layout))
    expect((yield* lastIntent(layout)).client).toBe(Clients.Claude)
  })

const badFlags = (layout: Layout) =>
  Effect.gen(function* () {
    for (const flags of [
      ["--client"],
      ["--client", "gpt"],
      ["--client", Clients.Claude, "--client", Clients.Codex],
    ]) {
      const run = yield* cli(layout, [...words(layout), ...flags])
      expect(run.status).toBe(2)
    }
  })

describe("task review client selection through the production CLI", () => {
  it.effect(
    "uses configuration and each override, with next agreement",
    () => withLayout(configuredAndOverrides),
    endToEndMillis,
  )
  it.effect(
    "opens with only Claude pinned and refuses the unpinned override",
    () => withLayout(onlyClaude),
    endToEndMillis,
  )
  it.effect(
    "selects a later Claude review across clients",
    () => withLayout(mixed(Clients.Codex, Clients.Claude)),
    endToEndMillis,
  )
  it.effect(
    "selects a later Codex review across clients",
    () => withLayout(mixed(Clients.Claude, Clients.Codex)),
    endToEndMillis,
  )
  it.effect(
    "ignores an unreadable ledger for Claude",
    () => withLayout(unreadableLedger),
    endToEndMillis,
  )
  it.effect(
    "returns usage exit 2 on invalid client flags",
    () => withLayout(badFlags),
    endToEndMillis,
  )
})
