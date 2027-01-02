// Only the final handoff is classified, and examples in code are harmless.
// Since 0.3.19 a marker in bold, in a list or in a quote stops the step.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Success, Unclassified } from "../../src/domain/outcomes.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import {
  codexReview,
  codexCompletedLines,
} from "../fixtures/clients/codex-events.ts"
import {
  exitedWith,
  type ClientScript,
} from "../fixtures/clients/fake-client.ts"
import { codexOnlyClients, withScratch } from "./codex-editing-fixtures.ts"
import { implemented } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

const marker = "Work incomplete: proofs failed"

const controls = [
  `\`\`\`\n${marker}\n\`\`\``,
  `- \`\`\`text\n  ${marker}\n  \`\`\``,
  `    ${marker}`,
  "Work incomplete:   ",
  "",
  "Done.",
]

/** Markers that Markdown surrounds (0.3.19). */
const surrounded = [
  "**Work incomplete:** proofs failed",
  `- ${marker}`,
  `> ${marker}`,
  `> Quoted paragraph\n${marker}`,
]

const earlierClaude = {
  type: "assistant",
  message: { content: [{ type: "text", text: marker }] },
}

const claudeEarlier: ClientScript = {
  ...claudeReview("Done."),
  lines: [
    ...claudeReview(marker).lines,
    JSON.stringify(earlierClaude),
    ...claudeReview("Done.").lines.slice(-1),
  ],
}

const claudeAbsent: ClientScript = {
  lines: [
    JSON.stringify(earlierClaude),
    '{"type":"result","subtype":"success","is_error":false,"num_turns":1}',
  ],
  exit: exitedWith(0),
}

const earlierCodex = JSON.stringify({
  type: "item.completed",
  item: { id: "item_1", type: "agent_message", text: marker },
})

const codexEarlier: ClientScript = {
  ...codexReview("Done."),
  lines: [earlierCodex, ...codexCompletedLines],
}

const codexAbsent: ClientScript = {
  lines: codexEarlier.lines,
  exit: exitedWith(0),
}

const claudeOutcome =
  (script: ClientScript, marked = false) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      const result = yield* implemented(harness, script)
      expect(result.outcome).toEqual(
        marked ? new Unclassified() : new Success(),
      )
    })

const codexOutcome = (script: ClientScript) => (plain: Harness) =>
  Effect.gen(function* () {
    const harness = { ...plain, context: withScratch(plain) }
    yield* opened(harness)
    const result = yield* implemented(harness, script, true)
    expect(result.outcome).toEqual(new Success())
  })

describe("editor marker controls", () => {
  for (const message of controls) {
    it.effect(`Claude succeeds with ${JSON.stringify(message)}`, () =>
      withHarness({}, claudeOutcome(claudeReview(message))),
    )
  }
  for (const message of surrounded) {
    it.effect(`Claude is stopped by ${JSON.stringify(message)}`, () =>
      withHarness({}, claudeOutcome(claudeReview(message), true)),
    )
  }
  it.effect("Claude reads a marker after CRLF", () =>
    withHarness({}, claudeOutcome(claudeReview(`Stopped.\r\n${marker}`), true)),
  )
  for (const [name, script] of [
    ["earlier output", claudeEarlier],
    ["absent result text", claudeAbsent],
  ] as const) {
    it.effect(`Claude succeeds with ${name}`, () =>
      withHarness({}, claudeOutcome(script)),
    )
  }
  for (const [name, script] of [
    ["earlier output", codexEarlier],
    ["absent final message", codexAbsent],
    ["empty final message", codexReview("")],
  ] as const) {
    it.effect(
      `Codex succeeds with ${name}`,
      () =>
        withHarness(
          { repository: true, clients: codexOnlyClients },
          codexOutcome(script),
        ),
      repositoryHarnessMillis,
    )
  }
})
