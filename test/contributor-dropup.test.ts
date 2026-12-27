// Regression tests for contributor drop-up "Edit" and Space-key dialog opening.
// Production 5.0.6 logged:
//   TypeError: Cannot read properties of undefined (reading 'mod')
//     at openContributorDialog (dropup.ts)
// because code read view.editor.mod.documentTemplate.currentTemplate.id_types,
// whereas EditorView has no `.editor` and id_types live in doc.attrs.id_types.
import {beforeAll, describe, expect, jest, test} from "@jest/globals"

let createDropUp: any
let getContributorIdTypes: any
let contributorInputPlugin: any
let MockNodeSelection: any
let dialogInstances: any[]

beforeAll(async () => {
    class FakePlugin {
        spec: any
        props: any
        constructor(spec: any) {
            this.spec = spec
            this.props = spec.props || {}
        }
    }
    class FakePluginKey {
        name: string
        constructor(name: string) {
            this.name = name
        }
    }
    class FakeNodeSelection {
        node: any
        from: number
        to: number
        $anchor: any
        constructor(node: any, from = 10) {
            this.node = node
            this.from = from
            this.to = from
            this.$anchor = {parent: node.parentNode}
        }
    }
    MockNodeSelection = FakeNodeSelection
    const FakeSelection = class {
        static near() {
            return {}
        }
    }

    await jest.unstable_mockModule("prosemirror-state", () => ({
        NodeSelection: FakeNodeSelection,
        Plugin: FakePlugin,
        PluginKey: FakePluginKey,
        Selection: FakeSelection
    }))

    class FakeContributorDialog {
        args: any[]
        init = jest.fn()
        constructor(...args: any[]) {
            this.args = args
            dialogInstances.push(this)
        }
    }
    dialogInstances = []

    await jest.unstable_mockModule("../dist/dialogs/index.js", () => ({
        ContributorDialog: FakeContributorDialog
    }))
    await jest.unstable_mockModule(
        "@fiduswriter/document/state_plugins/contributor_input",
        () => ({
            nextSelection: () => ({}),
            AddButton: class {},
            ContributorsPartView: class {}
        })
    )
    await jest.unstable_mockModule(
        "../dist/state_plugins/contributor_input/node_view.js",
        () => ({
            ContributorsPartView: class {}
        })
    )

    ;({createDropUp, getContributorIdTypes} =
        await import("../dist/state_plugins/contributor_input/dropup.js"))
    ;({contributorInputPlugin} =
        await import("../dist/state_plugins/contributor_input/plugin.js"))
})

function makeView(
    attrs: Record<string, unknown> = {id_types: ["orcid", "doi"]}
) {
    const view: any = {
        // Deliberately NO `editor` property, matching real ProseMirror EditorView.
        state: {
            doc: {attrs},
            selection: null as any,
            tr: {
                setSelection() {
                    return this
                }
            }
        },
        dispatch: jest.fn(),
        focus: jest.fn()
    }
    return view
}

function makeSelection(view: any) {
    const parentNode = {
        type: {name: "contributors_part"},
        attrs: {id: "authors", item_title: "Author"}
    }
    const contribNode = {
        type: {name: "contributor"},
        attrs: {
            firstname: "Ada",
            lastname: "Lovelace",
            email: "ada@example.org"
        },
        parentNode
    }
    const sel = new MockNodeSelection(contribNode, 10)
    sel.$anchor = {parent: parentNode}
    view.state.selection = sel
    return sel
}

describe("contributor drop-up edit dialog", () => {
    test("clicking Edit opens ContributorDialog using doc.attrs.id_types without view.editor", () => {
        dialogInstances.length = 0
        const view = makeView({id_types: ["orcid", "doi"]})
        expect("editor" in view).toBe(false)
        const sel = makeSelection(view)

        const dropUpEl = createDropUp(sel, view)
        const editOption = dropUpEl.querySelector(
            ".drop-up-option.edit-contributor"
        )
        expect(editOption).not.toBeNull()

        expect(() => editOption.click()).not.toThrow()
        expect(dialogInstances.length).toBe(1)
        const dlg = dialogInstances[0]
        expect(dlg.args[0]).toBe(sel.$anchor.parent)
        expect(dlg.args[1]).toBe(view)
        expect(dlg.args[2]).toEqual(sel.node.attrs)
        expect(dlg.args[3]).toEqual(["orcid", "doi"])
        expect(dlg.init).toHaveBeenCalledTimes(1)
    })

    test("Space key on selected contributor opens dialog using doc.attrs.id_types without view.editor", () => {
        dialogInstances.length = 0
        const view = makeView({id_types: ["orcid"]})
        const sel = makeSelection(view)
        document.body.innerHTML = "" // no open drop-up in DOM

        const plugin = contributorInputPlugin({
            editor: {docInfo: {access_rights: "write"}}
        })
        const handleKeyDown = plugin.spec.props.handleKeyDown
        const ev = {
            key: " ",
            preventDefault: jest.fn(),
            stopPropagation: jest.fn()
        }

        let handled = false
        expect(() => {
            handled = handleKeyDown(view, ev)
        }).not.toThrow()
        expect(handled).toBe(true)
        expect(ev.preventDefault).toHaveBeenCalled()
        expect(dialogInstances.length).toBe(1)
        expect(dialogInstances[0].args[2]).toEqual(sel.node.attrs)
        expect(dialogInstances[0].args[3]).toEqual(["orcid"])
        expect(dialogInstances[0].init).toHaveBeenCalledTimes(1)
    })

    test("falls back to empty idTypes array when doc.attrs.id_types missing", () => {
        dialogInstances.length = 0
        const view = makeView({})
        const sel = makeSelection(view)
        expect(getContributorIdTypes(view)).toEqual([])

        const dropUpEl = createDropUp(sel, view)
        expect(() =>
            dropUpEl.querySelector(".drop-up-option.edit-contributor").click()
        ).not.toThrow()
        expect(dialogInstances[0].args[3]).toEqual([])
    })
})
