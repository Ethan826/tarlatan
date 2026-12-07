// Claude as the reviewer (dogfood-23 owner rulings 10 and 16): stream-json
// in the shapes of claude-success.ts, ending in a `success` result whose
// text is the review's final message and which reports its cost as the
// pinned client does (`total_cost_usd`, `modelUsage`), and a stream that
// exits 0 with no result at all.
import { exitedWith, type ClientScript } from "./fake-client.ts"

/** The init event of the pinned client, on the review model. */
const initLine =
  '{"subtype": "init", "type": "system", "claude_code_version": ' +
  '"2.1.331", "model": "claude-opus-5-5"}'

/** The cost the review reports, in dollars. */
const reviewCost = 0.5

/** The `result` event whose final message is `message`. */
const resultLine = (message: string) =>
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    num_turns: 4,
    result: message,
    total_cost_usd: reviewCost,
    modelUsage: {
      "claude-opus-5-5": {
        inputTokens: 3,
        outputTokens: 7,
        cacheReadInputTokens: 40,
        cacheCreationInputTokens: 50,
        thinkingTokens: 2,
        costUSD: reviewCost,
      },
    },
  })

/** A Claude review whose final message is `message`, exiting 0. */
export const claudeReview = (message: string): ClientScript => ({
  lines: [initLine, '{"type": "assistant"}', resultLine(message)],
  exit: exitedWith(0),
})

/** A review with one finding about `greeting.txt`. */
export const claudeReviewFinding = claudeReview(
  "One problem.\n\n```json\n" +
    '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
    '"summary": "The greeting lacks a name."}]\n' +
    "```\n",
)

/** A review that found nothing: an empty findings list. */
export const claudeReviewClean = claudeReview(
  "Looks right.\n\n```json\n[]\n```\n",
)

/** A review whose final message has no findings block. */
export const claudeReviewNoBlock = claudeReview("Looks right to me.")

/** A review whose findings block is not a findings list. */
export const claudeReviewMalformed = claudeReview(
  'Looks right.\n\n```json\n{"findings": "none"}\n```\n',
)

/** A stream that exits 0 with no `result` event. */
export const claudeReviewNoResult: ClientScript = {
  lines: [initLine, '{"type": "assistant"}'],
  exit: exitedWith(0),
}
