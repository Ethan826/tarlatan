// `checkAttributeSources` when a read failed beside another refusal: every
// diagnostic is kept, in source order.
import { describe, it, expect } from "@effect/vitest"
import {
  TreeListed,
  FileUnreadable,
  AttributeSources,
  AttributeRefusalReasons,
  FileFound,
  FileKinds,
} from "../../src/domain/attributes.ts"
import { TreeNotListed } from "../../src/domain/tree-reading.ts"
import { Option } from "effect"
import {
  blobFile,
  checkWithNoAllowance,
  exited,
  infoPath,
  reading,
  refusal,
  refused,
  treeContent,
} from "./attribute-sources-fixtures.ts"

describe("checkAttributeSources", () => {
  it(
    "refuses, keeping every read diagnostic, when a source that was read " +
      "is refused beside one that was not",
    () => {
      const tree = new TreeListed({
        files: [blobFile(".gitattributes", "* -text\n")],
      })
      const info = new FileUnreadable({ reason: "EACCES" })
      const failedSetting = exited(128, "", "fatal: bad config\n")
      expect(
        checkWithNoAllowance(
          reading({ tree, info, attributesFile: failedSetting }),
        ),
      ).toEqual(
        refused(
          treeContent(".gitattributes", 1, "* -text"),
          refusal(
            AttributeSources.InfoAttributes,
            AttributeRefusalReasons.ReadFailed,
            Option.some(infoPath),
            Option.none(),
            "EACCES",
          ),
          refusal(
            AttributeSources.AttributesFile,
            AttributeRefusalReasons.ReadFailed,
            Option.none(),
            Option.none(),
            "exit 128: fatal: bad config\n",
          ),
        ),
      )
    },
  )

  it("refuses a source of another kind beside a failed read", () => {
    const tree = new TreeNotListed({ exitCode: 128, stderr: "fatal: x\n" })
    const info = new FileFound({ kind: FileKinds.Directory, content: "" })
    expect(checkWithNoAllowance(reading({ tree, info }))).toEqual(
      refused(
        refusal(
          AttributeSources.Tree,
          AttributeRefusalReasons.ReadFailed,
          Option.none(),
          Option.none(),
          "exit 128: fatal: x\n",
        ),
        refusal(
          AttributeSources.InfoAttributes,
          AttributeRefusalReasons.NotRegular,
          Option.some(infoPath),
          Option.none(),
          FileKinds.Directory,
        ),
      ),
    )
  })
})
