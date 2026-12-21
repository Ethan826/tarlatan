// `checkAttributeSources` on `info/attributes` and the configuration: content,
// another kind, `core.attributesFile` or a conditional include refuses, an
// unreadable source is unread, and every refusal is listed in source order.
import { describe, it, expect } from "@effect/vitest"
import type {
  AttributeRefusal,
  FileReading,
} from "../../src/domain/attributes.ts"
import {
  AttributeSources,
  FileFound,
  FileKinds,
  AttributeRefusalReasons,
  FileUnreadable,
  TreeListed,
  AttributeSourcesRefused,
  AttributeSourcesUnread,
} from "../../src/domain/attributes.ts"
import { Option, Result, Match } from "effect"
import {
  blobFile,
  checkWithNoAllowance,
  exited,
  infoPath,
  reading,
  refusal,
  refused,
  unread,
} from "./attribute-sources-fixtures.ts"

/**
 * What a stop lists: a refusal's refusals, or an unread check's failed reads.
 */
const listedOf = (stop: AttributeSourcesRefused | AttributeSourcesUnread) =>
  Match.valueTags(stop, {
    AttributeSourcesRefused: (refused) => refused.refusals,
    AttributeSourcesUnread: (unread) => unread.failures,
  })

const sourceOf = (each: AttributeRefusal) => each.source

describe("checkAttributeSources", () => {
  it(
    "refuses info/attributes with any content or of another kind, and " +
      "stops on an unreadable one as unread",
    () => {
      const info = (detail: string, reason: AttributeRefusal["reason"]) =>
        refusal(
          AttributeSources.InfoAttributes,
          reason,
          Option.some(infoPath),
          Option.none(),
          detail,
        )
      const cases: ReadonlyArray<readonly [FileReading, AttributeRefusal]> = [
        [
          new FileFound({
            kind: FileKinds.File,
            content: "# only a comment\n",
          }),
          info("# only a comment\n", AttributeRefusalReasons.Content),
        ],
        [
          new FileFound({ kind: FileKinds.File, content: "\n" }),
          info("\n", AttributeRefusalReasons.Content),
        ],
        [
          new FileFound({ kind: FileKinds.Directory, content: "" }),
          info(FileKinds.Directory, AttributeRefusalReasons.NotRegular),
        ],
        [
          new FileFound({ kind: FileKinds.SymbolicLink, content: "" }),
          info(FileKinds.SymbolicLink, AttributeRefusalReasons.NotRegular),
        ],
      ]
      cases.forEach(([found, expected]) => {
        expect(checkWithNoAllowance(reading({ info: found }))).toEqual(
          refused(expected),
        )
      })
      expect(
        checkWithNoAllowance(
          reading({ info: new FileUnreadable({ reason: "EACCES" }) }),
        ),
      ).toEqual(unread(info("EACCES", AttributeRefusalReasons.ReadFailed)))
    },
  )

  it(
    "refuses a configured core.attributesFile, and stops on any config " +
      "exit other than 0 or 1 as unread",
    () => {
      const setting = (reason: AttributeRefusal["reason"], detail: string) =>
        refusal(
          AttributeSources.AttributesFile,
          reason,
          Option.none(),
          Option.none(),
          detail,
        )
      expect(
        checkWithNoAllowance(
          reading({ attributesFile: exited(0, "/x/attributes\n") }),
        ),
      ).toEqual(
        refused(setting(AttributeRefusalReasons.Configured, "/x/attributes\n")),
      )
      expect(
        checkWithNoAllowance(
          reading({ attributesFile: exited(128, "", "fatal: bad config\n") }),
        ),
      ).toEqual(
        unread(
          setting(
            AttributeRefusalReasons.ReadFailed,
            "exit 128: fatal: bad config\n",
          ),
        ),
      )
      expect(
        checkWithNoAllowance(reading({ attributesFile: exited(2) })),
      ).toEqual(unread(setting(AttributeRefusalReasons.ReadFailed, "exit 2: ")))
    },
  )

  it(
    "refuses any conditional include listed (exit 0), and stops on any " +
      "listing exit other than 0 or 1 as unread",
    () => {
      const listing = (reason: AttributeRefusal["reason"], detail: string) =>
        refusal(
          AttributeSources.ConditionalInclude,
          reason,
          Option.none(),
          Option.none(),
          detail,
        )
      const listed = "includeif.onbranch:tarlatan/**.path /x/selected\n"
      expect(
        checkWithNoAllowance(
          reading({ conditionalIncludes: exited(0, listed) }),
        ),
      ).toEqual(refused(listing(AttributeRefusalReasons.Configured, listed)))
      expect(
        checkWithNoAllowance(
          reading({
            conditionalIncludes: exited(128, "", "fatal: bad config\n"),
          }),
        ),
      ).toEqual(
        unread(
          listing(
            AttributeRefusalReasons.ReadFailed,
            "exit 128: fatal: bad config\n",
          ),
        ),
      )
      expect(
        checkWithNoAllowance(reading({ conditionalIncludes: exited(2) })),
      ).toEqual(unread(listing(AttributeRefusalReasons.ReadFailed, "exit 2: ")))
    },
  )

  it(
    "lists every refusal in source order: tree, info/attributes, the " +
      "setting, then conditional includes",
    () => {
      const tree = new TreeListed({
        files: [blobFile(".gitattributes", "* -text\n")],
      })
      const info = new FileFound({ kind: FileKinds.File, content: "x" })
      const conditionalIncludes = exited(0, "includeif.gitdir:/z.path /w\n")
      const result = checkWithNoAllowance(
        reading({
          tree,
          info,
          attributesFile: exited(0, "/y\n"),
          conditionalIncludes,
        }),
      )
      expect(
        Result.map(Result.flip(result), (failure) =>
          listedOf(failure).map(sourceOf),
        ),
      ).toEqual(
        Result.succeed([
          AttributeSources.Tree,
          AttributeSources.InfoAttributes,
          AttributeSources.AttributesFile,
          AttributeSources.ConditionalInclude,
        ]),
      )
    },
  )
})
