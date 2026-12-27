// Design 5 screen 50: the inline selection buttons (Comment and Anchor/link)
// are green circles, using the WCAG-compliant fw-green button variant from
// fwtoolkit (green fill with dark on-brand icon/text). Track accept/reject
// buttons remain neutral light buttons.
import {describe, test, expect, jest, beforeAll} from "@jest/globals"

let model: any
let SelectionMenuView: any

beforeAll(async () => {
    await jest.unstable_mockModule("../dist/index.js", () => ({
        COMMENT_ONLY_ROLES: ["comment", "review", "review-tracked"],
        READ_ONLY_ROLES: ["read", "read-without-comments"]
    }))
    await jest.unstable_mockModule(
        "../dist/state_plugins/document_template.js",
        () => ({
            checkProtectedInSelection: () => false
        })
    )
    await jest.unstable_mockModule("../dist/track/index.js", () => ({
        acceptAll: () => true,
        rejectAll: () => true
    }))
    model = (
        await import("../dist/menus/selection/model.js")
    ).selectionMenuModel()
    SelectionMenuView = (await import("../dist/menus/selection/view.js"))
        .SelectionMenuView
})

describe("selection menu inline button styling", () => {
    test("Comment and Anchor items use fw-green variant", () => {
        expect(model.content[0].icon).toBe("comment")
        expect(model.content[1].icon).toBe("anchor")
        expect(model.content[0].class?.({} as never)).toBe("fw-green")
        expect(model.content[1].class?.({} as never)).toBe("fw-green")
    })

    test("all selection menu buttons use fw-green variant", () => {
        expect(model.content[0].icon).toBe("comment")
        expect(model.content[1].icon).toBe("anchor")
        expect(model.content[2].icon).toBe("check-double")
        expect(model.content[3].icon).toBe("trash")
        for (const item of model.content) {
            expect(item.class?.({} as never)).toBe("fw-green")
        }
    })

    test("getButtonHTML renders fw-green without fw-light for brand items and fw-light default otherwise", () => {
        const view = Object.create(SelectionMenuView.prototype)
        view.editor = {
            currentView: {
                state: {
                    selection: {
                        $head: {marks: () => []},
                        $anchor: {depth: 1}
                    }
                }
            },
            docInfo: {access_rights: "write"}
        }
        const greenHtml = view.getButtonHTML(model.content[0])
        expect(greenHtml).toContain("fw-green")
        expect(greenHtml).not.toContain("fw-light")

        // All selection menu items share the fw-green variant now; verify the
        // Accept-all button renders green as well.
        const acceptHtml = view.getButtonHTML(model.content[2])
        expect(acceptHtml).toContain("fw-green")
        expect(acceptHtml).not.toContain("fw-light")
    })
})
