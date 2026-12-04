import type { ProjectEvent } from "../../src/domain/events.ts"
import { foldSession } from "../../src/features/session.ts"

export const stateOf = (log: ReadonlyArray<ProjectEvent>) =>
  foldSession(log).state
