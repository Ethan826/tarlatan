// A Claude run cut off by the usage limit (dogfood-13, from two recorded
// streams of Claude Code 2.1.331): its final `result` has `is_error` true,
// `api_error_status` 429, `api_error_type` `rate_limit_error` and
// `api_error` `usage_limit_reached`, whatever its subtype and the exit
// code. `step-outcome.ts` makes such an attempt `RateLimited` with the
// windows the last `rate_limit_event` before that result rejected. A
// transient 429 that the client retries itself lacks `usage_limit_reached`
// and does not count (owner, review M2). Codex's report of a limit is
// outside this: no evidence of it exists, so a Codex attempt keeps
// today's classification.

/**
 * The HTTP status of Claude's `result` for a run the usage limit cut off: Too
 * Many Requests.
 */
const usageLimitStatus = 429

/** Claude's `api_error_type` for a run the usage limit cut off. */
const usageLimitErrorType = "rate_limit_error"

/**
 * Claude's `api_error` for a run the usage limit cut off, which a transient 429
 * lacks.
 */
const usageLimitError = "usage_limit_reached"

/**
 * The fields of Claude's final `result` event that classification reads.
 * Features may not import Format, so they are named here; the shape is
 * that of format/claude.ts `ClaudeResult`, which Program passes as it is.
 * The `api_error*` fields may be absent or `null` (dogfood-13 owner
 * ruling 2).
 */
export interface ClaudeResultFields {
  readonly subtype?: string
  readonly is_error?: boolean
  readonly api_error_status?: number | null
  readonly api_error_type?: string | null
  readonly api_error?: string | null
}

/**
 * Whether `result` says the usage limit cut the run off (dogfood-13 owner
 * ruling 3, review M2): `is_error` true with status 429, type
 * `rate_limit_error` and error `usage_limit_reached`, all four required.
 * The subtype is not read.
 */
export const isUsageLimitCutoff = (result: ClaudeResultFields): boolean =>
  result.is_error === true &&
  result.api_error_status === usageLimitStatus &&
  result.api_error_type === usageLimitErrorType &&
  result.api_error === usageLimitError
