// The design-5 header shows a single, centred host logo (or none), the green
// editable path/name line and a separate read-only document heading. Earlier
// the header carried branding twice -- a fox-face CSS background on the title
// and a host <img> -- which drew two foxes in the corner. The fox-face
// background is gone, so this test now pins the current structure: one logo
// element when a host supplies one, the path line and heading as distinct
// elements, and the title span carrying `.host-logo` exactly when the logo is
// emitted.
import {describe, test, expect} from "@jest/globals"
import {readFileSync} from "fs"
import {fileURLToPath} from "url"
import {dirname, join} from "path"

import {HeaderbarView} from "../dist/menus/headerbar/view.js"

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..")

/** The context pieces `getHeaderHTML` reads; nothing else is touched. */
function contextWithLogo(logoUrl: string | undefined) {
    return {
        editor: {
            menu: {
                headerbarModel: {
                    open: true,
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
                    EDITOR_ONLY_MODE: true
                },
                isOffline: () => true
            },
            docInfo: {path: "/", token: undefined},
            pathEditable: false,
            mod: {collab: {participants: [{id: 1}]}}
        },
        getPathText: () => "My Document",
        getFolderPath: () => "folder 1/folder 2",
        getFileName: () => "My Document",
        getTitle: () => "My Document",
        getHeaderNavHTML: HeaderbarView.prototype.getHeaderNavHTML,
        getParticipantListHTML: HeaderbarView.prototype.getParticipantListHTML,
        getAccessKeyHTML: HeaderbarView.prototype.getAccessKeyHTML,
        getFolderPickerButton: HeaderbarView.prototype.getFolderPickerButton
    }
}

function headerHTML(logoUrl: string | undefined): string {
    return HeaderbarView.prototype.getHeaderHTML.call(contextWithLogo(logoUrl))
}

describe("header branding", () => {
    test("a host logo is used and marks the title", () => {
        const html = headerHTML("/fiduswriter-logo.png")
        expect(html).toContain('src="/fiduswriter-logo.png"')
        expect(html).toContain('id="document-path" class="host-logo"')
    })

    test("without a host logo the editor fox is shown and no mark", () => {
        const html = headerHTML("")
        expect(html).toContain('<img id="document-logo"')
        expect(html).toContain("fidus_face.avif")
        expect(html).not.toContain("host-logo")
    })

    test("the path line and document heading are separate elements", () => {
        const html = headerHTML("")
        expect(html).toContain('id="document-path-row"')
        expect(html).toContain('id="document-heading"')
        expect(html).toContain("fa-folder")
    })

    test("the header no longer paints a fox-face title background", () => {
        const css = readFileSync(join(pkgDir, "css", "editor.css"), "utf-8")
        expect(css).not.toMatch(/fidus_face\.avif/)
    })
})
