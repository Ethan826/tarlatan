// The `codex exec --json` events of a completed review, in the shapes live
// test L2 recorded (research/live/l2-2026-11-16/l2-exec.jsonl), with the
// `thread_id` real raw output carries on `thread.started` (dogfood-9).
import { exitedWith, type ClientScript } from "./fake-client.ts"

/** The thread id of every recorded-shape review, in Codex's id shape. */
export const codexThreadId = "01a212e5-5268-75a3-a85b-dfc74e647ccd"

/** The `thread.started` line of thread `threadId`. */
export const threadStartedLine = (threadId: string) =>
  `{"type": "thread.started", "thread_id": "${threadId}"}`

/** The recorded-shape events of a completed turn. */
export const codexCompletedLines: ReadonlyArray<string> = [
  threadStartedLine(codexThreadId),
  '{"type": "turn.started"}',
  '{"item_type": "agent_message", "type": "item.completed"}',
  '{"type": "turn.completed", "usage": {"input_tokens": 22308, ' +
    '"output_tokens": 5}}',
]

/**
 * A completed review whose final message is `lastMessage`, with exit code
 * 0, and its rollout written under the launch's `CODEX_HOME`.
 */
export const codexReview = (lastMessage: string): ClientScript => ({
  lines: codexCompletedLines,
  exit: exitedWith(0),
  lastMessage,
  rollouts: [codexThreadId],
})
