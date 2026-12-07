// The reviewer's Codex home before a review (dogfood-9 owner rulings 4
// and 5): `<stateDir>/codex-home`, holding `home/` (the reviewer's
// `HOME`) and `codex/` (its `CODEX_HOME`). Only the review path prepares
// it, and only once the review's rules have allowed it (review.ts): when
// `codex-home` is missing it is created, mode 0700; then the home is read
// and what already exists is judged, so a home refused for a link, a
// foreign owner, a mode other than 0700 or a forbidden entry is refused
// before anything is created in it (finding F5); only then is a missing
// `home/` or `codex/` created (a crash between the two creations), and
// the whole home is read again and Features judges it. A creation that
// failed (a read-only file system, a write permission denied) is kept,
// and a directory still missing or unusable is refused with that failure
// among its reasons (finding D9-REVIEW-19). Nothing that
// exists is cleared, moved or changed, and nothing is created through a
// link or in a foreign or wider-than-0700 directory. Then the reviewer's
// own login must be there, `codex/auth.json`, a regular file and not a
// link, found under a real `codex/`; it is never read, and tarlatan never
// runs `codex login` or `logout`. The login command names each path as
// one shell word (finding F1). Status judges the same reading without
// creating anything.
import { Array as Arr, Effect, Option, type Result, Schema } from "effect"
import {
  codexConfigHomeName,
  type CodexHomeRefused,
  CodexLoginMissing,
  codexLoginName,
  codexUserHomeName,
} from "../domain/codex-home.ts"
import { HomeAbsent, type HomeUnreadable } from "../domain/git-home.ts"
import type { ReviewerHomes } from "../features/client-environment.ts"
import {
  directoriesToCreate,
  judgeCodexHome,
  judgeCodexHomeBeforeCreation,
  loginPresent,
  nothingCreated,
} from "../features/codex-home.ts"
import { shellWord } from "../format/shell-word.ts"
import { readCodexHome } from "../runtime/codex-home.ts"
import { createHome, readHome } from "../runtime/git-home.ts"

/** Every path of the reviewer's Codex home in one state directory. */
export interface CodexHomePaths extends ReviewerHomes {
  /** `<stateDir>/codex-home` itself. */
  readonly root: string
  /** The reviewer's login: `codex/auth.json`. */
  readonly login: string
  /** Where Codex writes its rollouts: `codex/sessions`. */
  readonly sessions: string
  /**
   * The editing profile's file, `codex/config.toml` (Codex editing design,
   * D1): written before each Codex editing launch, ignored by a review.
   */
  readonly config: string
}

/** What `status` shows of the Codex home, judged without creating anything. */
export interface CodexHomeJudged {
  /** The home's judgment; refused, with every reason, when it is missing. */
  readonly home: Result.Result<void, CodexHomeRefused>
  /**
   * Whether the reviewer's login file is there, a regular file under a real
   * `codex/`, by `lstat` alone.
   */
  readonly loginPresent: boolean
}

/**
 * Makes one directory of the Codex home, mode 0700, or fails with why
 * not. Production passes Runtime's `createHome`; a test may pass one
 * that fails as a read-only file system would, whatever the privileges
 * of the user running it (finding D9-REVIEW-19, as D9-REVIEW-13 injected
 * `lstat`).
 */
export type MakeDirectory = (
  path: string,
) => Effect.Effect<void, HomeUnreadable>

/** The name of the Codex home in the state directory. */
const codexHomeName = "codex-home"

/** The editing profile's file name under `CODEX_HOME`. */
const configName = "config.toml"

/** The directory under `CODEX_HOME` where Codex writes its rollouts. */
const sessionsName = "sessions"

/** The Codex home's paths in the state directory `stateDir`. */
export const codexHomePaths = (stateDir: string): CodexHomePaths => {
  const root = `${stateDir}/${codexHomeName}`
  const codexHome = `${root}/${codexConfigHomeName}`
  return {
    root,
    home: `${root}/${codexUserHomeName}`,
    codexHome,
    login: `${codexHome}/${codexLoginName}`,
    sessions: `${codexHome}/${sessionsName}`,
    config: `${codexHome}/${configName}`,
  }
}

/**
 * The exact line the owner runs once to give the reviewer its own login
 * in `paths` (dogfood-9 owner ruling 5), with file storage pinned. Each
 * path is one shell word (finding F1): as it is when it holds no
 * character a shell interprets, single-quoted otherwise, so a state
 * directory with a space or an apostrophe still reaches Codex as one
 * value.
 *
 * The line and the review argv both set `cli_auth_credentials_store` to
 * the string `file`, in different spellings (dogfood-9b): the argv passes
 * the TOML string `"file"`, while the line writes `file` bare, so that
 * its `-c` argument holds no `"`. For a state directory that is valid
 * Unicode with no apostrophe, `"`, `\` or control character, the whole
 * line holds none of them either and reads the same when shown as a
 * JSON string. Other paths may read differently: JSON escapes `"`, `\`,
 * the C0 controls and an unpaired surrogate, though not U+007F.
 * Codex is expected to take a `-c` value that is not valid TOML as a
 * literal string. On 0.170.0 that rests on Waxwing's login, made with
 * this form and found as a regular file; no probe in this repository
 * checks the parsing.
 */
export const codexLoginCommand = (paths: CodexHomePaths): string =>
  `HOME=${shellWord(paths.home)} ` +
  `CODEX_HOME=${shellWord(paths.codexHome)} ` +
  "codex -c cli_auth_credentials_store=file login"

/**
 * Prepares the Codex home at `paths` (see the module comment), making
 * each missing directory with `makeDirectory`. Fails with
 * `CodexHomeRefused` naming every reason the home cannot be used, a
 * failed creation of a directory still refused among them, before
 * anything is created under a `codex-home` that already holds something
 * refused, and then with {@link CodexLoginMissing} when the login file
 * is missing, a link or not a regular file.
 */
export const preparedCodexHomeWith =
  (makeDirectory: MakeDirectory) =>
  (
    paths: CodexHomePaths,
  ): Effect.Effect<void, CodexHomeRefused | CodexLoginMissing> =>
    Effect.gen(function* () {
      const root = yield* createdIfAbsent(makeDirectory, paths.root)
      const before = yield* readCodexHome(paths.root)
      yield* Effect.fromResult(
        judgeCodexHomeBeforeCreation(paths.root, before, root),
      )
      const { home, codex } = yield* createdMissing(
        makeDirectory,
        paths.root,
        before,
      )
      const after = yield* readCodexHome(paths.root)
      yield* Effect.fromResult(
        judgeCodexHome(paths.root, after, { root, home, codex }),
      )
      if (!loginPresent(after.login)) {
        return yield* new CodexLoginMissing({
          path: paths.login,
          command: codexLoginCommand(paths),
        })
      }
    })

/**
 * {@link preparedCodexHomeWith} making directories on the file system with
 * Runtime's `createHome`.
 */
export const preparedCodexHome = preparedCodexHomeWith(createHome)

/**
 * The Codex home at `paths` as status shows it (dogfood-9 owner ruling
 * 9): judged as {@link preparedCodexHome} judges it, without creating
 * anything, so a missing home is refused, and whether the login file is
 * there, found only under a real `codex/`. Never fails.
 */
export const judgedCodexHome = (
  paths: CodexHomePaths,
): Effect.Effect<CodexHomeJudged> =>
  Effect.map(readCodexHome(paths.root), (reading) => ({
    home: judgeCodexHome(paths.root, reading, nothingCreated),
    loginPresent: loginPresent(reading.login),
  }))

/**
 * Creates a directory, mode 0700, when nothing is at `path`, and returns
 * why the creation failed, or none when it succeeded or nothing was
 * tried. The reading after it judges what is there; the failure is kept
 * so a directory still missing or unusable is refused with what
 * prevented its creation (finding D9-REVIEW-19), and is not logged.
 */
const createdIfAbsent = (
  makeDirectory: MakeDirectory,
  path: string,
): Effect.Effect<Option.Option<string>> =>
  Effect.flatMap(readHome(path), (reading) =>
    Schema.is(HomeAbsent)(reading)
      ? creationFailure(makeDirectory, path)
      : Effect.succeedNone,
  )

/**
 * Creates the home and `codex` directories the listing `before` shows
 * missing, each result the failure's message or none.
 */
const createdMissing = (
  makeDirectory: MakeDirectory,
  root: string,
  before: Parameters<typeof directoriesToCreate>[0],
) =>
  Effect.gen(function* () {
    const toCreate = directoriesToCreate(before)
    const home = yield* createdWhenListed(
      makeDirectory,
      toCreate,
      root,
      codexUserHomeName,
    )
    const codex = yield* createdWhenListed(
      makeDirectory,
      toCreate,
      root,
      codexConfigHomeName,
    )
    return { home, codex }
  })

/**
 * Creates the subdirectory `name` of `root`, mode 0700, when `toCreate`
 * lists it, and returns why the creation failed, as
 * {@link createdIfAbsent} does.
 */
const createdWhenListed = (
  makeDirectory: MakeDirectory,
  toCreate: ReadonlyArray<string>,
  root: string,
  name: string,
): Effect.Effect<Option.Option<string>> =>
  Arr.contains(toCreate, name)
    ? creationFailure(makeDirectory, `${root}/${name}`)
    : Effect.succeedNone

/**
 * Creates the directory at `path`, mode 0700; succeeds with the failure's
 * message, or none when it was made.
 */
const creationFailure = (
  makeDirectory: MakeDirectory,
  path: string,
): Effect.Effect<Option.Option<string>> =>
  Effect.match(makeDirectory(path), {
    onFailure: (failed) => Option.some(failed.reason),
    onSuccess: () => Option.none(),
  })
