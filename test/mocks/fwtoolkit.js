export class Dialog {}
export class NavigationDrawer {
    constructor(options = {}) {
        this.options = options
        this.element = document.createElement("div")
        this.element.className = "fw-navigation-drawer"
        this.panelElement = document.createElement("div")
        this.contentElement = document.createElement("div")
        this.footerElement = document.createElement("div")
        this.closeButton = document.createElement("button")
        this.closeButton.className = "fw-navigation-drawer-close"
        this.backButton = document.createElement("button")
        this.backButton.className = "fw-navigation-drawer-back-button"
        this.panelElement.append(this.closeButton, this.backButton)
        this.element.append(this.panelElement, this.contentElement)
        this._open = false
        this.element.hidden = true
    }

    open() {
        this._open = true
        this.element.hidden = false
        this.options.onOpenChange?.({open: true, modal: true})
    }

    close() {
        this._open = false
        this.element.hidden = true
        this.options.onOpenChange?.({open: false, modal: false})
    }

    isOpen() {
        return this._open
    }

    destroy() {
        this.element.remove()
    }
}
export class MediaCardGrid {
    constructor(options = {}) {
        this.options = options
        this.element = document.createElement("div")
        this.element.className = "fw-media-card-grid"
        this.items = options.items ?? []
    }

    setItems(items) {
        this.items = items
    }

    destroy() {}
}
export class Datatable {}
export const get = () => {}
export const post = () => {}
export const baseBodyTemplate = () => ""
export const FeedbackTab = class {}
export const SiteMenu = class {}
export const escapeText = s => s
export const isSafeLinkHref = href => {
    if (typeof href !== "string") {
        return false
    }
    const trimmed = href.trim()
    if (!trimmed) {
        return false
    }
    if (trimmed.startsWith("#")) {
        return true
    }
    try {
        const url = new URL(trimmed, "http://localhost")
        return ["http:", "https:"].includes(url.protocol)
    } catch {
        return false
    }
}
export const shortFileTitle = s => s
export const gettext = s => s
export const staticUrl = path => path
export const interpolate = (fmt, args) => {
    // Support both positional %s and named %(key)s placeholders, matching
    // the real fwtoolkit interpolate implementation.
    let index = 0
    return fmt.replace(/%\((\w+)\)s|%s/g, (match, key) => {
        if (key !== undefined) {
            const named = args[key]
            return named !== undefined ? String(named) : match
        }
        const value = args[index++]
        return value !== undefined ? String(value) : ""
    })
}
export const localizeDate = () => ""
export const addDropdown = () => {}
export const whenReady = () => Promise.resolve()
export const addAlert = () => {}
export const showSystemMessage = () => {}
export const activateWait = () => {}
export const deactivateWait = () => {}
export const ensureCSS = () => {}
export const addProgress = (_type, _message, _options) => ({
    update: () => {},
    close: () => {}
})
export const noSpaceTmp = (strings, ...values) =>
    strings.reduce(
        (acc, part, index) =>
            acc + part + (index < values.length ? String(values[index]) : ""),
        ""
    )
export const findTarget = (_event, _selector, _el) => false
export const avatarTemplate = ({user}) =>
    `<span class="fw-user-avatar">${user?.name ?? user?.username ?? ""}</span>`
export const cleanPath = path => path
