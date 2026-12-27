import type {MarginBox} from "./templates.js"

// Read the data-mbox-index attribute emitted by marginBoxesTemplate (via
// closest() so inner buttons and text clicks resolve to their wrapper box).
// Never relies on DOM sibling counts (which drift when boxes are hidden,
// filtered or re-rendered).
export const getBoxIndexFromTarget = (
    target: Element | null | undefined
): number | undefined => {
    if (!target || typeof target.closest !== "function") {
        return undefined
    }
    const boxEl = target.closest("[data-mbox-index]")
    if (!boxEl) {
        return undefined
    }
    const idx = Number(boxEl.getAttribute("data-mbox-index"))
    if (!Number.isInteger(idx) || idx < 0) {
        return undefined
    }
    return idx
}

// Resolve a clicked margin-box DOM element back to its MarginBox entry.
// Returns undefined rather than throwing when DOM and data are out of sync.
export const getBoxFromTarget = (
    marginBoxes: readonly MarginBox[] | undefined,
    target: Element | null | undefined
): MarginBox | undefined => {
    const idx = getBoxIndexFromTarget(target)
    if (idx === undefined || !marginBoxes) {
        return undefined
    }
    return marginBoxes[idx]
}
