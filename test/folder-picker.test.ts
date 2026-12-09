// The "Select folder" dialog lets the user pick the folder a document
// lives in. Folders are virtual: they are derived from the paths of the
// documents the user can see, and a folder without documents does not
// exist. The dialog therefore derives the child folders of the current path
// from the folder list and confirms a path with the same `path_change`
// message the inline-editable path field sends.
import {describe, test, expect} from "@jest/globals"

import {FolderPickerDialog} from "../dist/dialogs/folder_picker.js"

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

    test("builds the breadcrumb of the current path", () => {
        const {editor} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)

        dialog.currentPath = "/"
        expect(dialog.breadcrumb()).toEqual(["/"])

        dialog.currentPath = "/a/b/"
        expect(dialog.breadcrumb()).toEqual(["/", "/a/", "/a/b/"])
    })

    test("confirming a path sends the same path change as inline editing", () => {
        const {editor, sent} = makeEditor()
        const dialog = new FolderPickerDialog(editor as never)
        dialog.path = "/a/b/"

        dialog.applyPath(dialog.path)

        expect(editor.docInfo.path).toBe("/a/b/")
        expect(sent).toEqual([{type: "path_change", path: "/a/b/"}])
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
