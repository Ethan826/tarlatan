// What status shows about kept refs (dogfood-8 owner ruling 6), from the
// listed refs and the log alone: the point a ref's name reads as, every
// ref grouped by session id with an orphan marked when no `SnapshotKept`
// names it, and every attempt of the open session with no kept end tree,
// finished, interrupted or attested ended by the owner (review F4).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result } from "effect"
import { type ProjectEvent, SnapshotKept } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
  ListedRef,
  UnresolvedRef,
} from "../../src/domain/kept-snapshots.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  attemptsWithoutEndTree,
  entryOfNamed,
  guardedDirectoriesOf,
  hasDotSegment,
  isLinkedGitDirOf,
  keptRefsBySession,
  liesUnder,
  linkedCommonDirText,
  listingGap,
  looseDirectoriesOf,
  namesAsWritten,
  pointOfRef,
  reflogDirectoriesOf,
  resolvedLooseRef,
  unlistedLooseNames,
  withUnresolvedRefs,
} from "../../src/features/kept-refs.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { decodeRefListing } from "../../src/format/ref-listing.ts"
import {
  endedByOwner,
  finished,
  hash,
  intended,
  launched,
  opened,
  opId,
  reported,
  sessionId,
} from "./session-fixtures.ts"

const tree = Revision.make("c".repeat(40))
const commit = Revision.make("d".repeat(40))
const otherSession = SessionId.make("s-2")

/** The tree status shows for a ref that points at a kept commit. */
const shownTree = Option.some(tree)

/** The `SnapshotKept` of `point` in session `id`, on `ref`. */
const kept = (id: SessionId, point: KeptPoint, ref: string) =>
  new SnapshotKept({ sessionId: id, point, tree, ref, excludeDigest: hash })

/** A listed ref named `ref`. */
const listed = (ref: string) =>
  new ListedRef({ ref, object: commit, tree: Option.some(tree) })

describe("pointOfRef", () => {
  it("reads open, start and end refs by the writer's segments", () => {
    expect(pointOfRef("refs/tarlatan/s-1/open")).toEqual(
      Option.some(new KeptAtOpen()),
    )
    expect(pointOfRef("refs/tarlatan/s-1/op-2/start")).toEqual(
      Option.some(new KeptAtStart({ opId: OpId.make("op-2") })),
    )
    expect(pointOfRef("refs/tarlatan/s-1/op-2/end")).toEqual(
      Option.some(new KeptAtEnd({ opId: OpId.make("op-2") })),
    )
  })

  it("reads no point from any other shape", () => {
    expect(pointOfRef("refs/tarlatan/s-1")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/start")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/op-2/middle")).toEqual(Option.none())
    expect(pointOfRef("refs/tarlatan/s-1/op-2/start/more")).toEqual(
      Option.none(),
    )
    expect(pointOfRef("refs/tarlatan/s-1/.bad/start")).toEqual(Option.none())
  })
})

describe("keptRefsBySession", () => {
  it("groups the refs by session id in git's order and marks a ref no SnapshotKept names as an orphan", () => {
    const start = new KeptAtStart({ opId: opId(1) })
    const refs = [
      listed("refs/tarlatan/s-1/op-1/end"),
      listed("refs/tarlatan/s-1/op-1/start"),
      listed("refs/tarlatan/s-1/open"),
      listed("refs/tarlatan/s-2/open"),
    ]
    const log = [
      kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open"),
      kept(sessionId, start, "refs/tarlatan/s-1/op-1/start"),
      kept(otherSession, new KeptAtOpen(), "refs/tarlatan/s-2/open"),
    ]
    expect(keptRefsBySession(refs, log)).toEqual([
      {
        sessionId: "s-1",
        refs: [
          {
            ref: "refs/tarlatan/s-1/op-1/end",
            tree: shownTree,
            point: Option.some(new KeptAtEnd({ opId: opId(1) })),
            orphan: true,
          },
          {
            ref: "refs/tarlatan/s-1/op-1/start",
            tree: shownTree,
            point: Option.some(start),
            orphan: false,
          },
          {
            ref: "refs/tarlatan/s-1/open",
            tree: shownTree,
            point: Option.some(new KeptAtOpen()),
            orphan: false,
          },
        ],
      },
      {
        sessionId: "s-2",
        refs: [
          {
            ref: "refs/tarlatan/s-2/open",
            tree: shownTree,
            point: Option.some(new KeptAtOpen()),
            orphan: false,
          },
        ],
      },
    ])
  })

  it("shows a ref that points at no commit with no tree, beside a kept one", () => {
    const odd = new ListedRef({
      ref: "refs/tarlatan/s-1/op-1/end",
      object: tree,
      tree: Option.none(),
    })
    const log = [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")]
    expect(
      keptRefsBySession([odd, listed("refs/tarlatan/s-1/open")], log),
    ).toEqual([
      {
        sessionId: "s-1",
        refs: [
          {
            ref: "refs/tarlatan/s-1/op-1/end",
            tree: Option.none(),
            point: Option.some(new KeptAtEnd({ opId: opId(1) })),
            orphan: true,
          },
          {
            ref: "refs/tarlatan/s-1/open",
            tree: shownTree,
            point: Option.some(new KeptAtOpen()),
            orphan: false,
          },
        ],
      },
    ])
  })

  it("shows an unresolved ref with no tree, an orphan unless the log names it (review 2 F2)", () => {
    const log = [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")]
    const refs = [
      new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
      new UnresolvedRef({ ref: "refs/tarlatan/s-1/open" }),
    ]
    expect(keptRefsBySession(refs, log)).toEqual([
      {
        sessionId: "s-1",
        refs: [
          {
            ref: "refs/tarlatan/s-1/op-1/end",
            tree: Option.none(),
            point: Option.some(new KeptAtEnd({ opId: opId(1) })),
            orphan: true,
          },
          {
            ref: "refs/tarlatan/s-1/open",
            tree: Option.none(),
            point: Option.some(new KeptAtOpen()),
            orphan: false,
          },
        ],
      },
    ])
  })

  it("marks every ref an orphan when the log names none, and lists nothing when git lists nothing", () => {
    expect(keptRefsBySession([listed("refs/tarlatan/s-9/odd")], [])).toEqual([
      {
        sessionId: "s-9",
        refs: [
          {
            ref: "refs/tarlatan/s-9/odd",
            tree: shownTree,
            point: Option.none(),
            orphan: true,
          },
        ],
      },
    ])
    expect(
      keptRefsBySession(
        [],
        [kept(sessionId, new KeptAtOpen(), "refs/tarlatan/s-1/open")],
      ),
    ).toEqual([])
  })
})

describe("withUnresolvedRefs (review 2 F2)", () => {
  it("adds each loose ref git did not list as unresolved, all in name order, and none it listed", () => {
    const gitListed = [
      listed("refs/tarlatan/s-1/op-1/start"),
      listed("refs/tarlatan/s-1/open"),
    ]
    const loose = [
      "refs/tarlatan/s-1/open",
      "refs/tarlatan/s-2/open",
      "refs/tarlatan/s-1/op-1/end",
    ]
    expect(withUnresolvedRefs(gitListed, loose)).toEqual([
      new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
      listed("refs/tarlatan/s-1/op-1/start"),
      listed("refs/tarlatan/s-1/open"),
      new UnresolvedRef({ ref: "refs/tarlatan/s-2/open" }),
    ])
  })

  it("is git's listing alone when every loose ref is listed or there is none", () => {
    const gitListed = [listed("refs/tarlatan/s-1/open")]
    expect(withUnresolvedRefs(gitListed, ["refs/tarlatan/s-1/open"])).toEqual(
      gitListed,
    )
    expect(withUnresolvedRefs(gitListed, [])).toEqual(gitListed)
  })

  it("leaves out, never throws on, a loose name that is not a kept ref's name (review 3 F4)", () => {
    const gitListed = [listed("refs/tarlatan/s-1/open")]
    const loose = ["refs/tarlatan/s-1/bad\nname", "refs/tarlatan/s-1/op-1/end"]
    expect(withUnresolvedRefs(gitListed, loose)).toEqual([
      new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
      listed("refs/tarlatan/s-1/open"),
    ])
  })
})

describe("unlistedLooseNames (review 3 F4)", () => {
  it("names each loose name git did not list, whatever it is, in its order", () => {
    const loose = [
      "refs/tarlatan/s-1/open",
      "refs/tarlatan/s-1/bad\nname",
      "refs/tarlatan/s-1/op-1/end",
    ]
    expect(
      unlistedLooseNames([listed("refs/tarlatan/s-1/open")], loose),
    ).toEqual(["refs/tarlatan/s-1/bad\nname", "refs/tarlatan/s-1/op-1/end"])
  })
})

describe("listingGap (review 3 F3)", () => {
  it("is none for the files backend, set or not", () => {
    expect(listingGap(Option.none())).toEqual(Option.none())
    expect(listingGap(Option.some("files"))).toEqual(Option.none())
  })

  it("names the storage and the dangling symbolic ref that may be missing on any other backend", () => {
    const gap = Option.getOrElse(listingGap(Option.some("reftable")), () => "")
    expect(gap).toContain("reftable storage")
    expect(gap).toContain("dangling symbolic ref")
  })
})

describe("attemptsWithoutEndTree", () => {
  /** Two finished attempts, then `last` for attempt 3. */
  const eventsEndingIn = (last: ReadonlyArray<ProjectEvent>) => [
    opened(),
    intended(1),
    finished(1, new Success()),
    reported(1),
    intended(2),
    finished(2, new Success()),
    reported(2),
    intended(3),
    ...last,
  ]

  /** A KeptAtEnd for attempt 2 of this session, one for attempt 1 of another, and a start of attempt 1. */
  const ends = [
    kept(
      sessionId,
      new KeptAtEnd({ opId: opId(2) }),
      "refs/tarlatan/s-1/op-2/end",
    ),
    kept(
      otherSession,
      new KeptAtEnd({ opId: opId(1) }),
      "refs/tarlatan/s-2/op-1/end",
    ),
    kept(
      sessionId,
      new KeptAtStart({ opId: opId(1) }),
      "refs/tarlatan/s-1/op-1/start",
    ),
  ]

  it.effect(
    "names a finished attempt with no KeptAtEnd of that session, and an interrupted one with no Finished",
    () =>
      Effect.gen(function* () {
        const session = yield* Effect.fromOption(
          openSessionOf(foldSession(eventsEndingIn([launched(3)])).state),
        )
        expect(attemptsWithoutEndTree(session, ends)).toEqual([
          opId(1),
          opId(3),
        ])
      }),
  )

  it.effect("names an attempt the owner attested ended", () =>
    Effect.gen(function* () {
      const session = yield* Effect.fromOption(
        openSessionOf(
          foldSession(eventsEndingIn([launched(3), endedByOwner(3)])).state,
        ),
      )
      expect(attemptsWithoutEndTree(session, ends)).toEqual([opId(1), opId(3)])
    }),
  )
})

describe("liesUnder (review F3A)", () => {
  const prefix = "refs/tarlatan/s-1/"

  it("holds for a name below the prefix, at any depth", () => {
    expect(liesUnder(prefix, "refs/tarlatan/s-1/open")).toBe(true)
    expect(liesUnder(prefix, "refs/tarlatan/s-1/op-1/end")).toBe(true)
  })

  it("fails for the prefix itself, another session, and a name that climbs out with ..", () => {
    expect(liesUnder(prefix, "refs/tarlatan/s-1")).toBe(false)
    expect(liesUnder(prefix, "refs/tarlatan/s-10/open")).toBe(false)
    expect(liesUnder(prefix, "refs/tarlatan/s-1/../../heads/main")).toBe(false)
    expect(liesUnder(prefix, "refs/tarlatan/s-1/..")).toBe(false)
  })

  it("compares the normalized names, so empty and . segments do not count", () => {
    expect(liesUnder(prefix, "refs/tarlatan//s-1/./open")).toBe(true)
    expect(liesUnder(prefix, "refs/tarlatan/s-2/../s-1/open")).toBe(true)
  })
})

describe("looseDirectoriesOf (review F3A)", () => {
  it("names every directory from refs/tarlatan down to the ref's own, never the ref's file", () => {
    expect(looseDirectoriesOf("refs/tarlatan/s-1/op-1/end")).toEqual([
      "refs/tarlatan",
      "refs/tarlatan/s-1",
      "refs/tarlatan/s-1/op-1",
    ])
    expect(looseDirectoriesOf("refs/tarlatan/s-1/open")).toEqual([
      "refs/tarlatan",
      "refs/tarlatan/s-1",
    ])
  })
})

describe("guardedDirectoriesOf (review F4A)", () => {
  it("starts at the refs directory itself and names each directory once", () => {
    expect(
      guardedDirectoriesOf([
        "refs/tarlatan/s-1/open",
        "refs/tarlatan/s-1/op-1/end",
      ]),
    ).toEqual([
      "refs",
      "refs/tarlatan",
      "refs/tarlatan/s-1",
      "refs/tarlatan/s-1/op-1",
    ])
  })

  it("checks the refs directory even when nothing is listed", () => {
    expect(guardedDirectoriesOf([])).toEqual(["refs"])
  })
})

describe("reflogDirectoriesOf (review F5D)", () => {
  it("starts at the logs directory itself and mirrors each guarded directory under it", () => {
    expect(
      reflogDirectoriesOf([
        "refs/tarlatan/s-1/open",
        "refs/tarlatan/s-1/op-1/end",
      ]),
    ).toEqual([
      "logs",
      "logs/refs",
      "logs/refs/tarlatan",
      "logs/refs/tarlatan/s-1",
      "logs/refs/tarlatan/s-1/op-1",
    ])
  })

  it("checks the logs and logs/refs directories even when nothing is listed", () => {
    expect(reflogDirectoriesOf([])).toEqual(["logs", "logs/refs"])
  })
})

describe("namesAsWritten (review F5A)", () => {
  it("matches the same path, one trailing slash aside", () => {
    expect(namesAsWritten("/repo/.git", "/repo/.git")).toBe(true)
    expect(namesAsWritten("/repo/.git", "/repo/.git/")).toBe(true)
    expect(namesAsWritten("/repo/.git/", "/repo/.git")).toBe(true)
  })

  it("refuses any . or .. segment, even one that would lead back by name", () => {
    expect(namesAsWritten("/repo/.git", "/repo/.git/hop/..")).toBe(false)
    expect(namesAsWritten("/repo/.git", "/repo/./.git")).toBe(false)
    expect(namesAsWritten("/repo/../repo/.git", "/repo/../repo/.git")).toBe(
      false,
    )
    expect(hasDotSegment("/repo/.git/..")).toBe(true)
    expect(hasDotSegment("/repo/.git/..x/.y")).toBe(false)
  })

  it("refuses another path, a relative one included", () => {
    expect(namesAsWritten("/repo/.git", "/elsewhere.git")).toBe(false)
    expect(namesAsWritten("/repo/.git", "repo/.git")).toBe(false)
    expect(namesAsWritten("/repo/.git", "/repo/.git//")).toBe(false)
  })
})

describe("isLinkedGitDirOf (review F5A)", () => {
  it("accepts a git directory directly under the recorded common directory's worktrees", () => {
    expect(linkedCommonDirText).toBe("../..")
    expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/w")).toBe(true)
    expect(isLinkedGitDirOf("/repo/.git/", "/repo/.git/worktrees/w/")).toBe(
      true,
    )
  })

  it("refuses one nested deeper, outside, unnamed or with a . or .. segment", () => {
    expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/w/x")).toBe(
      false,
    )
    expect(isLinkedGitDirOf("/repo/.git", "/other/.git/worktrees/w")).toBe(
      false,
    )
    expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/")).toBe(false)
    expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/..")).toBe(
      false,
    )
    expect(
      isLinkedGitDirOf("/repo/.git", "/repo/.git/hop/../worktrees/w"),
    ).toBe(false)
    expect(isLinkedGitDirOf("/repo/.git", "/repo/.git")).toBe(false)
  })
})

describe("resolvedLooseRef (review F3B)", () => {
  it("lists a loose name git resolved by name with its object and tree", () => {
    expect(
      resolvedLooseRef("refs/tarlatan/s-1/op-1/end", commit, Option.some(tree)),
    ).toEqual(
      Option.some(
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/end",
          object: commit,
          tree: Option.some(tree),
        }),
      ),
    )
  })

  it("gives none for a name that is no kept ref's", () => {
    expect(resolvedLooseRef("refs/heads/main", commit, Option.none())).toEqual(
      Option.none(),
    )
  })
})

/** Each named ref of `output`, as `for-each-ref` lists it, with what its lookup found, in git's order. */
const entriesOf = (
  output: string,
  found: ReadonlyArray<Option.Option<Option.Option<Revision>>>,
) =>
  Result.map(decodeRefListing(output), (named) =>
    Arr.zipWith(named, found, entryOfNamed),
  )

// The first three cases below held `%(tree)` in the decoder's own tests
// until dogfood-8a3 moved each ref's tree to its own lookup; they keep
// their names and assertions here, where the tree is now resolved
// (dogfood-8a4 F3, dogfood-8a4 re-review F2).
describe("entryOfNamed (dogfood-8a3 ruling 1, dogfood-8a4)", () => {
  it("decodes each line into its ref, object and tree, in git's order", () => {
    const output = `refs/tarlatan/s-1/op-1/end\0${commit}\nrefs/tarlatan/s-1/open\0${tree}\n`
    expect(
      entriesOf(output, [
        Option.some(Option.some(tree)),
        Option.some(Option.some(commit)),
      ]),
    ).toEqual(
      Result.succeed([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/end",
          object: commit,
          tree: Option.some(tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: tree,
          tree: Option.some(commit),
        }),
      ]),
    )
  })

  it("decodes a ref that points at a tree or a blob with no tree, beside a kept commit", () => {
    const output = `refs/tarlatan/s-1/op-1/end\0${commit}\nrefs/tarlatan/s-1/odd\0${tree}\n`
    expect(
      entriesOf(output, [
        Option.some(Option.some(tree)),
        Option.some(Option.none()),
      ]),
    ).toEqual(
      Result.succeed([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/end",
          object: commit,
          tree: Option.some(tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/odd",
          object: tree,
          tree: Option.none(),
        }),
      ]),
    )
  })

  it("decodes a name git accepts that holds U+2028 or U+2029, beside the others (review 3 F4 re-review)", () => {
    const lineSeparator = "refs/tarlatan/s-1/line sep"
    const paragraphSeparator = "refs/tarlatan/s-1/para sep"
    const output = `${lineSeparator}\0${commit}\nrefs/tarlatan/s-1/open\0${commit}\n${paragraphSeparator}\0${commit}\n`
    expect(
      entriesOf(output, [
        Option.some(Option.some(tree)),
        Option.some(Option.some(tree)),
        Option.some(Option.none()),
      ]),
    ).toEqual(
      Result.succeed([
        new ListedRef({
          ref: lineSeparator,
          object: commit,
          tree: Option.some(tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(tree),
        }),
        new ListedRef({
          ref: paragraphSeparator,
          object: commit,
          tree: Option.none(),
        }),
      ]),
    )
  })

  it("makes a ref whose object is missing unresolved with its listed id, beside a kept commit (dogfood-8a4 F1)", () => {
    const output = `refs/tarlatan/s-1/op-8/end\0${tree}\nrefs/tarlatan/s-1/open\0${commit}\n`
    expect(
      entriesOf(output, [Option.none(), Option.some(Option.some(tree))]),
    ).toEqual(
      Result.succeed([
        new UnresolvedRef({
          ref: "refs/tarlatan/s-1/op-8/end",
          object: Option.some(tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(tree),
        }),
      ]),
    )
  })

  it("leaves an unresolved ref git listed no id for, such as a dangling symbolic ref, with none (dogfood-8a4 F1)", () => {
    expect(
      new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }).object,
    ).toEqual(Option.none())
  })
})
