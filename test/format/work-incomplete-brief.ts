import { expect } from "@effect/vitest"

/** The paragraph specified by dogfood-45 ruling 4, written independently. */
export const incompleteWorkParagraph =
  "If you stop before the task is done, write the line\n" +
  "`Work incomplete: <reason>` on its own line, outside any code block or\n" +
  "quote, then say what you finished and what stopped you."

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
