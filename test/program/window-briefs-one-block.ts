// Dogfood-39 ruling 5 for the 0.3.6 baseline (window-briefs-baseline.test.ts):
// the golden review briefs are v0.3.6's own output and are not regenerated,
// so before comparing, the findings request v0.3.6 wrote is replaced in each
// with the one-block request, exactly once. Both texts are written out here,
// not imported from src/, so every other byte of the golden is still
// compared, and a change to the request in src/ still fails there. The
// substitution applies only when comparing with the stored golden, never
// when generating it (`TL_WINDOW_GOLDEN_OUT`).

/** The example findings block both requests show, unchanged by the ruling. */
const example = [
  "```json",
  "[",
  "  {",
  '    "id": "F1",',
  '    "severity": "major",',
  '    "file": "src/example.ts",',
  '    "summary": "What is wrong, and why."',
  "  }",
  "]",
  "```",
]

/** The findings request's lines after the opening, before the example. */
const shape = [
  "block tagged json that holds an array of findings. Each finding is an",
  'object with "id", "severity", an optional "file" and "summary", and',
  "every value is a non-empty string. For example:",
  "",
]

/** The lines after the example that both requests share. */
const rules = [
  "",
  "Each finding's \"id\" must be distinct from every other finding's id.",
  "An empty array, [], means you request no changes.",
]

/** The findings request as v0.3.6 wrote it. */
export const oldFindingsRequest = [
  "End your reply with a fenced code",
  ...shape,
  ...example,
  ...rules,
].join("\n")

/** The findings request after dogfood-39 ruling 5. */
export const newFindingsRequest = [
  "End your reply with exactly one fenced code",
  ...shape,
  ...example,
  ...rules,
  "A reply with more than one json block is not read.",
].join("\n")

/** The golden's briefs that embed the findings request: the reviews'. */
const reviewKeys: ReadonlyArray<string> = [
  "claude-reviewBrief",
  "codex-reviewBrief",
]

/** A golden brief after the substitution, with how often the old text was. */
export interface Substituted {
  readonly found: number
  readonly text: string
}

/** `golden` with every old request replaced, and how many there were. */
export const substituted = (golden: string): Substituted => {
  const parts = golden.split(oldFindingsRequest)
  return { found: parts.length - 1, text: parts.join(newFindingsRequest) }
}

/** How many old requests the golden brief under `key` must hold. */
export const requestsIn = (key: string) => (reviewKeys.includes(key) ? 1 : 0)
