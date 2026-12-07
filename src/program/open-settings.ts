// The settings `session open` reads from the configuration (dogfood-18 and
// dogfood-24), apart from session-context.ts so its settings stay within
// their budget.
import type { SourcedPolicy } from "../domain/policy-sources.ts"
import type { TaskReviewSetting } from "../domain/task-rulings.ts"

/** The configuration's settings that `session open` alone reads. */
export interface OpenSettings {
  /**
   * The configuration's `taskReview` (dogfood-18 owner ruling 5): with
   * `required`, `session open` refuses a task with no usable review at its
   * digest.
   */
  readonly taskReview: TaskReviewSetting
  /**
   * The configuration's `clients`, resolved over the default with each
   * field's source (dogfood-24 owner ruling 3): `session open` resolves its
   * flags over it and records the result as `PolicyRecorded`. No other
   * command reads it; they read the policy the session recorded.
   */
  readonly clients: SourcedPolicy
}
