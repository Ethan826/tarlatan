// Shared steps of the production attribute tests: Waxwing's line, the
// allowance that enables it, and a review after the implementer or the
// owner wrote an attribute file.
// Split from production-attributes.test.ts; its full header is in
// production-attributes.test.ts.
import { Effect } from "effect"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"
import { withHome } from "./production-harness-home.ts"
import {
  configOf,
  type Layout,
  writeConfig,
} from "./production-harness-layout.ts"

/** Waxwing's one approved line. */
export const waxwingLine = "*.wxw linguist-language=Rust"

/** A configuration whose allowance names `rootLines`. */
export const allowing = (layout: Layout, rootLines: ReadonlyArray<string>) =>
  writeConfig(layout, configOf(layout, { attributeAllowance: { rootLines } }))

/**
 * A shell action for the fake Claude: writes `content` to `path` in its working
 * directory.
 */
export const writing = (path: string, content: string) =>
  `mkdir -p "$(dirname '${path}')" && printf '%s' '${content}' > '${path}'`

/**
 * Opens a session, lets the implementer write `path` with `content`, and
 * runs `review`; returns the review's run. The implementation's end is kept
 * only when its tree passes the attribute check.
 */
export const reviewedAfterWriting = (
  layout: Layout,
  path: string,
  content: string,
) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"], {
      env: { FAKE_EDIT: writing(path, content) },
    })
    return yield* cli(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout),
    )
  })

/**
 * Opens a session, lets the implementer write a plain file, so its end is
 * kept, then writes `path` with `content` in the supervisor worktree by
 * hand and runs `review`; returns the review's run (dogfood-22 correction
 * finding 10). The candidate's attribute check then runs on a session
 * whose current tree is known.
 */
export const reviewedAfterHandWrite = (
  layout: Layout,
  path: string,
  content: string,
) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"], {
      env: { FAKE_EDIT: writing("plain.txt", "plain\n") },
    })
    const target = `${layout.supervisor}/${path}`
    if (!existsSync(dirname(target))) mkdirSync(dirname(target))
    writeFileSync(target, content)
    return yield* cli(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout),
    )
  })
