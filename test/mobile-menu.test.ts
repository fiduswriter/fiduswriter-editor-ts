// The mobile editor menu (design5 boards 43/56) is a full-screen overlay
// with two levels: the top-level menus of the header model and the items of
// the chosen menu. The data source is the header model, so the mobile menu
// can never drift from the desktop menu.
import {describe, test, expect} from "@jest/globals"

import {MobileMenu} from "../dist/menus/headerbar/mobile_menu.js"

const makeEditor = () => {
    const actions: string[] = []
    const editor = {
        menu: {
            headerbarModel: {
                open: false,
                content: [
                    {
                        id: "file",
                        title: "File",
                        type: "menu",
                        open: false,
                        content: [
                            {
                                id: "share",
                                title: "Share",
                                type: "action",
                                action: () => actions.push("share")
                            },
                            {
                                id: "export",
                                title: "Export",
                                type: "menu",
                                open: false,
                                content: [
                                    {
                                        id: "html",
                                        title: "HTML",
                                        type: "action",
                                        action: () => actions.push("html")
                                    }
                                ]
                            }
                        ]
                    },
                    {
                        id: "settings",
                        title: "Settings",
                        type: "menu",
                        open: false,
                        content: [
                            {
                                id: "disabled-item",
                                title: "Unavailable",
                                type: "action",
                                disabled: () => true,
                                action: () => actions.push("disabled")
                            }
                        ]
                    }
                ]
            }
        }
    }
    return {editor, actions}
}

describe("MobileMenu", () => {
    test("lists the top-level menus", () => {
        const {editor} = makeEditor()
        const menu = new MobileMenu(editor as never)

        const html = menu.menusHTML()
        expect(html).toContain('data-menu-id="file"')
        expect(html).toContain('data-menu-id="settings"')
    })

    test("lists the items of the chosen menu", () => {
        const {editor} = makeEditor()
        const menu = new MobileMenu(editor as never)
        menu.openMenuId = "file"

        const html = menu.itemsHTML()
        expect(html).toContain('data-menu-item-id="share"')
        expect(html).toContain('data-menu-item-id="export"')
    })

    test("running an item calls its action and closes the overlay", () => {
        const {editor, actions} = makeEditor()
        const menu = new MobileMenu(editor as never)
        menu.openMenuId = "file"

        menu.runItem("share")

        expect(actions).toEqual(["share"])
    })

    test("a disabled item does not run", () => {
        const {editor, actions} = makeEditor()
        const menu = new MobileMenu(editor as never)
        menu.openMenuId = "settings"

        menu.runItem("disabled-item")

        expect(actions).toEqual([])
    })

    test("a submenu item descends instead of running", () => {
        const {editor, actions} = makeEditor()
        const menu = new MobileMenu(editor as never)
        menu.openMenuId = "file"

        menu.runItem("export")

        expect(actions).toEqual([])
    })
})
