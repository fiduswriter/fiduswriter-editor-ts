import "../test/setup.js"
import assert from "node:assert"

import {EditorState, NodeSelection, TextSelection} from "prosemirror-state"
import {EditorView} from "prosemirror-view"

import {docSchema} from "@fiduswriter/document/schema/document/index"

import {amendTransaction} from "../dist/track/index.js"
import {tagInputPlugin} from "../dist/state_plugins/tag_input/plugin.js"

const schema = docSchema
const user = {id: 1, username: "Tester"}

function buildDoc() {
    return schema.nodeFromJSON({
        type: "doc",
        attrs: {
            template: "Standard Article",
            import_id: "standard-article",
            tracked: true
        },
        content: [
            {type: "title"},
            {
                type: "tags_part",
                attrs: {
                    title: "Keywords",
                    id: "keywords",
                    locking: false,
                    language: false,
                    optional: "hidden",
                    hidden: false,
                    help: false,
                    deleted: false,
                    item_title: "Keyword"
                },
                content: [
                    {type: "tag", attrs: {tag: "fish"}},
                    {type: "tag", attrs: {tag: "dish"}},
                    {type: "tag", attrs: {tag: "trisk"}},
                    {type: "tag", attrs: {tag: "keyword 4"}}
                ]
            },
            {
                type: "richtext_part",
                attrs: {id: "body", title: "Body"},
                content: [{type: "paragraph"}]
            }
        ]
    })
}

const editor = {
    user,
    docInfo: {access_rights: "write", tracked: false},
    clientTimeAdjustment: 0,
    mod: {},
    currentView: null
}

const dispatched = []
const view = new EditorView(document.createElement("div"), {
    state: EditorState.create({
        schema,
        doc: buildDoc(),
        plugins: [tagInputPlugin({editor})]
    }),
    dispatchTransaction(tr) {
        const trackedTr = amendTransaction(tr, this.state, editor)
        this.updateState(this.state.apply(trackedTr))
        dispatched.push(trackedTr)
    }
})
editor.view = view
editor.currentView = view

function tagNodes() {
    let tags = null
    view.state.doc.descendants(node => {
        if (node.type.name === "tags_part") {
            tags = node.content.content.map(
                n =>
                    `${n.attrs.tag}[${n.marks.map(m => m.type.name).join(",") || "none"}]`
            )
        }
    })
    return tags
}

function findTag(name) {
    let found = null
    view.state.doc.descendants((node, pos) => {
        if (!found && node.type.name === "tag" && node.attrs.tag === name) {
            found = {from: pos, to: pos + node.nodeSize}
        }
    })
    return found
}

// 1. Caret inside tags_part is converted to a NodeSelection of the adjacent tag
// Caret right after fish (between fish and dish)
view.dispatch(
    view.state.tr.setSelection(
        TextSelection.create(view.state.doc, findTag("fish").to)
    )
)
assert.strictEqual(
    view.state.selection.node?.type.name,
    "tag",
    "caret inside tags_part should become a tag NodeSelection"
)
assert.strictEqual(view.state.selection.node.attrs.tag, "dish")

// 3. Tracked deletion: NodeSelection on 'fish' + delete -> only fish marked
view.dispatch(
    view.state.tr.setSelection(
        NodeSelection.create(view.state.doc, findTag("fish").from)
    )
)
const fish = findTag("fish")
view.dispatch(view.state.tr.delete(fish.from, fish.to))
let tags = tagNodes()
assert.deepStrictEqual(
    tags,
    ["fish[deletion]", "dish[none]", "trisk[none]", "keyword 4[none]"],
    "tracked deletion of fish must mark only fish: " + JSON.stringify(tags)
)

// 4. Same for the second keyword: only dish marked
view.dispatch(
    view.state.tr.setSelection(
        NodeSelection.create(view.state.doc, findTag("dish").from)
    )
)
const dish = findTag("dish")
view.dispatch(view.state.tr.delete(dish.from, dish.to))
tags = tagNodes()
assert.deepStrictEqual(
    tags,
    ["fish[deletion]", "dish[deletion]", "trisk[none]", "keyword 4[none]"],
    "tracked deletion of dish must mark only dish: " + JSON.stringify(tags)
)

// 5. handleKeyDown routes Delete on a selected tag through the tracked pipeline
view.dispatch(
    view.state.tr.setSelection(
        NodeSelection.create(view.state.doc, findTag("trisk").from)
    )
)
const handled = view.someProp("handleKeyDown", handler =>
    handler(view, {key: "Delete", preventDefault() {}, stopPropagation() {}})
)
assert.strictEqual(handled, true, "Delete on a selected tag should be handled")
assert.strictEqual(
    findTag("trisk").from !== null,
    true,
    "tag still present in doc (tracked, not removed)"
)
tags = tagNodes()
assert.deepStrictEqual(
    tags,
    ["fish[deletion]", "dish[deletion]", "trisk[deletion]", "keyword 4[none]"],
    "Delete key on trisk must mark only trisk: " + JSON.stringify(tags)
)

console.log("tag-input tracked keyword regressions passed")
