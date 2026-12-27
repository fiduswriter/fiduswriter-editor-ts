import {
    NodeSelection,
    Plugin,
    PluginKey,
    TextSelection
} from "prosemirror-state"
import type {Node} from "prosemirror-model"
import type {EditorView} from "prosemirror-view"

import {
    nextSelection,
    submitTag,
    tagInputReferences
} from "@fiduswriter/document/state_plugins/tag_input"

import {TagsPartView} from "./node_view.js"
import type {Editor} from "../../types.js"

const key = new PluginKey("tagInput")

// Track mouse click state across transactions using closure variable
let mouseClickActive = false
let mouseClickTimer: ReturnType<typeof setTimeout> | null = null
// Track when we've explicitly blurred the tag input to prevent refocus
let tagInputJustBlurred = false

// Export function to check if we should prevent tag input focus
export const shouldPreventTagInputFocus = () => tagInputJustBlurred

// Select the tag node at the mouse click position as a NodeSelection.
// ProseMirror's default click handling can leave a plain caret inside the
// tags_part here, from which Delete/Backspace would remove the wrong node.
const selectTagAtClick = (view: EditorView, event: MouseEvent): void => {
    try {
        const clickPos = view.posAtCoords({
            left: event.clientX,
            top: event.clientY
        })
        if (!clickPos) {
            return
        }
        const candidates = [clickPos.pos, clickPos.pos - 1]
        for (const pos of candidates) {
            const node = view.state.doc.nodeAt(pos)
            if (node && node.type.name === "tag") {
                const tr = view.state.tr.setSelection(
                    NodeSelection.create(view.state.doc, pos)
                )
                view.dispatch(tr)
                return
            }
        }
    } catch {
        // Silently ignore selection errors
    }
}

interface TagInputState {
    tagsPartPositions: Array<{start: number; end: number}>
}

export const tagInputPlugin = (options: {editor: Editor}) =>
    new Plugin<TagInputState>({
        key,
        state: {
            init(_config, state) {
                const self = this as unknown as {
                    spec: {props: {nodeViews: Record<string, unknown>}}
                }
                if (options.editor.docInfo.access_rights === "write") {
                    self.spec.props.nodeViews["tags_part"] = (
                        node: Node,
                        view: EditorView,
                        getPos: () => number
                    ) => new TagsPartView(node, view, getPos)
                }

                // Find all tags_part nodes in the document
                const tagsPartPositions: Array<{start: number; end: number}> =
                    []
                state.doc.descendants((node, pos) => {
                    if (node.type.name === "tags_part") {
                        tagsPartPositions.push({
                            start: pos,
                            end: pos + node.nodeSize
                        })
                    }
                })

                return {tagsPartPositions}
            },
            apply(tr, prev) {
                // If the document was modified, update all positions
                if (tr.docChanged) {
                    const newPositions = prev.tagsPartPositions.map(range => ({
                        start: tr.mapping.map(range.start),
                        end: tr.mapping.map(range.end)
                    }))

                    return {tagsPartPositions: newPositions}
                }
                return prev
            }
        },
        props: {
            nodeViews: {},
            handleDOMEvents: {
                mousedown(view, event) {
                    // Mark that this selection change came from a mouse click
                    // Set the closure variable to indicate a mouse click is happening
                    mouseClickActive = true

                    // Clear any existing timer
                    if (mouseClickTimer) {
                        clearTimeout(mouseClickTimer)
                    }

                    // Reset after a delay to allow all related transactions to process
                    // Including blur handlers and any delayed events
                    mouseClickTimer = setTimeout(() => {
                        mouseClickActive = false
                        mouseClickTimer = null
                    }, 100)

                    // Check if we're clicking outside a focused tag input
                    const activeElement = document.activeElement
                    // Check if active element is inside a tag-input container
                    const tagInputContainer =
                        activeElement?.closest(".tag-input")
                    const target = event.target as HTMLElement
                    const clickedInsideTagInput = target.closest(".tag-input")
                    // Check if clicking on a tag within the tags_part (but not the tag input)
                    const clickedOnTag =
                        target.closest(".tag") ||
                        target.closest(".doc-tags_part")

                    // If a tag input has focus and we're clicking outside it (including on existing tags), submit and blur it
                    if (
                        tagInputContainer &&
                        (!clickedInsideTagInput || clickedOnTag)
                    ) {
                        // Get the stored references from WeakMap
                        const refs = tagInputReferences.get(
                            tagInputContainer as HTMLElement
                        )
                        if (refs) {
                            const {tagInputView, mainView, getPos} = refs

                            // Submit the tag immediately with the valid position
                            submitTag(tagInputView, mainView, getPos)

                            // If we clicked outside the tags_part entirely, set selection to clicked position
                            // If we clicked on a tag, let the normal click handling select it
                            if (!clickedOnTag) {
                                // Now set the selection based on where the user clicked
                                // We need to do this synchronously before appendTransaction runs
                                const clickPos = view.posAtCoords({
                                    left: event.clientX,
                                    top: event.clientY
                                })
                                if (clickPos) {
                                    const tr = view.state.tr.setSelection(
                                        TextSelection.create(
                                            view.state.doc,
                                            clickPos.pos
                                        )
                                    )
                                    view.dispatch(tr)
                                    view.focus()
                                }
                            } else {
                                // Blur the tag input first, then focus the main view

                                // Set flag to prevent tag input from being refocused
                                tagInputJustBlurred = true

                                // Blur the tag input
                                tagInputView.dom.blur()

                                // Select the clicked tag node
                                selectTagAtClick(view, event)

                                view.focus()

                                // Reset the flag after a short delay
                                setTimeout(() => {
                                    tagInputJustBlurred = false
                                }, 150)
                            }
                        }
                    } else if (clickedOnTag && !clickedInsideTagInput) {
                        // Clicking a tag chip without a focused tag input:
                        // select the clicked tag node directly, so that
                        // Delete/Backspace act on the clicked tag.
                        selectTagAtClick(view, event)
                    }

                    return false
                }
            },
            handleKeyDown(view, event) {
                if (event.key !== "Delete" && event.key !== "Backspace") {
                    return false
                }
                const pluginState = key.getState(view.state) as
                    TagInputState | undefined
                if (!pluginState) {
                    return false
                }
                const sel = view.state.selection
                let from: number | undefined
                let to: number | undefined
                if (
                    sel instanceof NodeSelection &&
                    sel.node.type.name === "tag"
                ) {
                    from = sel.from
                    to = sel.to
                } else {
                    const range = pluginState.tagsPartPositions.find(
                        r => sel.from > r.start && sel.from < r.end
                    )
                    if (!range) {
                        return false
                    }
                    const $pos = view.state.doc.resolve(sel.from)
                    const target =
                        event.key === "Delete"
                            ? $pos.nodeAfter
                            : $pos.nodeBefore
                    if (!target || target.type.name !== "tag") {
                        return false
                    }
                    from =
                        event.key === "Delete"
                            ? sel.from
                            : sel.from - target.nodeSize
                    to = from + target.nodeSize
                }
                // Dispatching the deletion through the main view lets
                // amendTransaction convert it into a tracked deletion when
                // track changes is enabled.
                const tr = view.state.tr.delete(from, to)
                tr.setMeta(
                    "inputType",
                    event.key === "Delete"
                        ? "deleteContentForward"
                        : "deleteContentBackward"
                )
                view.dispatch(tr)
                return true
            }
        },
        appendTransaction: (trs, oldState, newState) => {
            // If selection is not collapsed or not changed, don't do anything
            if (
                newState.selection.from !== newState.selection.to ||
                !trs.some(tr => tr.selectionSet)
            ) {
                return
            }

            const selectionPos = newState.selection.from
            const pluginState = key.getState(newState) as TagInputState

            // If this selection change came from a mouse click, don't interfere
            if (mouseClickActive) {
                return
            }

            // If selection is already a NodeSelection on a tag, don't interfere
            if (newState.selection instanceof NodeSelection) {
                const selectedNode = newState.selection.node
                if (selectedNode && selectedNode.type.name === "tag") {
                    return
                }
            }

            // Check if selection is within any tags_part node
            const tagsPartRange = pluginState.tagsPartPositions.find(
                range => selectionPos > range.start && selectionPos < range.end
            )

            if (tagsPartRange) {
                const oldSelectionPos = oldState.selection.from

                if (selectionPos + 1 === tagsPartRange.end) {
                    // Selection is at end of tags_part.
                    // Put caret into tag editor if write access is present.
                    // Otherwise, move caret beyond tags_part.
                    if (options.editor.docInfo.access_rights === "write") {
                        // tag editor will be activated by node view.
                        return
                    }
                    if (oldSelectionPos < selectionPos) {
                        const newSelection = nextSelection(
                            newState,
                            tagsPartRange.end,
                            1
                        )
                        if (!newSelection) {
                            // Cannot find a location. Give up.
                            return
                        }

                        return newState.tr.setSelection(newSelection)
                    }
                }

                // The caret is inside the tags_part content. Select the tag
                // adjacent to the caret: prefer the tag after it, fall back to
                // the one before it.
                const $pos = newState.doc.resolve(selectionPos)
                const nodeAfter = $pos.nodeAfter
                const nodeBefore = $pos.nodeBefore
                let tagPos: number | undefined
                if (nodeAfter?.type.name === "tag") {
                    tagPos = selectionPos
                } else if (nodeBefore?.type.name === "tag") {
                    tagPos = selectionPos - nodeBefore.nodeSize
                }
                if (tagPos !== undefined) {
                    return newState.tr.setSelection(
                        NodeSelection.create(newState.doc, tagPos)
                    )
                }

                // No adjacent tag (e.g. an empty part): move the caret out
                // of the part in the direction the caret came from.
                const newSelection = nextSelection(
                    newState,
                    oldSelectionPos < selectionPos
                        ? tagsPartRange.end
                        : tagsPartRange.start,
                    oldSelectionPos < selectionPos ? 1 : -1
                )
                if (!newSelection) {
                    // Cannot find a location. Give up.
                    return
                }
                return newState.tr.setSelection(newSelection)
            }

            return null
        }
    })
