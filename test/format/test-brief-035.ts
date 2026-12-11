// The briefs' test paragraphs as v0.3.5 writes them, copied from v0.3.5's
// src/format/test-brief.ts, for the dogfood-36 comparisons of an
// all-files brief (ruling 6), and the package-form note those briefs must
// not hold. Shared by test/format/test-brief-pass-as.test.ts and
// test/program/test-brief-launch-pass-as.test.ts.
import { type Client, Clients } from "../../src/domain/clients.ts"

/** The package-form note, as ruling 6 asks. */
export const packageNote =
  "tl-test runs the package of each named file: the runner gets the " +
  "file's directory as ./<dir>, once per directory."

/** 0.3.5's run rules, with the client's waiting rule third. */
const rulesWith = (waitRule: string) =>
  [
    "A run is your own feedback, not a gate, and tl-test's argument check " +
      "is not a security boundary.",
    "Read the result line tl-test prints last, not which files ran: the " +
      "runner decides which tests the files you name select.",
    waitRule,
    "A command with at most 1 file per run (maxFiles 1) takes one file.",
    "Never start a background service from a test.",
    "On macOS, mktemp -d without a template ignores TMPDIR.",
    "tl-test's REFUSED result is about your arguments, not a denial: read " +
      "its reason, fix the arguments and run again; the rule to quote a " +
      "refusal and stop applies to the sandbox, not to it.",
  ].join("\n")

/** Where and how each client runs a command, in 0.3.5's words. */
const clientWords = {
  [Clients.Claude]: {
    where: "with the Bash tool",
    waitRule: "Give the Bash tool its maximum timeout, 600000 ms.",
  },
  [Clients.Codex]: {
    where: "in your shell",
    waitRule:
      "A run can outlast one shell call: keep reading its output until " +
      "tl-test prints its result line, and do not start a second run " +
      "meanwhile.",
  },
} as const satisfies Record<Client, unknown>

/**
 * 0.3.5's test paragraphs for `client`, with `commandLines`, the commands'
 * lines; the rule for `maxFiles` 1 is there, so one command must have it.
 */
export const paragraphs035 = (
  client: Client,
  commandLines: ReadonlyArray<string>,
) =>
  [
    `You may run these test commands ${clientWords[client].where}, ` +
      "through tarlatan's test runner, tl-test:",
    commandLines.join("\n"),
    rulesWith(clientWords[client].waitRule),
    "In your handoff, list each run (the command's name, the files and " +
      "the result line) under the heading \"Test runs (the agent's " +
      'report, unverified by tarlatan)".',
  ].join("\n\n")

/** Where the test paragraphs end in every brief: "What to do" ends. */
export const searchingHeading = "\n\n## Searching\n"

/** How many times `part` occurs in `text`. */
export const occurrences = (text: string, part: string) =>
  text.split(part).length - 1
