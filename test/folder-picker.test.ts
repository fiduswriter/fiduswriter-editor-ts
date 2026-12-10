// The "Select folder" dialog lets the user pick the folder a document
// lives in. Folders are virtual: they are derived from the paths of the
// documents the user can see, and a folder without documents does not
// exist. The dialog therefore derives the child folders of the current path
// from the folder list and confirms a path with the same `path_change`
// message the inline-editable path field sends.
import {describe, test, expect} from "@jest/globals"

import {FolderPickerDialog} from "../dist/dialogs/folder_picker.js"

// The template string the picker passes through the host gettext helper;
// the test settings return msgids unchanged.
const gettextKey = (msgid: string) => msgid

/** Mount the rendered columns of the picker in the document and bind them. */
const mountContent = (dialog: FolderPickerDialog) => {
    const contentEl = document.createElement("div")
    contentEl.innerHTML = `<div class="folder-picker-columns">
        ${dialog
            .pathChain(dialog.currentPath)
            .map((path, index, chain) =>
                dialog.columnTemplate(
                    path,
                    index < chain.length - 1 ? chain[index + 1] : null,
                    index === 0
                )
            )
            .join("")}
    </div>`
    document.body.replaceChildren(contentEl)
    dialog.bind(contentEl)
    return contentEl
}

const rowsOf = (contentEl: HTMLElement) =>
    Array.from(contentEl.querySelectorAll<HTMLElement>(".folder-picker-row"))

const press = (row: HTMLElement, key: string) => {
    row.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true})
    )
}

const makeEditor = () => {
    const sent: {type: string; path: string}[] = []
    const editor = {
        app: {
            apiConnectors: {
                document: {
                    getFolderList: async () => ({
                        json: {
                            folders: ["/a/", "/a/b/"],
                            documents: [
                                {id: 1, title: "First", path: "/a/"},
                                {id: 2, title: "Second", path: "/a/b/"}
                            ]
                        },
                        status: 200
                    })
                }
            }
        },
        docInfo: {path: "/"},
        onPathChange: (path: string) => {
            editor.docInfo.path = path
        },
        ws: {
            send: (callback: () => unknown) => {
                sent.push(callback() as {type: string; path: string})
            }
        },
        currentView: {focus: () => {}}
    }
    return {editor, sent}
}

describe("FolderPickerDialog", () => {
    test("derives the child folders of the current path", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/", "/a/b/", "/c/"]

        expect(dialog.childFolders("/")).toEqual(["/a/", "/c/"])
        expect(dialog.childFolders("/a/")).toEqual(["/a/b/"])
        expect(dialog.childFolders("/a/b/")).toEqual([])
    })

    test("lists the documents of the current path", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.documents = [
            {id: 1, title: "First", path: "/a/"},
            {id: 2, title: "Second", path: "/a/b/"}
        ]

        expect(dialog.childDocuments("/a/").map(doc => doc.title)).toEqual([
            "First"
        ])
        expect(dialog.childDocuments("/")).toEqual([])
    })

    test("builds the column chain of the current path", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)

        dialog.currentPath = "/"
        expect(dialog.pathChain(dialog.currentPath)).toEqual(["/"])

        dialog.currentPath = "/a/b/"
        expect(dialog.pathChain(dialog.currentPath)).toEqual([
            "/",
            "/a/",
            "/a/b/"
        ])
    })

    test("the first column offers the root folder and marks it when selected", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/"]
        dialog.currentPath = "/"

        const firstColumn = dialog.columnTemplate("/", null, true)
        expect(firstColumn).toContain("folder-picker-row--root")
        expect(firstColumn).toContain(gettextKey("Root"))
        expect(firstColumn).toContain("folder-picker-row--active")

        dialog.currentPath = "/a/"
        const deeperFirstColumn = dialog.columnTemplate("/", "/a/", true)
        expect(deeperFirstColumn).toContain("folder-picker-row--root")
        expect(deeperFirstColumn).not.toContain(
            "folder-picker-row--root folder-picker-row--active"
        )
    })

    test("unselecting a folder falls back to its parent", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)

        expect(dialog.parentPath("/")).toBe("/")
        expect(dialog.parentPath("/a/")).toBe("/")
        expect(dialog.parentPath("/a/b/")).toBe("/a/")
    })

    test("columns mark the folder leading to the next column as active", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/", "/a/b/", "/c/"]
        dialog.documents = [
            {id: 1, title: "First", path: "/a/"},
            {id: 2, title: "Second", path: "/a/b/"}
        ]
        dialog.currentPath = "/a/b/"

        const rootColumn = dialog.columnTemplate("/", "/a/")
        expect(rootColumn).toContain('data-folder="/a/"')
        expect(rootColumn).toContain("folder-picker-row--active")

        const childColumn = dialog.columnTemplate("/a/", null)
        expect(childColumn).toContain("First")
        expect(childColumn).not.toContain("folder-picker-row--active")
        expect(childColumn).toContain("folder-picker-row--document")
    })

    test("confirming a path sends the same path change as inline editing", () => {
        const {editor, sent} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.path = "/a/b/"

        dialog.applyPath(dialog.path)

        expect(editor.docInfo.path).toBe("/a/b/")
        expect(sent).toEqual([{type: "path_change", path: "/a/b/"}])
    })

    test("only the active row sits in the tab order", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/", "/b/"]
        dialog.documents = [{id: 1, title: "Doc", path: "/a/"}]
        dialog.currentPath = "/a/"
        const contentEl = mountContent(dialog)

        const rows = rowsOf(contentEl)
        const active = rows.find(row =>
            row.classList.contains("folder-picker-row--active")
        )
        expect(active?.tabIndex).toBe(0)
        expect(rows.filter(row => row.tabIndex === -1).length).toBe(
            rows.length - 1
        )
    })

    test("the arrow keys move between rows and across columns", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/", "/a/b/", "/c/"]
        dialog.currentPath = "/a/"
        const contentEl = mountContent(dialog)
        const rows = rowsOf(contentEl)
        const rootRow = rows.find(row =>
            row.classList.contains("folder-picker-row--root")
        )!

        rootRow.focus()
        press(rootRow, "ArrowDown")
        expect(document.activeElement).toBe(rows[1])

        press(rows[1], "ArrowRight")
        expect(dialog.currentPath).toBe("/a/")
        press(rows[1], "ArrowRight")
        expect(document.activeElement).toBe(
            contentEl
                .querySelectorAll(".folder-picker-column")[1]
                .querySelector(".folder-picker-row")
        )

        press(document.activeElement as HTMLElement, "ArrowLeft")
        expect(document.activeElement).toBe(
            contentEl.querySelector(".folder-picker-row--active")
        )
    })

    test("a new folder is created under the current path", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.folders = ["/a/"]
        dialog.currentPath = "/a/"

        const path = dialog.addFolder("new folder")

        expect(path).toBe("/a/new folder/")
        expect(dialog.folders).toContain("/a/new folder/")
        expect(dialog.currentPath).toBe("/a/new folder/")
    })
})
