// Shared values of the step-outcome tests: exits and signals, and Claude and
// Codex result streams.
import { Option } from "effect"
import {
  ClaudeDecoded,
  CodexDecoded,
  type DecodedAttempt,
} from "../../src/features/step-outcome.ts"

export const exitedWith = (code: number) => ({
  code: Option.some(code),
  signal: Option.none<string>(),
})

export const killedBy = (signal: string) => ({
  code: Option.none<number>(),
  signal: Option.some(signal),
})

export const claudeResult = (fields: {
  subtype?: string
  is_error?: boolean
}) =>
  new ClaudeDecoded({
    result: Option.some({ type: "result" as const, ...fields }),
    malformed: [],
    rejectedWindows: [],
  })

export const claudeSuccess = claudeResult({
  subtype: "success",
  is_error: false,
})

export const codex = (
  turnCompleted: boolean,
  turnFailed: boolean,
  malformed: ReadonlyArray<string> = [],
  usageLimitReported = false,
) =>
  new CodexDecoded({
    turnCompleted,
    turnFailed,
    usageLimitReported,
    failures: [],
    malformed,
  })

export const attempt = (
  client: DecodedAttempt["client"],
  findings: DecodedAttempt["findings"] = Option.none(),
): DecodedAttempt => ({ client, findings })
