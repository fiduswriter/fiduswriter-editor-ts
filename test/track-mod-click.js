import "../test/setup.js"
import assert from "node:assert"

import {EditorState} from "prosemirror-state"
import {EditorView} from "prosemirror-view"

import {docSchema} from "@fiduswriter/document/schema/document/index"

import {ModTrack} from "../dist/track/mod.js"
import {
    getBoxFromTarget,
    getBoxIndexFromTarget
} from "../dist/marginboxes/box_lookup.js"

const schema = docSchema

// Two paragraphs with two separately-inserted text runs (insertion-marked)
const insAttrs1 = {user: 1, username: "U", date: 100, approved: false}
const insAttrs2 = {user: 1, username: "U", date: 101, approved: false}

const doc = schema.nodeFromJSON({
    type: "doc",
    attrs: {
        template: "Standard Article",
        import_id: "standard-article",
        tracked: true
    },
    content: [
        {type: "title"},
        {
            type: "richtext_part",
            attrs: {id: "body", title: "Body"},
            content: [
                {
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: "first",
                            marks: [{type: "insertion", attrs: insAttrs1}]
                        }
                    ]
                },
                {
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: "second",
                            marks: [{type: "insertion", attrs: insAttrs2}]
                        }
                    ]
                }
            ]
        }
    ]
})

// Find the positions of the two marked text runs dynamically
const positions = []
doc.descendants((node, pos) => {
    if (node.isText && node.marks.some(m => m.type.name === "insertion")) {
        positions.push(pos)
    }
    return true
})
const pos1 = positions[0]
const pos2 = positions[1]

// marginBoxes order deliberately differs from DOM order
const marginBoxes = [
    {type: "insertion", pos: pos2, view: "main"},
    {type: "insertion", pos: pos1, view: "main"}
]

const viewDom = document.createElement("div")
document.body.appendChild(viewDom)

const view = new EditorView(viewDom, {
    state: EditorState.create({schema, doc}),
    dispatchTransaction(tr) {
        this.updateState(this.state.apply(tr))
    }
})

const clickRoot = document.createElement("div")
document.body.appendChild(clickRoot)

const editor = {
    view,
    currentView: view,
    dom: clickRoot,
    mod: {
        marginboxes: {marginBoxes},
        comments: {interactions: {deactivateAll() {}}},
        footnotes: {fnEditor: {view}}
    }
}
const trackMod = new ModTrack(editor)
editor.mod.track = trackMod

clickRoot.innerHTML =
    '<div class="filter-header">Filter bar</div>' +
    '<div class="margin-box track hidden"></div>' +
    '<div class="margin-box track" data-mbox-index="1">' +
    '<button class="track-accept" data-type="insertion">Accept</button></div>' +
    '<div class="margin-box track" data-mbox-index="0">' +
    '<button class="track-accept" data-type="insertion">Accept</button></div>' +
    '<div class="margin-box track" data-mbox-index="99">' +
    '<button class="track-reject" data-type="deletion">Reject</button></div>'

const findBoxButtons = idx => {
    const boxEl = clickRoot.querySelector(`[data-mbox-index="${idx}"]`)
    return {
        accept: boxEl.querySelector(".track-accept"),
        reject: boxEl.querySelector(".track-reject"),
        boxEl
    }
}

const clickInElement = el => {
    el.dispatchEvent(new window.MouseEvent("click", {bubbles: true}))
}

// Helper: is insertion at pos approved now?
function insertionApprovedAt(pos) {
    const node = view.state.doc.nodeAt(pos)
    const m = node && node.marks.find(mk => mk.type.name === "insertion")
    return m ? m.attrs.approved : null
}

// 1. Before clicks, both insertions are unapproved
assert.strictEqual(insertionApprovedAt(pos1), false)
assert.strictEqual(insertionApprovedAt(pos2), false)

// 2. Click Accept inside DOM element stamped data-mbox-index="1" -> must accept
//    marginBoxes[1].pos (= pos1, "first") and leave marginBoxes[0].pos (= pos2) untouched.
const b1 = findBoxButtons(1)
assert.strictEqual(getBoxIndexFromTarget(b1.accept), 1)
assert.strictEqual(getBoxFromTarget(marginBoxes, b1.accept), marginBoxes[1])
assert.strictEqual(
    getBoxFromTarget(marginBoxes, b1.accept).pos,
    pos1,
    "data-mbox-index=1 must resolve to marginBoxes[1].pos = 1"
)

clickInElement(b1.accept)
assert.strictEqual(
    insertionApprovedAt(pos1),
    true,
    "clicking accept for box index 1 must accept insertion at pos1"
)
assert.strictEqual(
    insertionApprovedAt(pos2),
    false,
    "insertion for box index 0 must still be unapproved"
)

// 3. Out-of-bounds index (99) click must not throw and must not change anything
const b99 = findBoxButtons(99)
assert.strictEqual(getBoxFromTarget(marginBoxes, b99.accept), undefined)
assert.doesNotThrow(() => clickInElement(b99.reject))
assert.strictEqual(insertionApprovedAt(pos2), false)

// 4. Clicking a plain element with no margin box ancestor is a safe no-op
assert.doesNotThrow(() => clickInElement(document.body))
assert.strictEqual(getBoxFromTarget(marginBoxes, null), undefined)

console.log("track margin-box click lookup regressions passed")
