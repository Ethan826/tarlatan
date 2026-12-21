// The owner's session ruling R1 of 2026-12-09 for dogfood-33, after
// Pinnule's third lost Codex gate (op mxggrddz-s22ldv; probe
// research/live/reviewer-process-probe-2026-12-09.md): the Codex
// reviewer's denial rule, in the Codex session review brief and the task
// review brief, says that process listing is not available, so checks run
// in the foreground, bounded, never watched in the background; that a
// `sh` or `bash` here-document's input goes to a file under `$TMPDIR`
// (zsh's work); and that a check which cannot finish or run for these
// reasons is reported and the review continues, not a denial and not a
// stop, while a denied effect still stops. By owner ruling R6 a command
// that fails because a tool it runs was refused a write, a process list
// or a system service is reported as not runnable in the sandbox, and the
// review continues. Claude's briefs carry none of it. The sentences are
// written out here, independently of denials.ts.
// Counterexamples: the rule in one Codex brief only; the rule reaching a
// Claude brief; the rule's last line no longer the marker's. New
// behavior; at the base (fe5c0d1) no brief names process listing.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
} from "../../src/format/brief.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { taskPathLocation } from "./task-review-path-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

/** Each sentence of the ruling's text, written out, lines joined. */
const sentences = [
  "Process listing (`ps`, `pgrep`, `top`) is not available in the\n" +
    "sandbox, so run each check in the foreground, bounded where you can\n" +
    "(for example `timeout 600 <command>`), and read its output; never\n" +
    "start a check in the background to watch it.",
  "In a `sh` or `bash`\n" +
    "script, write a here-document's input to a file under `$TMPDIR`\n" +
    "instead (zsh's here-documents work).",
  // Owner ruling R6: a tool's refused write, process list or system
  // service makes the check not runnable, reported, not a stop.
  "If a check cannot finish or\n" +
    "cannot run for one of these reasons, or a command fails because a\n" +
    "tool it runs was refused a write, a process list or a system service\n" +
    "outside `$TMPDIR` (a cache, a shim, a token, `ps`), that is not a\n" +
    "denial and not a reason to stop: report that check as not runnable in\n" +
    "the sandbox, with the error, and continue the review; the owner's\n" +
    "check runs the full suite.",
  "A denied effect of your own (a write you aim outside `$TMPDIR`, or at\n" +
    "a protected path) still stops the review, as above.",
  // Owner ruling R4: Xcode tools' cache diagnostics are not a denial.
  "Diagnostics from git, `python3`, `xcrun`, `xcodebuild` or another\n" +
    "Xcode tool, such as a cache file it could not create or a cache or\n" +
    "fs-event warning, are harmless when the command succeeds, and are not\n" +
    "a denial.",
]

/** Distinctive words of each sentence, which no Claude brief may hold. */
const markers = [
  "Process listing",
  "timeout 600",
  "in the background to watch it",
  "here-document",
  "not a reason to stop: report",
  "Xcode tool",
  "xcodebuild",
]

/**
 * The key phrases of owner ruling R6, matched on the text with its line
 * breaks read as spaces, so a rewrap cannot hide them.
 */
const sandboxPhrases = [
  "not runnable in the sandbox",
  "owner's check runs the full suite",
]

/** `text` with each line break read as a space. */
const unwrapped = (text: string): string => text.replaceAll("\n", " ")

const codexReview = reviewBrief({ ...reviewInput, client: Clients.Codex })
const taskReview = taskReviewBrief({
  ...taskPathLocation,
  client: Clients.Codex,
  task: "Add a greeting.",
  includeCopies: [],
  headRevision: tree,
  worktree: new WorktreeClean(),
  rulings: [],
})

const claudeBriefs = [
  { name: "Claude's review brief", text: reviewBrief(reviewInput) },
  {
    name: "Claude's review brief, its client named",
    text: reviewBrief({ ...reviewInput, client: Clients.Claude }),
  },
  {
    name: "Claude's implement brief",
    text: implementBrief({ task: "T.\n", rulings: [], checkCommands: [] }),
  },
  {
    name: "Claude's correct brief",
    text: correctBrief({
      task: "T.\n",
      rulings: [],
      findingsFile: "F.\n",
      priorHandoff: "",
      tree,
      checkCommands: [],
    }),
  },
]

describe("the Codex reviewer's process rule (session ruling R1)", () => {
  it.each([
    { name: "the Codex session review brief", text: codexReview },
    { name: "the task review brief", text: taskReview },
  ])("is in $name, each sentence, before the marker's line", ({ text }) => {
    for (const sentence of sentences) {
      expect(text).toContain(sentence)
    }
    expect(text).toContain(
      "stops the review, as above. If you\n" +
        "stop before the review is done, write the line\n",
    )
    expect(text).toContain(
      "quote, directly before your final JSON block, so the\n" +
        "review is not read as passing.\n\n",
    )
  })

  it.each([
    { name: "the Codex session review brief", text: codexReview },
    { name: "the task review brief", text: taskReview },
  ])("reports a sandbox-refused tool in $name (R6)", ({ text }) => {
    for (const phrase of sandboxPhrases) {
      expect(unwrapped(text)).toContain(phrase)
    }
  })

  it.each(claudeBriefs)("is not in $name", ({ text }) => {
    for (const marker of markers) {
      expect(text).not.toContain(marker)
    }
    for (const phrase of sandboxPhrases) {
      expect(unwrapped(text)).not.toContain(phrase)
    }
  })
})
