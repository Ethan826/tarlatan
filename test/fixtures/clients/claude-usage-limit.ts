// A Claude run cut off by the usage limit (dogfood-13): the last events of
// the stream Pinnule recorded on 2026-11-30 with Claude Code 2.1.331, with
// no credential, no session id and no message text. A `rate_limit_event`
// whose `five_hour` window is `rejected` comes before an assistant event
// and then the final `result`, as in the recorded stream. The result has
// subtype `success` but `is_error` true, `api_error_status` 429,
// `api_error_type` `rate_limit_error` and `api_error`
// `usage_limit_reached`. The field values follow the task's record of the
// two real streams; this fixture was written from that record, not copied
// from the files. Also here: an ordinary successful result in the shape
// 108 of 110 recorded results have, `"api_error_status": null` and no
// other `api_error*` field.
import { exitedWith, type ClientScript } from "./fake-client.ts"

/** The rejected five-hour window, the weekly one allowed. */
export const usageLimitEvent =
  '{"type": "rate_limit_event", "rate_limit_info": {"status": ' +
  '"rejected", "rateLimitType": "five_hour", ' +
  '"unifiedWindows": {"five_hour": {"resetsAt": 1795060800, "status": ' +
  '"rejected", "utilization": 1}, ' +
  '"seven_day": {"resetsAt": 1795244400, "status": "allowed", ' +
  '"utilization": 0.41}}}}'

/** The fields of the usage-limit result, to vary one at a time. */
export const usageLimitFields = {
  type: "result",
  subtype: "success",
  is_error: true,
  num_turns: 12,
  api_error_status: 429,
  api_error_type: "rate_limit_error",
  api_error: "usage_limit_reached",
  result: "You've hit your usage limit.",
}

/** The usage-limit result line. */
export const usageLimitResult = JSON.stringify(usageLimitFields)

/**
 * A successful result as Claude Code 2.1.331 writes it, with a null
 * `api_error_status`.
 */
export const recordedSuccessResult =
  '{"type": "result", "subtype": "success", "is_error": false, ' +
  '"num_turns": 3, "result": "Done.", ' +
  '"api_error_status": null}'

/**
 * The cut-off run: init, an assistant message, the rejected event, the
 * assistant message the recorded stream has between the rejection and the
 * result, the result, and exit code 1.
 */
export const claudeUsageLimit: ClientScript = {
  lines: [
    '{"subtype": "init", "type": "system", "claude_code_version": ' +
      '"2.1.331", "model": "claude-opus-5-5"}',
    '{"type": "assistant"}',
    usageLimitEvent,
    '{"type": "assistant"}',
    usageLimitResult,
  ],
  exit: exitedWith(1),
}
