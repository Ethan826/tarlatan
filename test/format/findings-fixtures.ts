// Shared values of the findings tests: a fence, a message, a findings block and
// two findings.
// Split from findings.test.ts; its full header is in findings.test.ts.
export const fence = "```"

/** A message whose text is `lines` joined by newlines. */
export const message = (...lines: Array<string>) => lines.join("\n")

/** A fenced block with info string `info` around `body`. */
export const block = (info: string, body: string) =>
  message(`${fence}${info}`, body, fence)

export const twoFindings = JSON.stringify([
  { id: "F1", severity: "blocking", file: "src/a.ts", summary: "Wrong sum." },
  { id: "F2", severity: "minor", summary: "Name is unclear." },
])
