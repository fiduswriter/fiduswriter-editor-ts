// Collapsed header ("header klein", design 5 board 48):
// Clicking #toggle-header-menu must hide the logo, path row and document
// heading (via .fw-hide) and keep only the slim menu-pill bar, the collapse
// toggle, close button and collaborator avatars visible. Board 46 shows the
// expanded header with all of those visible.
import {describe, test, expect} from "@jest/globals"
import {readFileSync} from "fs"
import {fileURLToPath} from "url"
import {dirname, join} from "path"

import {HeaderbarView} from "../dist/menus/headerbar/view.js"

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..")

function contextWith(open: boolean, logoUrl = "") {
    return {
        editor: {
            menu: {
                headerbarModel: {
                    open,
                    content: [
                        {
                            id: "file",
                            title: "File",
                            type: "menu",
                            open: false,
                            content: []
                        }
                    ]
                }
            },
            app: {
                settings: {
                    LOGO_URL: logoUrl,
                    EDITOR_ONLY_MODE: false
                },
                isOffline: () => true,
                routes: {"": {app: "document"}}
            },
            docInfo: {path: "/", token: undefined},
            pathEditable: false,
            mod: {collab: {participants: []}}
        },
        getPathText: () => "My Document",
        getFolderPath: () => "/",
        getFileName: () => "My Document",
        getTitle: () => "My Document",
        getHeaderNavHTML: HeaderbarView.prototype.getHeaderNavHTML,
        getParticipantListHTML: HeaderbarView.prototype.getParticipantListHTML,
        getAccessKeyHTML: HeaderbarView.prototype.getAccessKeyHTML,
        getFolderPickerButton: HeaderbarView.prototype.getFolderPickerButton
    }
}

function headerDom(open: boolean, logoUrl = ""): HTMLElement {
    const html = HeaderbarView.prototype.getHeaderHTML.call(
        contextWith(open, logoUrl)
    )
    const div = document.createElement("div")
    div.innerHTML = html
    return div
}

describe("header collapse (board 48 header klein)", () => {
    test("collapsed hides logo, path row and heading, but keeps menu pills", () => {
        const dom = headerDom(false)
        for (const id of [
            "#document-logo",
            "#document-path-row",
            "#document-heading"
        ]) {
            const el = dom.querySelector(id) as HTMLElement
            expect(el).not.toBeNull()
            expect(el.classList.contains("fw-hide")).toBe(true)
        }
        expect(dom.querySelector("#header-navigation")).not.toBeNull()
        expect(
            dom
                .querySelector("#header-navigation")
                ?.classList.contains("fw-hide")
        ).toBe(false)
        expect(dom.querySelector("#close-document-top")).not.toBeNull()

        const toggle = dom.querySelector("#toggle-header-menu") as HTMLElement
        expect(toggle.getAttribute("aria-expanded")).toBe("false")
        expect(toggle.innerHTML).toContain("fa-angle-double-down")
    })

    test("collapsed hides host-supplied logo too", () => {
        const dom = headerDom(false, "/host-logo.png")
        const logo = dom.querySelector("#document-logo") as HTMLElement
        expect(logo.getAttribute("src")).toBe("/host-logo.png")
        expect(logo.classList.contains("fw-hide")).toBe(true)
    })

    test("expanded shows logo, path row and heading", () => {
        const dom = headerDom(true)
        for (const id of [
            "#document-logo",
            "#document-path-row",
            "#document-heading"
        ]) {
            const el = dom.querySelector(id) as HTMLElement
            expect(el).not.toBeNull()
            expect(el.classList.contains("fw-hide")).toBe(false)
        }
        const toggle = dom.querySelector("#toggle-header-menu") as HTMLElement
        expect(toggle.getAttribute("aria-expanded")).toBe("true")
        expect(toggle.innerHTML).toContain("fa-angle-double-up")
    })

    test("CSS hides .fw-hide on id elements and anchors chrome to #headerbar", () => {
        const css = readFileSync(join(pkgDir, "css", "editor.css"), "utf-8")
        expect(css).toMatch(
            /#document-logo\.fw-hide,\s*#document-path-row\.fw-hide,\s*#document-heading\.fw-hide\s*\{\s*display:\s*none/
        )
        expect(css).toMatch(/#headerbar\s*\{\s*position:\s*relative/)
        expect(css).toMatch(/#document-top\s*\{[^}]*box-sizing:\s*border-box/)
        expect(css).toMatch(/\.fw-editor\.header-closed #document-top\s*\{/)
        expect(css).toMatch(
            /\.fw-editor\.header-closed #toggle-header-menu\s*\{/
        )
    })
})
