// Keyword (tag) track-change margin boxes must read "New keyword: %(tag)s"
// via the ACTIONS lookup mapped from the `tag` node type to "keyword".
import {beforeAll, describe, expect, jest, test} from "@jest/globals"

let trackTemplate: any

beforeAll(async () => {
    await jest.unstable_mockModule("../dist/index.js", async () => ({
        READ_ONLY_ROLES: [],
        COMMENT_ONLY_ROLES: []
    }))
    await jest.unstable_mockModule(
        "../dist/document_template/index.js",
        async () => ({serializeHelp: () => ""})
    )
    await jest.unstable_mockModule(
        "../dist/comments/editors/index.js",
        async () => ({serializeComment: () => ""})
    )
    ;({trackTemplate} = await import("../dist/marginboxes/templates.js"))
})

const baseArgs = {
    type: "insertion" as const,
    data: {user: 1, username: "Tester", date: 0},
    node: {type: {name: "tag"}, attrs: {tag: "fish"}},
    active: false,
    docInfo: {access_rights: "write", owner: null},
    filterOptions: {track: true}
}

describe("keyword track margin box", () => {
    test("insertion box reads 'New keyword: fish'", () => {
        const html = trackTemplate({...baseArgs})
        expect(html).toContain("New keyword: fish")
    })

    test("deletion box reads 'Deleted keyword: fish'", () => {
        const html = trackTemplate({...baseArgs, type: "deletion" as const})
        expect(html).toContain("Deleted keyword: fish")
    })

    test("box includes accept/reject buttons for write access", () => {
        const html = trackTemplate({...baseArgs})
        expect(html).toContain("track-accept")
        expect(html).toContain("track-reject")
    })
})
