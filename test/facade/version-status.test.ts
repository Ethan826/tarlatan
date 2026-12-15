import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { TarlatanKinds } from "../../src/domain/tarlatan-identity.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withLayout } from "../program/production-harness-layout.ts"
import { openedSession } from "../program/production-harness-run.ts"
import { git } from "../runtime/git-repo.ts"
import {
  development,
  entry,
  makeCheckout,
  version,
} from "./version-fixtures.ts"

const statusJson = Schema.fromJsonString(
  Schema.Struct({ _tag: Schema.String, tarlatan: Schema.Unknown }),
)

it.live(
  "new behavior: JSON status gives the same identity before and after open",
  () =>
    withLayout((layout) =>
      Effect.gen(function* () {
        const root = yield* makeCheckout(layout.root)
        const commit = yield* git(root, "rev-parse", "HEAD")
        const words = ["--config", layout.configPath]
        const run = entry(root, layout.owner, ...words, "--version")
        expect(run.status).toBe(0)
        expect(run.stdout).toBe(`${development(commit)}\n`)
        const expected = {
          kind: TarlatanKinds.Development,
          version,
          commit,
          dirty: false,
          identity: run.stdout.trim(),
        }
        const missing = entry(root, layout.owner, ...words, "status")
        expect(missing.status).toBe(0)
        const decodeStatus = Schema.decodeUnknownEffect(statusJson)
        expect(yield* decodeStatus(missing.stdout)).toEqual({
          _tag: "StateMissing",
          tarlatan: expected,
        })
        yield* openedSession(layout)
        const open = entry(root, layout.owner, ...words, "status")
        expect(open.status).toBe(0)
        expect(yield* decodeStatus(open.stdout)).toEqual({
          _tag: "ProductionStatusReport",
          tarlatan: expected,
        })
      }),
    ),
  endToEndMillis,
)
