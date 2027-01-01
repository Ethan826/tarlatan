# Dependency intake

2026-11-14. Four packages, all exact-pinned in `package.json`, resolved by
`bun install` into the committed `bun.lock`. `bun pm ls --all` lists 71
installed entries (many are platform-specific optional binaries of the
bundler; only the host's are loaded). The versions were chosen by the
author; this record reviews the choice.

## effect 4.2.3

- Why: Effect v4 is the project's chosen language runtime (AGENTS.md).
  Schema decodes the foreign formats and validates identifiers; Order and
  Array are what the pure pacing function uses; Layer and Context.Service
  will be used for Runtime later.
- Alternatives considered: zod or valibot for decoding (a second
  vocabulary beside Effect, no gain); plain TypeScript with hand-written
  guards (unsafe casts, contrary to the baseline).
- Footprint: no runtime dependencies. Runtime dependency of the project.
- Fit: modules `Schema`, `Array`, `Order`, `Result` only so far; Domain,
  Features and Format import `effect` and nothing else.
- Release cycle and maintenance: Effect-TS organization; minor releases add
  and rename APIs, so every upgrade is a review.
- Security and supply chain: no install scripts, no downloaded binaries.
- License: MIT.
- Pinning: exact `4.2.3`.
- Upgrade review (2026-12-18, from 4.1.4): the lockfile changes only
  the two Effect packages, with the same dependency footprint and peers.
  Checked the 4.1.5 through 4.2.1 release notes against the call sites:
  - `Record.filter` now reads each property once instead of twice
    (#11352), which matters only for getters or mutation during the
    predicate. The client and test environment predicates read plain
    records and do neither.
  - `DateTime.make` accepts more date strings (#10562, #10620, #11611).
    The UTC process start decoder supplies validated date parts.
    The changed DST setters, format and zone parser are unused.
  - `Schema.NumberFromString` encodes negative zero distinctly (#10721).
    The CLI round and wait arguments and process IDs use decoding.
  - `Result.Success` prints its payload under `success` (#10663).
    The code accesses the typed result and encodes domain values directly.
  - `String.linesIterator` resumes from its position (#10829).
    The findings decoder consumes it once. Match handlers take one input
    (#10875); existing tag handlers accept that input.
  - Cache expiry, lookup and invalidation fixes (#10606, #11550) apply to
    the task digest cache. Its lookups need neither custom clock handling
    nor duplicated invalidations.
  - Arbitrary shrinking, exhaustion diagnostics and filtered generation
    changed (#10639, #10401, #11525). Tests consume generated values
    and reports without constructing exhaustion errors or replay tokens.
  - Equal's structural comparisons and hashing changed (#10925, #11445).
    The domain compares ordinary records and schema values. Hash set keys
    are strings, and sorted arrays contain defined values. The code uses
    no custom hashes, mutable hash map batches or symbol field ordering.
  - Schema enums replace literal unions built from record values for the
    new vocabulary gate. Each former member object aliases the schema's
    `enums` field.
  - The expanded String overloads, Effect callback option, catchTag
    inference and runtime allocation and scheduling fixes preserve the
    existing call shapes. No new scheduling assumptions were introduced.
- Verification on 2026-12-18: `bun run check` passed, and the full suite
  (`bun --bun vitest run --maxWorkers 2`) passed 7,215 tests with 1
  skipped. The lint fixture run first expected a new `@ts-ignore`
  diagnostic; restoring the installed plugin's existing diagnostic
  expectation made the lint and TSDoc gates pass (677 tests).
- Upgrade review (2026-12-31, from 4.2.1, dogfood-58): in the lockfile, only
  the two Effect packages and the TypeScript 7 packages of the same change are
  different. 4.2.1 can run one item of a concurrent `Effect.forEach` twice
  when the limit is lower than the number of items. The durable-effect project
  reported the fault, and the project's script shows it on 4.2.1 but not on
  4.2.2 or 4.2.3. No code in `src/` sets such a limit. The coordinator
  compared the notes of 4.2.2 and 4.2.3 with the call sites:
  - `Effect.catchTag` and `Effect.catchIf` no longer fail again with a later
    error that matches (#12220). `src/` uses `catchTag` and `catchTags`.
  - `Effect.matchCauseEffect` reads its two handlers when it is called, and
    passes each of them one argument (#11721). The one call, in
    `src/facade/cli-print.ts`, passes two functions of one argument.
  - When one effect of a concurrent `Effect.all` fails while the others
    start, the rest no longer start, and the call waits for the interrupted
    ones to clean up (#12054). The one concurrent call, in
    `src/program/production-status.ts`, runs two reads.
  - A `Cache.refresh` in progress no longer undoes an invalidation (#12090).
    `src/program/next.ts` has the one cache in `src/`, and calls neither
    `refresh` nor `invalidate`.
  - `Semaphore` no longer leaves a small request waiting when enough permits
    are free (#12089). Each semaphore in `src/` has one permit, and each
    request takes that one.
  - `Formatter.format` keeps the sign of `-0` (#11948). `src/` calls only
    `Formatter.formatJson`.
  - `Match.exhaustive` now rejects, at compile time, an object pattern that
    misses an absent optional key (#12209). Both compilers accept every use
    in `src/`.
  - `Context.merge` copies less (#11801, #12491), and schemas are faster to
    build and to run (#11889, #11916, #12011, #12051). `src/` does not call
    `Context.merge`.
  - `Stream` has fixes for a defect in a finalizer at the end of a stream
    (#12360), for source iterators that stayed open (#12231), and for an
    interrupted `Stream.run` (#11964). `src/` reads the clients' output through
    streams. The coordinator did not look for a case in which these fixes
    change that output; the full checks passed with them.
  - `.pipe` could return too early on Bun 1.4.5 under load (#11988). Tarlatan's
    workflows install Bun 1.5.0.
- Known fault in 4.2.3: Effect's issue 12620. The type checker can miss an
  unhandled error when `catchTag`, `catchTags`, `catchIf`, or `catchFilter`
  takes the effect as its first argument and the result has a declared type.
  Write such a call as `effect.pipe(Effect.catchTag(...))`. In dogfood-58 the
  three calls in `src/` that had the unsafe form were changed, and the type
  checker then reported no new error.
- Verification on 2026-12-31: GitHub ran the full checks on a trial tree,
  `a099ec6f`, and all eight jobs passed (run 53055361364). The trial tree is
  the tree of commit `441ae98` with the new `package.json`, lockfile, and
  stability record in place of the old ones.

## @effect/vitest 4.2.3

- Why: Effect-aware test helpers (`it.effect`, layers, test clock) for the
  Runtime and Program tests to come. Pure tests use only its re-exports of
  vitest.
- Alternatives considered: plain vitest (works for the pure tests, loses
  Effect test services later).
- Footprint: dev-only; no dependencies of its own; peer of vitest 5.
- Fit: test files only.
- Release cycle and maintenance: versioned in lockstep with `effect`.
- Security and supply chain: no install scripts.
- License: MIT.
- Pinning: exact `4.2.3`, equal to `effect`.
- Upgrade review (2026-12-18): its Effect peer is now ^4.2.1 and its
  Vitest peer remains >=5.0.0 <6.0.0. The project uses Effect tests,
  layer fixtures and ordinary assertions; it uses no benchmark API.
  The test suite exercises these entry points.
- Upgrade review (2026-12-31, from 4.2.1): moved with `effect`. The full test
  suite passed in the run that the entry on `effect` names.

## vitest 5.1.0

- Why: test runner required by `@effect/vitest`.
- Alternatives considered: `bun test` (not supported by `@effect/vitest`);
  node:test (no matching Effect helpers).
- Footprint: dev-only. Direct dependencies include chai, tinybench,
  tinyexec, tinyglobby, picomatch, magic-string and std-env; it also brings
  vite 8.3.8 with rolldown and lightningcss, which ship platform-specific
  native binaries (optional packages, installed from the npm registry).
- Fit: the runner and its `expect`; no browser mode, mocking or snapshot
  features used.
- Release cycle and maintenance: frequent majors; pinned, upgraded on
  purpose.
- Security and supply chain: native binaries for the bundler. No install
  scripts were observed in the four direct packages' manifests.
- License: MIT.
- Pinning: exact `5.1.0`.

## typescript 6.0.3

- Why: the compiler as a library. typescript-eslint, TypeDoc, seven test
  files, and the vendored lint rules import `typescript`, and version 7 does
  not offer them that library. Until dogfood-58, 6.0.3 also did the type
  check, which `@typescript/native` (below) now does.
- Alternatives considered: none. The owner's Skills project tested its
  effect-v4 v4.0.0 lint bundle with TypeScript 6.0.3.
- Footprint: dev-only; no dependencies.
- Fit: a library for the lint, documentation, and test tools; nothing is
  emitted.
- Release cycle and maintenance: Microsoft; minor releases every few
  months.
- Security and supply chain: no install scripts.
- License: Apache-2.0 (compatible with the project's use).
- Pinning: exact `6.0.3`.
- Upgrade review (2026-12-20, from 5.9.3): dogfood-49a moves TypeScript
  and the four lint packages to the versions verified by the skills
  v4.0.0 lint bundle. The combined upgrade reduces `bun pm ls --all`
  from 195 to 192 entries. The scratch run found no compiler errors.
  The 13 lint findings and their fixes are recorded under the lint stack
  below. Effect stays at 4.2.1, and TypeDoc 0.28.20 supports TypeScript 6.0.

## @typescript/native (typescript 7.1.2), 2026-12-31

- Why: the type check in `bun run check`. The owner asked for version 7 there
  on 2026-12-29. In one run each on the coordinator's Mac, the check took
  about 2 seconds with version 7 and about 10 with version 6. The settings in
  `tsconfig.json`, such as `exactOptionalPropertyTypes`, stay the same.
- Form: an alias, `npm:typescript@7.1.2`, so that it can be installed beside
  `typescript` 6.0.3. Both packages have a command named `tsc`, and only one
  of them can be in `node_modules/.bin`. The `check` script therefore starts
  version 7 by its path, `node_modules/@typescript/native/bin/tsc`.
- Alternatives considered: version 7 alone. ESLint and TypeDoc crash with it,
  so tarlatan can move to version 7 alone only after changes in
  typescript-eslint (issue 13496) and TypeDoc (issue 3098). Snoot, another
  project of the owner, installs ESLint and TypeScript 6 in a folder of their
  own. Here seven test files, TypeDoc, and the vendored lint rules import
  `typescript` from the root.
- Footprint: dev-only. The package is about 5 MB. Its optional dependencies
  are one compiled program for each platform, and only the host's is installed
  (29 MB on an Apple silicon Mac).
- Fit: the command only. No file imports the package.
- Release cycle and maintenance: Microsoft; 7.0.2 came out on 2026-07-08 and
  7.1.2 on 2026-12-17.
- Security and supply chain: no install scripts. The platform package is a
  native binary from the npm registry, and the lockfile pins its hash.
- License: Apache-2.0.
- Pinning: exact `7.1.2`.
- Verification: version 7 reports no error in the repository, and it reported
  an error that the coordinator planted. The hosted run listed in the entry on
  `effect` type-checked with version 7.

## Lint stack (2026-11-14, branch `lint`)

Four more packages, all dev-only and exact-pinned, so that the baseline's
gates (no casts, throws, loops, mutation, async or throwing Schema calls in
core code; layer import edges) are enforced by machine. `bun pm ls --all`
went from 71 to 202 entries (+131). Measured apart in a scratch project,
eslint, @eslint/js and typescript-eslint account for nearly all of it
(about 105 entries beyond typescript); eslint-plugin-functional adds
about 5. No package here declares an install script; no native binaries.
The initial versions equal the ones the owner's lsatchapelhill project resolves
(`^9.39.2`, `^8.54.0`, `^9.0.4`), pinned exactly. License of all four: MIT.

- eslint 10.16.0 and @eslint/js 10.0.1: the linter and its
  recommended preset, pinned independently. Alternative:
  oxlint or biome (no type-aware typescript-eslint rules, none of the
  owner's existing rules to reuse). Release cycle: OpenJS Foundation,
  frequent minors; upgrades are reviews. typescript-eslint 8.74.0
  supports ESLint 10.
- typescript-eslint 8.74.0: parser and the strictTypeChecked and
  stylisticTypeChecked presets (type-aware: no-unsafe-*, no-floating-promises,
  consistent-type-assertions, no-non-null-assertion). Peer range accepts
  typescript 6.0.3. Pulls @typescript-eslint/{parser,eslint-plugin,utils,
  typescript-estree} and ts-api-utils.
- eslint-plugin-functional 10.0.1: only for `no-loop-statements`,
  `no-throw-statements`, `no-let` and `immutable-data`. The first two are also
  covered by core syntax selectors, so the plugin is redundant for them;
  `immutable-data` (assignment to properties, and array methods that mutate, such as
  sort and splice) and `no-let` cannot be done with core rules. It brings
  deepmerge-ts, is-immutable-type, ts-declaration-location,
  escape-string-regexp. Declined alternative: write the two rules ourselves
  (invented machinery; the plugin is published and used in lsatchapelhill).
- Upgrade review (2026-12-20): eslint 9.39.2 to 10.16.0, @eslint/js
  9.39.2 to 10.0.1, typescript-eslint 8.54.0 to 8.74.0 and
  eslint-plugin-functional 9.0.4 to 10.0.1, with TypeScript 5.9.3 to
  6.0.3. These are the exact pins the skills v4.0.0 effect-v4 lint
  bundle's check requires. `bun pm ls --all` goes from 195 to 192
  entries. The scratch lint run reported 13 errors, all in tests:
  - `max-nested-callbacks` (11): named the nested callbacks in the
    tests or at module scope, keeping their invocation timing.
  - `@typescript-eslint/no-unnecessary-template-expression` (1): used
    the digest string directly in the existing concatenation.
  - `@typescript-eslint/no-unsafe-class-instance-assignment` (1): used
    a recording proxy over the existing SQLite connection. It forwards
    the same operations, including injected query answers and close.

  The lint configuration remains byte-identical to the base. The
  vendored skills upgrade follows in dogfood-49b.

Taken from lsatchapelhill (`eslint-fp-rules.js`, `apps/api/eslint.config.js`):
the loop, `array[0]`, `.push`, `.length`, try, throw, instanceof, Promise,
async and JSON selectors; the three plugin rules; the strict and stylistic
preset pairing; generic array types; the layer-import rule. Core
`no-restricted-imports` replaces `eslint-plugin-import`'s
`no-restricted-paths` (that plugin was not installed: one rule does not
justify a package, and the core rule also bans `node:*` in core layers). Added from the effect-v4
and readable-functional-code skills: `Schema.decode*` Sync, Promise, v3 name
and `asserts` bans (as member access and as named imports from
`effect/Schema`), `Effect.run*` and `Effect.promise`, `getOrThrow`, `_tag`
reads, `while` and `do`, `await`, `Promise` types, `as` casts and `!`,
arrow-function style (`func-style`, `prefer-arrow-callback`), `no-let`.
Left out as app-specific or style: React, jsx-a11y, tenant, Stripe and path
rules; jsdoc, tsdoc, simple-import-sort, eslint-config-prettier, `quotes`,
`semi`, `no-warning-comments`, `prefer-destructuring`, `curly`,
`import/*` checks; the DOM entries of `ignoreAccessorPattern`.

Blind spots (gate-integrity): the syntax bans match the names `Schema`, `S`,
`Effect`, `Option`, `Result`, `JSON` and `Promise`; a rename on import
(`import { Schema as Sch }`) or destructuring (`const { decode } = Schema`)
escapes the member-access selectors, though the named-import ban catches
`import { decode } from "effect/Schema"`. `Effect.promise` is flagged
everywhere, with no allowlist. The import rule matches directory names in the
specifier (`**/features/**`), so a path that does not name the layer escapes
it. Fixtures in `lint-fixtures/` (run by `test/lint/fixtures.test.ts`) prove
each group can fail; they do not prove the list is complete.

## Native-method and null-check bans (2026-11-14, branch `idiom`)

No new package. An idiom audit found native `.filter`, `.map` and `.some`
calls, a `new Set`, an `=== undefined` check and a string-literal verdict
in core code. The rules ported from lsatchapelhill banned only
`array[0]`, `.push` and `.length`, and the effect-v4 skill's table did not
say that native collection methods give way to the `Array` and `String`
modules. In `src/domain`, `src/features` and `src/format` the config now
bans:

- native array methods (map, filter, some, every, find, findIndex,
  findLast, findLastIndex, reduce, reduceRight, flatMap, flat, forEach,
  includes, indexOf, lastIndexOf, slice, concat, join, sort, toSorted,
  reverse, toReversed, at, fill, splice, toSpliced) and native string
  methods (split, trim, trimStart, trimEnd, toLowerCase, toUpperCase,
  startsWith, endsWith, replace, replaceAll, padStart, padEnd, substring,
  charAt, repeat, localeCompare, normalize), with core ESLint
  `no-restricted-properties` and an `allowObjects` list of every
  namespace the `effect` package exports plus the aliases `Arr` and `S`;
- every member of the global `Object`;
- `new Set`, `new Map`, `new WeakSet` and `new WeakMap`;
- `===`, `!==`, `==` and `!=` against `undefined` or `null`, `typeof`
  comparisons, `??` and optional chaining (`no-restricted-syntax`).

Mechanism: neither typescript-eslint 8.54.0 nor eslint-plugin-functional
9.0.4 has a rule keyed on the receiver's type, so the ban is name-based.
No plugin was written. Blind spots: a receiver that happens to be named
like an Effect module (a local `Option` or `Arr` holding a plain array)
escapes; a method reached without naming it (`Reflect.apply`, a helper
outside the core layers) escapes; a method missing from the lists
escapes; a comparison against a variable that holds `undefined` escapes.
An Effect module imported under an unlisted alias is flagged, a false
positive that is fixed by listing the alias. Runtime, Program and the
facade are not covered, since they adapt native APIs. Tests are not
covered either. The fixtures list each method by name in
`test/lint/fixtures.test.ts`, apart from the config, so dropping a method
from the rule fails that test (checked by deleting `toSpliced` from the
rule: the test failed).

## effect/workflow and effect/cluster (subpaths of effect 4.2.3)

Added 2026-11-15. No new package: both ship inside the pinned `effect`.

- Status: not used. The owner's ruling on design revision 4 (2026-11-15)
  keeps tarlatan's hand-built log and recovery on SQLite: these modules run
  activities at least once with automatic retries, accept the first
  completion of a durable deferred without a match check, and give the
  durable queue no bound, and tarlatan needs the opposite of each. This
  entry and the tripwire stay so the question can be reopened.
- Why it was evaluated: durable workflows. Queues between stages (`DurableQueue`), approvals
  as durable deferreds (`DurableDeferred`), reset timers (`DurableClock`),
  with `Workflow`, `Activity` and `WorkflowEngine` on top. `effect/cluster`
  supplies the engine and storage: `SingleRunner`, `SqlMessageStorage`,
  `SqlRunnerStorage`, `ClusterWorkflowEngine`, `MessageStorage`,
  `RunnerStorage`.
- Stability: on 2026-12-31 the coordinator scanned 4.2.3. It has the same 50
  modules as 4.2.1, scanned on 2026-12-18, and their stability and since tags
  did not change. All the modules in both folders (including the index files)
  have `@stability unstable` in their module doc comments, and Effect may
  change or remove these modules in any release. The owner had accepted the
  `unstable` tag on 2026-11-15 when asking for the evaluation. He later ruled
  that tarlatan does not build on these modules (see "Status" above).
- Tripwire: `test/docs/stability-watch.test.ts` compares the installed
  effect's module-level `@stability` and `@since` tags, the module list and
  the effect version with `docs/stability-watch.json`. A mismatch fails the
  test. On failure: update the JSON and this entry, and tell the owner, so
  the decision is revisited. Blind spots are listed in the test file; the
  main one is that it sees only what an installed version says, so it fires
  at an upgrade and cannot fire at an announcement.
- Release cycle and maintenance: same as `effect`; upgrades are reviews.
- License and pinning: as `effect`.

## typedoc 0.28.20 (2026-11-16)

- Why: the owner asked for generated API documentation from the TSDoc in
  `src/`, published to GitHub Pages. `bun run docs` writes the site to
  `site/` (ignored by git); `.github/workflows/docs.yml` builds it and
  deploys it on each push to `main`.
- Alternatives considered: `@microsoft/api-extractor` with
  `api-documenter` (built for published libraries, needs a declaration
  build first); hand-written Markdown (drifts from the code).
- Footprint: dev-only. Five direct dependencies (`@gerrit0/mini-shiki`,
  `lunr`, `markdown-it`, `minimatch`, `yaml`); the install added 20
  packages. Nothing in `src/` imports it.
- Fit: `typedoc.json` documents every module under `src/`, maps Effect
  symbols to Effect's API reference, requires documentation on
  declarations (not fields) and treats every warning as an error, so the
  docs build also fails on an undocumented declaration or a broken link.
- Release cycle and maintenance: TypeStrong organization, frequent
  releases; 0.28.20 was released 2026-07-05 and supports TypeScript 5.0
  to 6.0 (this project pins 6.0.3). Minor releases change options, so
  every upgrade is a review.
- Security and supply chain: no install scripts. It runs in CI with read
  access only; the deploy job alone has `pages: write` and
  `id-token: write`.
- License: Apache-2.0, compatible with this project's license.
- Pinning: exact `0.28.20`, resolved into `bun.lock`. The three GitHub
  Pages actions are pinned by commit: `actions/configure-pages` v6.0.0,
  `actions/upload-pages-artifact` v5.0.0, `actions/deploy-pages` v5.0.1.

## bun:sqlite (built into Bun 1.3.6), 2026-11-17

- Why: Part B's shared usage ledger and project event logs are SQLite
  files (design "Usage ledger", "Where the ledger lives"): WAL mode, one
  `BEGIN IMMEDIATE` per write, a `busy_timeout`, unique keys that make a
  repeated charge or cancel a no-op. The owner approved this intake with
  Part B's first milestone.
- Alternatives considered: `better-sqlite3` (a native npm module with an
  install step and a prebuilt binary to trust; no gain under Bun);
  `@effect/sql-sqlite-bun` (wraps the same driver, adds a dependency and
  an abstraction the design does not need yet); a JSON file with a lock
  (no transactions, no unique keys).
- Footprint: no new package. `bun:sqlite` ships inside the Bun runtime the
  project already pins (1.4.5 in CI since 2026-12-08; 1.3.6 before). Only `src/runtime/` may import it;
  the lint layer table bars `bun:*` from every core layer.
- Fit: synchronous calls, wrapped in Effect at the Runtime boundary;
  `PRAGMA journal_mode=WAL`, `PRAGMA busy_timeout`, and explicit
  `BEGIN IMMEDIATE` ... `COMMIT` per write.
- Version: `select sqlite_version()` under Bun 1.3.6 on the owner's Mac
  reports 3.51.0. Bun's documentation says macOS builds use the system
  SQLite library while Linux builds bundle their own, so CI may run a
  different SQLite version (unverified). The code relies only on features
  present in SQLite 3.x for many years (WAL, `BEGIN IMMEDIATE`, unique
  constraints, `busy_timeout`).
- Release cycle and maintenance: it changes only when Bun does; a Bun
  upgrade is a review of this record.
- Security and supply chain: nothing downloaded beyond Bun itself;
  extension loading is compiled out (`OMIT_LOAD_EXTENSION` in the compile
  options observed).
- License: SQLite is public domain; Bun is MIT.
- Pinning: by the Bun version (`bun-version: 1.4.5` in CI since
  2026-12-08; see "Bun 1.4.5" below). Under 1.4.5 the bundled SQLite on
  Linux is 3.54.1; macOS uses the system library.

## Bun 1.4.5 (upgrade from 1.3.6), 2026-12-08

- Why: under Bun 1.3.6 on Linux, a dead holder's fd 3 channel socket
  (`node:child_process` with an extra stdio pipe) is closed two or three
  times, and the late close lands on the same descriptor number reused by
  the next holder's channel. That holder reads EOF before its request,
  kills its group and exits, so `tl check` recorded a fast command after
  one ended by SIGTERM as `Lost(RunHolderDied)`. CI failed twice on
  b6231ce (`check-output-real`); a Linux container reproduced it, and
  strace showed `close(28)` return EBADF on the old socket and then close
  the new channel's descriptor just after the spawn. `tl-test` runs one
  holder per process and never met it. Tarlatan never closes the channel
  itself. The owner chose the upgrade over a workaround.
- Evidence: the repro passes under 1.4.5 (Linux container). The full
  suite passes under 1.4.5 on the owner's Mac (632 files) and on Linux as
  a non-root user in a git repository, except three timing-sensitive
  files that fail under both versions when two containers share the VM
  and pass under both when run alone. The closest release note is 1.4.0's
  "Bun.spawn(): extra stdio file descriptors exposed via .stdio are no
  longer double-closed"; whether it is this fix is unverified.
- Changes reviewed (bun.com/blog, 1.3.7 to 1.4.5): 1.4.0 is Bun's Rust
  rewrite; `bun --bun` no longer loads `.env` (the repository's `.env`
  is ignored and unrelated to the code); `spawn()` ignores
  `options.encoding`; `stdio: "ignore"` at fd 3 or above leaves that fd
  closed (tarlatan uses "ignore" only at fd 0); fs opens with O_CLOEXEC
  (1.4.3); bun:sqlite's `db.close()` finalizes statements, `exec()` stops
  at the first failing statement, and pending writes commit at exit
  (1.4.4); vitest is officially supported from 1.4.0. Security fixes in
  1.4.0 to 1.4.5 (TLS, HTTP/2 and HTTP/3, DNS) touch no tarlatan path.
- Release cycle: 1.4.5 was released 2026-11-19, more than two weeks
  before this pin. A Bun upgrade stays a review of this record and of
  bun:sqlite's.
- Pinning: `bun-version: 1.4.5` in check.yml and docs.yml. The owner's
  machine still runs 1.3.6 until it is upgraded there; macOS did not show
  the fault.

## bun:ffi (built into Bun 1.4.5), 2026-12-11

- Why: on macOS fsync(2) hands data to the drive and does not flush the
  drive's cache; only `fcntl(fd, F_FULLFSYNC)` does (fsync(2), fcntl(2)).
  Bun 1.4.5's `fsyncSync` is libc `fsync` (`oven-sh/bun` at
  `bun-v1.4.5`, `src/sys/lib.rs:3120`), and `node:fs` offers no call for
  the full flush. Dogfood-38 ruling 2 (owner, 2026-12-11) has every file
  flush on macOS call it through `bun:ffi`.
- Alternatives considered: a native npm addon (an install step and a
  binary to trust, for one system call); starting a helper process per
  flush (a process on every publish, and the process gate); SQLite's
  `fullfsync` alone (it covers the log and the ledger; the state files
  their records name would stay on `fsync`).
- Footprint: no new package and nothing outside Bun. The import says
  `import { dlopen, read } from "bun:ffi"`, in
  `src/runtime/full-flush-native.ts` only; the lint layer table bars
  `bun:*` from every core layer. The project declares the parts it uses
  itself (`src/runtime/bun-ffi-os.d.ts`).
- How much is used: `dlopen` of `/usr/lib/libSystem.B.dylib` and two
  symbols. `fcntl` is bound as `(i32, i32) -> i32` and called with
  `F_FULLFSYNC` (51, `MacOSX.sdk/usr/include/sys/fcntl.h:259`) and no
  third argument: the prototype is `int fcntl(int, int, ...)` (`:605`),
  and on Apple arm64 the two fixed arguments go in registers, while a
  variadic one would go on the stack, which this binding cannot express,
  so none may be added. `__error`, bound as `() -> ptr`, gives the
  address of errno, read with `read.i32` right after a failed `fcntl`,
  for the fallback's stderr line and never to decide anything. Ruling 3
  first counted one symbol; the owner amended it (2026-12-11, review
  `mxjvnw55-k2rhra` F3) to these two, `fcntl` and `__error`, since the
  errno the stderr line must name needs the second.
- Limits: `bun:ffi` is marked experimental by Bun. Nothing is loaded
  until the first flush on macOS, and on another platform the loader is
  never called. A load failure fails the flush; it is never skipped.
  Between the failed `fcntl` and the errno read the engine could make a
  system call of its own that fails and overwrites errno; the errno is
  used only in the stderr line, never to decide the fallback.
- Tripwire: `test/program/production-flush.test.ts` covers both symbols.
  It checks the declared signatures of `fcntl` and `__error`. On macOS it
  loads the production binding, flushes a real file through `fcntl`, and
  calls `fcntl` on a bad descriptor and then `__error`, which must read
  back EBADF. A Bun upgrade that breaks either symbol or its declaration
  fails it.
- Release cycle and maintenance: Bun's, already pinned at 1.4.5; a Bun
  upgrade is a review of this record.
- Security and supply chain: nothing downloaded; the library opened is
  the system's libc, by absolute path.
- License: Bun is MIT.
- Pinning: by the Bun version.

## Vendored skills: effect-v4, readable-functional-code, decision-core-architecture (2026-11-29)

- Why: tarlatan launches Claude with `--setting-sources project,local`
  (owner ruling L03), so the owner's user skills never reach the
  implementer or the corrector. AGENTS.md tells them to load these three
  skills; without copies in the repository they had only AGENTS.md's
  summary and the lint. The owner ruled vendoring a must for tarlatan's
  own development (2026-11-29).
- Source: the owner's skills repository
  (github.com/Ethan826/skills), `skills/effect-v4`,
  `skills/readable-functional-code` and
  `skills/decision-core-architecture`, at commit
  b2de7fbf1ca97975361b148814604c1d75eb8ee2 (v3.0.0, owner request
  2026-12-18), read from the tag with `git show` and copied unchanged into
  `.claude/skills/`.
- Refresh to v5.0.0 (dogfood-49b2): the owner approved vendoring skills
  v5.0.0 when dogfood-49b1 closed (2026-12-21, "When 49b1 closes you
  should vendor 5"). The copies are now commit
  b04148ee01b07596017ea7a376387199a8fd93ae (tag `v5.0.0`), replaced by
  the coordinator from `git archive` of that commit, 35 files with their
  digests in `VENDORED.json`. The refresh adds the effect-v4 lint bundle
  in `effect-v4/lint/`: `bundle.json`, its verifier `bundle.verify.js`,
  the recursion rule and audit (`recursion.*.js`) and the
  string-concatenation rule (`concat.rule.js`). Tarlatan uses the
  recursion rule, its audit and the string-concatenation rule from the
  bundle. `eslint.rules.recursion.js` checks the whole bundle with
  `verifyBundle` before it loads `recursion.rule.js` and `concat.rule.js`,
  and turns `rigor/no-unbounded-recursion` on at severity 2 for
  `src/**/*.ts`, with no approved recursions. `bun run recursion` runs the
  audit, with the approvals manifest named by
  `TARLATAN_RECURSION_APPROVALS` and no default. Since dogfood-49c Tarlatan
  enforces the identity-value rules through its own copy,
  `eslint.rules.identities.js`, which a parity test compares with the
  bundle. Since dogfood-49d `rigor/no-string-concatenation` is on at
  severity 2 for every linted `.ts` file outside `test/`, in the same
  `rigor` plugin object as the recursion rule.
- Gate review: the local ESLint rules now forbid direct
  `Schema.Literals(Record.values(...))`, restrict class mutation to field
  assignments and explicitly forbid all three type-error suppression
  directives. They include the new Effect namespaces and fail on warnings.
  Existing no-inline-config coverage includes JavaScript. The stricter Format
  import rule and local rule messages stay. The existing bans on `.push()` and
  `Object.freeze` stay because the requested changes concern additions and
  tightening. The TSDoc gate uses the installed TypeScript 6.0.3 parser; the
  gate does not use the TypeScript 7 native API, which the reference gate
  uses. The declaration budgets are unchanged.
- Footprint: at v3.0.0, ten text files (Markdown, JSON, an SVG, and the
  skills' bundled lint config, diagram generator and TSDoc gate), none
  imported by `src/` or run by any script. Since v5.0.0, 35 files; the
  ESLint configuration imports the lint bundle's verifier, its recursion
  rule and, since dogfood-49d, its string-concatenation rule, and
  `bun run recursion` runs its audit. `src/` imports none of
  them.
- Pinning: `.claude/skills/VENDORED.json` names the source and the full
  commit and records each file's SHA-256;
  `test/docs/vendored-skills.test.ts` fails when a file is edited, added
  or removed (each shown by a mutant on 2026-11-29). To refresh: archive
  a reviewed commit, replace the directories, rewrite the manifest, and
  record the new commit here.
- Gates: `.claude/skills/**` is excluded from the prose gate
  (`tools/prose/check.sh`) and from being linted (`eslint.config.js`), as
  `node_modules` is, by the owner's ruling of 2026-11-29: their quality
  gate is their own repository's (decision-core-architecture keeps
  reviewed prose exceptions there), and the hash pin stops local edits.
- Codex, launched by tarlatan as the reviewer, does not read
  `.claude/skills/`; it reads the repository's `.agents/skills` and
  `.codex/skills`, and the user's `~/.agents/skills` and `~/.codex`
  (`research/live/codex-discovery-2026-11-29.md`). The reviewer does not
  see these copies yet.
- License: MIT, as the source repository.

## picomatch 4.0.7 and @types/picomatch 4.0.3 (2026-11-30)

- Why: `tl-test` matches the files an agent names against each test
  command's configured patterns (agent-run tests design, A12; plan Task
  1.1). The design names picomatch, with `dot: false`, no braces and no
  extended globs, as the published matcher.
- Alternatives considered: a hand-written glob translation (an invented
  matcher, against "compose published primitives"; the oracle in Task 1.2
  translates by hand only to judge picomatch); minimatch (differs from
  picomatch on dot-directories, A12, and pulls in brace-expansion).
- Footprint: picomatch has no dependencies and was already installed
  through tinyglobby (vitest), at the same version, so `bun.lock` gains
  only its direct entry. `@types/picomatch` is dev-only, types only, no
  dependencies.
- Fit: imported only by `src/features/test-arguments.ts`, a pure check.
  Calls pass `windows: false`, so picomatch does not consult
  `process.platform` (dogfood-10 task review, M1). The lint rule bans only
  `node:` and `bun` imports in core layers; this is the first package
  other than `effect` imported there, by the approved plan.
- Release cycle and maintenance: micromatch organization; 4.x has been
  stable since 2024. The types come from DefinitelyTyped, 4.0.3
  (2026-04-03).
- Security and supply chain: no install scripts in either package (its
  scripts are lint and tests only).
- License: MIT (both).
- Pinning: exact `4.0.7` and `4.0.3`.

## prettier 3.10.1 (2026-12-04)

- Why: readable-functional-code, which AGENTS.md adopts for `src/` and
  `test/`, limits lines to 80 columns (rule 7). About 11,400 lines were
  wider; laying code out to a width is a formatter's job, and the
  project had none. The owner chose Prettier (2026-12-04). It lays out
  code only: rule 7 says a formatter does not enforce the limit, since it leaves
  long comments and strings as they are. The lint gate enforces the
  limit, and long comments and strings are rewrapped by hand.
- Alternatives considered: dprint (smaller, offered first; the owner
  chose Prettier); rewrapping by hand (slower, error-prone, and nothing
  keeps new code laid out).
- Footprint: no dependencies; dev-only. `bun run format` writes the
  TypeScript of `src/` and `test/`; `bun run format:check`
  checks it. `lint-fixtures/` is excluded, since its files must keep
  their violations, as are vendored files.
- Fit: run as a command, never imported.
- Release cycle and maintenance: the Prettier organization; 3.x stable
  since 2023, frequent patch releases; a minor can change layout, so an
  upgrade is a reviewed reformat of the tree. 3.10.2 (2026-12-03) was
  too new; 3.10.1 is from 2026-11-12.
- Security and supply chain: no install scripts.
- License: MIT.
- Pinning: exact `3.10.1`. `.prettierrc.json` sets width 80 and the
  style the code already used: no semicolons, double quotes and
  trailing commas. A reformat changes only how lines wrap.

## markdown-it 14.3.3 and @types/markdown-it 14.2.0 (2026-12-08)

- Why: the `Review incomplete:` marker scan
  (`src/format/review-incomplete.ts`) must skip fenced and indented
  code. Its hand-written CommonMark subset needed a third round of fixes
  and still misread two fence cases (dogfood-26's second gate, F1,
  still open in dogfood-27 as C1). Which lines are code is CommonMark's
  rule, so a published parser decides it.
- Alternatives considered: commonmark.js 0.31 (the spec authors'
  reference implementation; new to the lockfile, released less often);
  micromark (fully spec-compliant, the largest footprint); keeping the
  hand-written scanner (an invented parser, against "compose published
  primitives"). The owner chose markdown-it (2026-12-08).
- Footprint: markdown-it and its six dependencies (argparse, entities,
  linkify-it, mdurl, punycode.js, uc.micro) were already installed
  through TypeDoc at the same versions, so `bun.lock` gains only its
  direct entry. `@types/markdown-it` (markdown-it ships no types) brings
  `@types/linkify-it` 5.0.0 and `@types/mdurl` 2.0.0, dev-only, types
  only.
- Fit: in `src/`, imported only by the marker scan in Format, in the
  `commonmark` preset, as Format imports picomatch. The scan reads the
  block tokens to tell code from prose, and tarlatan's own code then
  decides what counts as the marker. Some tests import markdown-it too,
  such as the test of the account's Markdown.
- Release cycle and maintenance: markdown-it organization, active; 14.x
  since 2024. The types come from DefinitelyTyped.
- Security and supply chain: no install scripts in any of these
  packages (markdown-it's scripts are only for building, documentation
  and testing).
- License: MIT for markdown-it, linkify-it, mdurl, punycode.js,
  uc.micro and the types; BSD-2-Clause for entities; Python-2.0 for
  argparse, which only markdown-it's command-line tool loads.
- Pinning: exact `14.3.3` and `14.2.0`.

## Considered and declined

- oxlint and biome: see above.
