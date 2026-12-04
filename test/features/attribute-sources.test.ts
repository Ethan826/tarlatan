import { describe, it, expect } from "@effect/vitest"
import {
  isAttributesEntry,
  isRegularBlob,
} from "../../src/features/attribute-sources.ts"
import {
  TreeEntryTypes,
  TreeListed,
  FileFound,
  FileKinds,
  AttributeSources,
  AttributeRefusalReasons,
} from "../../src/domain/attributes.ts"
import {
  TreeNotListed,
  TreeUndecodable,
} from "../../src/domain/tree-reading.ts"
import { Result, Option } from "effect"
import {
  blobFile,
  checkWithNoAllowance,
  entry,
  exited,
  reading,
  refusal,
  refused,
  revision,
  treeContent,
  unread,
} from "./attribute-sources-fixtures.ts"

describe("isAttributesEntry", () => {
  it(
    "selects entries whose last path component is .gitattributes, at any " +
      "depth",
    () => {
      expect(isAttributesEntry(entry(".gitattributes"))).toBe(true)
      expect(isAttributesEntry(entry("a/b/.gitattributes"))).toBe(true)
      expect(isAttributesEntry(entry("a/.gitattributes/b"))).toBe(false)
      expect(isAttributesEntry(entry("x.gitattributes"))).toBe(false)
      expect(isAttributesEntry(entry(".gitattributes.bak"))).toBe(false)
    },
  )
})

describe("isRegularBlob", () => {
  it("holds for blobs of mode 100644 and 100755 only", () => {
    expect(isRegularBlob(entry("a"))).toBe(true)
    expect(isRegularBlob(entry("a", "100755"))).toBe(true)
    expect(isRegularBlob(entry("a", "120000"))).toBe(false)
    expect(isRegularBlob(entry("a", "040000", TreeEntryTypes.Tree))).toBe(false)
    expect(isRegularBlob(entry("a", "160000", TreeEntryTypes.Commit))).toBe(
      false,
    )
  })
})

describe("checkAttributeSources", () => {
  it("passes with no attribute source", () => {
    expect(checkWithNoAllowance(reading({}))).toEqual(Result.succeed(revision))
  })

  it(
    "passes .gitattributes holding only comments and blank lines, with " +
      "LF or CRLF endings",
    () => {
      const files = [
        blobFile(".gitattributes", "# a comment\n\n   \n\t\n#* filter=x\n"),
        blobFile("sub/.gitattributes", "# a comment\r\n\r\n \t\r\n"),
        blobFile("empty/.gitattributes", ""),
      ]
      expect(
        checkWithNoAllowance(reading({ tree: new TreeListed({ files }) })),
      ).toEqual(Result.succeed(revision))
    },
  )

  it("passes an empty info/attributes", () => {
    const info = new FileFound({ kind: FileKinds.File, content: "" })
    expect(checkWithNoAllowance(reading({ info }))).toEqual(
      Result.succeed(revision),
    )
  })

  it(
    "refuses every line that is not blank or a comment, with its path " +
      "and line number",
    () => {
      const files = [
        blobFile(".gitattributes", "# ok\nfuture/*.bin filter=mark\n"),
        blobFile("a/.gitattributes", "a.txt text\na.txt !text\n"),
      ]
      expect(
        checkWithNoAllowance(reading({ tree: new TreeListed({ files }) })),
      ).toEqual(
        refused(
          treeContent(".gitattributes", 2, "future/*.bin filter=mark"),
          treeContent("a/.gitattributes", 1, "a.txt text"),
          treeContent("a/.gitattributes", 2, "a.txt !text"),
        ),
      )
    },
  )

  it(
    "refuses a comment marker after leading whitespace, a CR before the " +
      "end and a BOM",
    () => {
      const files = [
        blobFile(".gitattributes", " # indented\n\r* -text\n﻿# bom\n"),
      ]
      expect(
        checkWithNoAllowance(reading({ tree: new TreeListed({ files }) })),
      ).toEqual(
        refused(
          treeContent(".gitattributes", 1, " # indented"),
          treeContent(".gitattributes", 2, "\r* -text"),
          treeContent(".gitattributes", 3, "﻿# bom"),
        ),
      )
    },
  )

  it(
    "refuses a .gitattributes entry " + "that is not a regular blob, unread",
    () => {
      const files = [
        { entry: entry(".gitattributes", "120000"), blob: Option.none() },
        {
          entry: entry("a/.gitattributes", "040000", TreeEntryTypes.Tree),
          blob: Option.none(),
        },
        {
          entry: entry("b/.gitattributes", "160000", TreeEntryTypes.Commit),
          blob: Option.none(),
        },
      ]
      const notRegular = (path: string, detail: string) =>
        refusal(
          AttributeSources.Tree,
          AttributeRefusalReasons.NotRegular,
          Option.some(path),
          Option.none(),
          detail,
        )
      expect(
        checkWithNoAllowance(reading({ tree: new TreeListed({ files }) })),
      ).toEqual(
        refused(
          notRegular(".gitattributes", `120000 ${TreeEntryTypes.Blob}`),
          notRegular("a/.gitattributes", `040000 ${TreeEntryTypes.Tree}`),
          notRegular("b/.gitattributes", `160000 ${TreeEntryTypes.Commit}`),
        ),
      )
    },
  )

  it(
    "stops on a regular blob whose cat-file exited non-zero, or that was " +
      "not read, as unread",
    () => {
      const files = [
        {
          entry: entry(".gitattributes"),
          blob: Option.some(exited(128, "", "fatal: bad object\n")),
        },
        { entry: entry("a/.gitattributes"), blob: Option.none() },
      ]
      const failed = (path: string, detail: string) =>
        refusal(
          AttributeSources.Tree,
          AttributeRefusalReasons.ReadFailed,
          Option.some(path),
          Option.none(),
          detail,
        )
      expect(
        checkWithNoAllowance(reading({ tree: new TreeListed({ files }) })),
      ).toEqual(
        unread(
          failed(".gitattributes", "exit 128: fatal: bad object\n"),
          failed("a/.gitattributes", "not read"),
        ),
      )
    },
  )

  it("stops on a tree that was not listed or did not decode, as unread", () => {
    const failed = (detail: string) =>
      refusal(
        AttributeSources.Tree,
        AttributeRefusalReasons.ReadFailed,
        Option.none(),
        Option.none(),
        detail,
      )
    expect(
      checkWithNoAllowance(
        reading({
          tree: new TreeNotListed({ exitCode: 128, stderr: "fatal: x\n" }),
        }),
      ),
    ).toEqual(unread(failed("exit 128: fatal: x\n")))
    expect(
      checkWithNoAllowance(
        reading({ tree: new TreeUndecodable({ reason: "bad record" }) }),
      ),
    ).toEqual(unread(failed("bad record")))
  })
})
