import { SessionId } from "../../src/domain/session.ts"
import { taskPath, digestA, headB } from "./task-ruling-fixtures.ts"
import type { ProjectEvent } from "../../src/domain/events.ts"
import { taskReviewCheck } from "../../src/features/task-review-check.ts"

export const sessionId = SessionId.make("s-1")

export const input = {
  sessionId,
  taskPath,
  taskSha256: digestA,
  headNow: headB,
  required: false,
}

export const checkOf = (log: ReadonlyArray<ProjectEvent>, required = false) =>
  taskReviewCheck(log, { ...input, required })
