// The launch commands the CLI reads (plans "Slice A1" and "Slice A2",
// facade): `implement`, `review` and `correct`, apart from cli-commands.ts
// so each module stays short. Each carries the owner's words as given and
// the Domain command whose flags the rules judge; it decides nothing.
import { Effect, Schema } from "effect"
import { Correct, Implement, Review } from "../domain/session.ts"

/**
 * `implement [--client <c>] [--reason <text>] [--waive] [--follow]`;
 * `follow` asks for the client's stream on stderr (dogfood-19 owner ruling
 * 2); `command` carries `--client` and `--reason`, none by default
 * (dogfood-24 owner ruling 7).
 */
export class RunImplement extends Schema.TaggedClass<RunImplement>()(
  "RunImplement",
  {
    waive: Schema.Boolean,
    follow: Schema.Boolean,
    command: Implement.pipe(
      Schema.withConstructorDefault(Effect.succeed(new Implement())),
    ),
  },
) {}
/**
 * `review [--client <c>] [--scope <s>] [--reason <text>] [--waive]
 * [--attest] [--follow]`; `command` carries the three flags, none by default.
 */
export class RunReview extends Schema.TaggedClass<RunReview>()("RunReview", {
  waive: Schema.Boolean,
  attest: Schema.Boolean,
  follow: Schema.Boolean,
  command: Review.pipe(
    Schema.withConstructorDefault(Effect.succeed(new Review())),
  ),
}) {}
/**
 * `correct --findings <file> [--client <c>] [--reason <text>] [--waive]
 * [--attest] [--follow]`; `command` carries `--client` and `--reason`,
 * none by default (dogfood-24 owner ruling 7).
 */
export class RunCorrect extends Schema.TaggedClass<RunCorrect>()("RunCorrect", {
  findingsFile: Schema.String,
  waive: Schema.Boolean,
  attest: Schema.Boolean,
  follow: Schema.Boolean,
  command: Correct.pipe(
    Schema.withConstructorDefault(Effect.succeed(new Correct())),
  ),
}) {}
