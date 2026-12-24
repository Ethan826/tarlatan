import { expect } from "@effect/vitest"

/**
 * The paragraph specified by dogfood-45 ruling 4 and extended by dogfood-51
 * ruling 1, written independently.
 */
export const incompleteWorkParagraph =
  "If you stop before the task is done, write the line\n" +
  "`Work incomplete: <reason>` on its own line, outside any code block or\n" +
  "quote, then say what you finished and what stopped you. Do not write it\n" +
  "only because you may not run a check or a test here, or because the\n" +
  "sandbox keeps one from working: finish the rest, and list in the handoff\n" +
  "what you did not run. If one ran and failed, or you cannot go on without\n" +
  "its output, the first sentence still applies."

/** Adds the paragraph exactly once to an existing editing brief golden. */
export const withIncompleteWork = (text: string) => {
  const handoff = text.includes("what the reviewer should check.")
    ? "what the reviewer should check."
    : "you left open."
  const parts = text.split(handoff)
  expect(parts).toHaveLength(2)
  expect(text).not.toContain(incompleteWorkParagraph)
  return parts.join(`${handoff}\n\n${incompleteWorkParagraph}`)
}
