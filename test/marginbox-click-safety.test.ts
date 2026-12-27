// Template + handler safety: clicking an inactive track margin box when
// this.marginBoxes is empty or shorter than DOM indices must never throw
// (previously threw TypeError reading 'type' inside an async click listener ->
// unhandledrejection -> JS error hook -> mail_admins emails).
import {beforeAll, describe, expect, jest, test} from "@jest/globals"
import {resolve} from "path"
import {dirname} from "path"
import {fileURLToPath} from "url"

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..")

let ModMarginboxes: any
let marginBoxesTemplate: any

beforeAll(async () => {
    // Real findTarget implementation (the shared fwtoolkit mock stubs it out).
    const mockPath = resolve(pkgDir, "test/mocks/fwtoolkit.js")
    const ddMockPath = resolve(pkgDir, "test/mocks/diff-dom.js")
    await jest.unstable_mockModule(ddMockPath, () => ({
        DiffDOM: class {},
        stringToObj: (html: string) => ({html})
    }))
    const mockMod = await import(mockPath)
    await jest.unstable_mockModule(mockPath, () => ({
        ...mockMod,
        findTarget: (
            event: Event,
            selector: string,
            el?: {target?: Element | null}
        ) => {
            if (!el) el = {}
            const t = event.target as Element | null
            el.target =
                t && typeof t.closest === "function"
                    ? t.closest(selector)
                    : null
            if (el.target) {
                event.stopPropagation()
                return true
            }
            return false
        },
        cancelPromise: () => Promise.resolve()
    }))
    await jest.unstable_mockModule("../dist/index.js", () => ({
        READ_ONLY_ROLES: ["read"]
    }))
    await jest.unstable_mockModule(
        "../dist/document_template/index.js",
        () => ({serializeHelp: () => ""})
    )
    await jest.unstable_mockModule("../dist/comments/editors/index.js", () => ({
        serializeComment: () => ""
    }))

    await jest.unstable_mockModule("../dist/state_plugins/index.js", () => ({
        getCommentDuringCreationDecoration: () => [],
        getFootnoteMarkers: () => []
    }))
    await jest.unstable_mockModule(
        "../dist/state_plugins/track/index.js",
        () => ({
            getSelectedChanges: () => ({}),
            deactivateAllSelectedChanges: (tr: any) => tr,
            setSelectedChanges: () => null
        })
    )
    ;({ModMarginboxes} = await import("../dist/marginboxes/index.js"))
    ;({marginBoxesTemplate} = await import("../dist/marginboxes/templates.js"))
})

describe("margin box click lookup safety", () => {
    test("marginBoxesTemplate stamps matching data-mbox-index on each box", () => {
        const mBoxes = [
            {
                type: "insertion",
                node: {type: {name: "tag"}, attrs: {tag: "a"}},
                data: {user: 1, username: "U", date: 0},
                pos: 10,
                view: "main",
                active: false
            },
            {
                type: "deletion",
                node: {type: {name: "tag"}, attrs: {tag: "b"}},
                data: {user: 1, username: "U", date: 0},
                pos: 20,
                view: "main",
                active: false
            }
        ]
        const html = marginBoxesTemplate({
            marginBoxes: mBoxes,
            editComment: false,
            activeCommentAnswerId: undefined,
            user: {id: 1, name: "U", contacts: []},
            docInfo: {access_rights: "write", owner: null},
            filterOptions: {track: true}
        })
        const div = document.createElement("div")
        div.innerHTML = html
        const roots = div.querySelectorAll(".margin-box")
        expect(roots.length).toBe(2)
        expect(roots[0].getAttribute("data-mbox-index")).toBe("0")
        expect(roots[1].getAttribute("data-mbox-index")).toBe("1")
    })

    test("click on inactive track box with empty marginBoxes causes no error or unhandled rejection", async () => {
        const unhandled: any[] = []
        const onUnhandled = (ev: any) => {
            unhandled.push(ev.reason)
            ev.preventDefault()
        }
        process.on("unhandledRejection", onUnhandled)

        try {
            const dom = document.createElement("div")
            document.body.appendChild(dom)
            const editorDom = document.createElement("div")
            document.body.appendChild(editorDom)

            const fake: any = Object.create(ModMarginboxes.prototype)
            fake.marginBoxes = [] // empty -> box undefined in old code
            fake.editor = {
                dom: editorDom,
                currentView: null,
                mod: {
                    track: {activateTrack: jest.fn()},
                    comments: {
                        interactions: {
                            createNewGlobalComment: jest.fn(),
                            activateComment: jest.fn(),
                            deactivateSelectedChanges: jest.fn()
                        }
                    }
                }
            }
            fake.findShowMoreButton =
                ModMarginboxes.prototype.findShowMoreButton
            fake.commentOptionsOnScroll = () => {}
            fake.closeAllMenus = () => {}
            fake.closeAllLongComments = () => {}
            fake.bindEvents()

            const box = document.createElement("div")
            box.className = "margin-box track inactive"
            box.setAttribute("data-mbox-index", "0")
            const inner = document.createElement("span")
            box.appendChild(inner)
            dom.appendChild(box)

            // Click inner span inside the inactive track box
            inner.dispatchEvent(new window.MouseEvent("click", {bubbles: true}))
            await new Promise(r => setTimeout(r, 50))
            expect(unhandled.length).toBe(0)

            // Also a click with out-of-range data-mbox-index
            box.setAttribute("data-mbox-index", "42")
            inner.dispatchEvent(new window.MouseEvent("click", {bubbles: true}))
            await new Promise(r => setTimeout(r, 50))
            expect(unhandled.length).toBe(0)
        } finally {
            process.off("unhandledRejection", onUnhandled)
        }
    })
})
