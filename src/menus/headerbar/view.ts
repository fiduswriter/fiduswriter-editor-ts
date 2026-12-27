import {DiffDOM} from "diff-dom"
import {keyName} from "w3c-keyname"
import type {EditorView} from "prosemirror-view"
import {
    addAlert,
    avatarTemplate,
    escapeText,
    findTarget,
    staticUrl
} from "fwtoolkit"

import {FolderPickerDialog} from "../../dialogs/folder_picker.js"
import {MobileMenu} from "./mobile_menu.js"
import type {Editor} from "../../types.js"

interface HeaderbarBaseItem {
    id?: string
    order?: number
    disabled?: (editor: Editor) => boolean
    selected?: (editor: Editor) => boolean
    available?: (editor: Editor) => boolean
    icon?: string
}

interface HeaderbarActionItem extends HeaderbarBaseItem {
    type: "action"
    title: string | ((editor: Editor) => string)
    tooltip?: string | ((editor: Editor) => string)
    icon?: string
    action: (editor: Editor) => void
}

interface HeaderbarSettingItem extends HeaderbarBaseItem {
    type: "setting"
    title: string | ((editor: Editor) => string)
    tooltip?: string | ((editor: Editor) => string)
    icon?: string
    action: (editor: Editor) => void
}

interface HeaderbarSeparatorItem extends HeaderbarBaseItem {
    type: "separator"
}

interface HeaderbarMenuItem extends HeaderbarBaseItem {
    type: "menu"
    title: string | ((editor: Editor) => string)
    tooltip?: string | ((editor: Editor) => string)
    keys?: string
    open: boolean
    content: HeaderbarItem[]
}

type HeaderbarItem =
    | HeaderbarActionItem
    | HeaderbarSettingItem
    | HeaderbarSeparatorItem
    | HeaderbarMenuItem

interface HeaderbarModel {
    open: boolean
    content: HeaderbarMenuItem[]
}

export class HeaderbarView {
    editorView: EditorView
    options: {editor: Editor}
    editor: Editor
    dd: DiffDOM
    headerEl: Element
    listeners: {
        onclick?: (event: MouseEvent) => void
        onKeydown?: (event: KeyboardEvent) => void
        onKeyup?: (event: KeyboardEvent) => void
        onFocusout?: (event: FocusEvent) => void
        onResize?: (event: Event) => void
    }
    parentChain: HeaderbarMenuItem[]
    openMenu: HeaderbarMenuItem | null
    cursorMenuItem: HeaderbarItem | null
    /** The full-screen mobile menu (narrow viewports). */
    mobileMenu: MobileMenu | null

    constructor(editorView: EditorView, options: {editor: Editor}) {
        this.editorView = editorView
        this.options = options

        this.editor = this.options.editor
        this.editor.menu.headerView = this

        this.dd = new DiffDOM({
            valueDiffing: false
        })
        const headerbar = document.querySelector("#headerbar")
        if (!headerbar?.firstElementChild) {
            throw new Error("Headerbar element not found.")
        }
        this.headerEl = headerbar.firstElementChild
        this.listeners = {}
        this.mobileMenu = null

        const model = this.options.editor.menu.headerbarModel as HeaderbarModel
        this.removeUnavailable(model)
        this.addMissingIds(model)
        this.bindEvents()
        this.update()
        this.parentChain = []

        this.openMenu = null
        this.cursorMenuItem = null
    }

    removeUnavailable(menu: HeaderbarModel | HeaderbarMenuItem): void {
        // Remove those menu items from the menu model that are not available for this document.
        // Used for example for language or page size options that aren't permitted according to the
        // document template.
        menu.content = menu.content.filter(item => {
            if (item.available && !item.available(this.editor)) {
                return false
            } else if (item.type === "menu") {
                this.removeUnavailable(item)
            }
            return true
        })
    }

    addMissingIds(menu: HeaderbarModel | HeaderbarMenuItem): void {
        // Add missing ids to menu items that don't have an ID.
        menu.content.forEach(item => {
            if (!item.id) {
                item.id = Math.random().toString(36).substring(2)
            }
            if (item.type === "menu") {
                this.addMissingIds(item)
            }
        })
    }

    bindEvents(): void {
        this.listeners.onclick = event => this.onclick(event)
        this.editor.dom.addEventListener("click", this.listeners.onclick)
        this.listeners.onKeydown = event => this.onKeydown(event)
        this.editor.dom.addEventListener("keydown", this.listeners.onKeydown)
        this.listeners.onKeyup = event => this.onKeyup(event)
        this.editor.dom.addEventListener("keyup", this.listeners.onKeyup)
        this.listeners.onFocusout = event => this.onFocusout(event)
        this.editor.dom.addEventListener("focusout", this.listeners.onFocusout)
        // A submenu that fit when it was opened can overflow once the
        // window is made smaller, and vice versa.
        this.listeners.onResize = () => this.adjustOpenMenus()
        window.addEventListener("resize", this.listeners.onResize)
    }

    destroy(): void {
        if (document.activeElement?.id === "document-title") {
            this.saveFileName()
        }
        this.editor.dom.removeEventListener("click", this.listeners.onclick!)
        this.editor.dom.removeEventListener(
            "keydown",
            this.listeners.onKeydown!
        )
        this.editor.dom.removeEventListener("keyup", this.listeners.onKeyup!)
        this.editor.dom.removeEventListener(
            "focusout",
            this.listeners.onFocusout!
        )
        if (this.listeners.onResize) {
            window.removeEventListener("resize", this.listeners.onResize)
        }
    }

    onclick(event: MouseEvent): void {
        const target = event.target as HTMLElement | null
        if (!target) {
            return
        }
        const model = this.editor.menu.headerbarModel as HeaderbarModel
        if (target.closest("#toggle-header-menu")) {
            model.open = !model.open
            this.update()
            return
        }
        // The burger button opens the full-screen mobile menu.
        if (target.closest("#toggle-mobile-menu")) {
            event.preventDefault()
            this.toggleMobileMenu()
            return
        }
        // The "Select folder" button opens the folder picker.
        if (target.closest("#select-folder")) {
            event.preventDefault()
            event.stopPropagation()
            new FolderPickerDialog(this.editor).open()
            return
        }
        // Clicking the folder icon focuses the editable path field.
        if (
            target.closest("#document-path-row") &&
            !target.closest("#document-path[contenteditable='true']")
        ) {
            const pathEl = this.editor.dom.querySelector(
                "#document-path[contenteditable='true']"
            ) as HTMLElement | null
            if (pathEl) {
                pathEl.focus()
                // Place the caret at the end.
                const range = document.createRange()
                range.selectNodeContents(pathEl)
                range.collapse(false)
                const sel = window.getSelection()
                sel?.removeAllRanges()
                sel?.addRange(range)
                return
            }
        }
        if (target.closest("div#close-document-top a i.fa-times")) {
            // If the user is offline prevent the closing of the document.
            if (this.editor.app.isOffline()) {
                event.preventDefault()
                event.stopPropagation()
                addAlert(
                    "info",
                    gettext("You cannot close a document when you're offline.")
                )
            }
        } else if (
            target.closest("#headerbar #header-navigation .fw-pulldown-item")
        ) {
            // A header nav menu item was clicked. Now we just need to find
            // which one and execute the corresponding action.
            const item = target.closest(
                "#headerbar #header-navigation .fw-pulldown-item"
            )
            const searchPath: number[] = []
            let seekItem: Element | null = item
            while (seekItem?.closest("li")) {
                let itemNumber = 0
                seekItem = seekItem.closest("li")
                while (seekItem?.previousElementSibling) {
                    itemNumber++
                    seekItem = seekItem.previousElementSibling
                }
                searchPath.push(itemNumber)
                seekItem = seekItem?.parentElement ?? null
            }

            seekItem = seekItem?.closest("div.header-menu") ?? null
            let menuNumber = 0
            while (seekItem?.previousElementSibling) {
                menuNumber++
                seekItem = seekItem.previousElementSibling
            }
            const menu = model.content[menuNumber]

            let menuItem: HeaderbarItem = menu
            while (searchPath.length) {
                const index = searchPath.pop()
                if (
                    menuItem.type === "menu" &&
                    index !== undefined &&
                    menuItem.content[index]
                ) {
                    menuItem = menuItem.content[index]
                }
            }
            this.executeMenuItem(menuItem, menu)
        } else if (
            target.closest(
                "#headerbar #header-navigation .header-nav-item:not(.fw-disabled)"
            )
        ) {
            // A menu has been clicked, lets find out which one.
            const item = target.closest(
                "#headerbar #header-navigation .header-nav-item:not(.fw-disabled)"
            )
            let menuNumber = 0
            let seekItem: Element | null = item?.parentElement ?? null
            while (seekItem?.previousElementSibling) {
                menuNumber++
                seekItem = seekItem.previousElementSibling
            }
            model.content.forEach(menu => {
                if (menu.open) {
                    menu.open = false
                    this.openMenu = null
                    this.closeAllMenu(menu)
                    this.parentChain = []
                }
            })
            model.content[menuNumber].open = true
            this.openMenu = model.content[menuNumber]
            this.parentChain = [this.openMenu]
            this.cursorMenuItem = null
            this.update()
        } else {
            let needUpdate = false
            this.cursorMenuItem = null
            model.content.forEach(menu => {
                if (menu.open) {
                    needUpdate = true
                    menu.open = false
                    this.closeAllMenu(menu)
                    this.parentChain = []
                }
            })
            if (needUpdate) {
                this.openMenu = null
                this.update()
            }
        }
    }

    executeMenuItem(menuItem: HeaderbarItem, menu: HeaderbarMenuItem): void {
        switch (menuItem.type) {
            case "action":
                if (menuItem.disabled?.(this.editor)) {
                    return
                }
                menuItem.action(this.editor)
                menu.open = false
                this.openMenu = null
                this.closeAllMenu(menu)
                this.parentChain = []
                this.cursorMenuItem = null
                this.update()
                break
            case "setting":
                // Similar to 'action' but not closing menu.
                if (menuItem.disabled?.(this.editor)) {
                    return
                }
                menuItem.action(this.editor)
                this.update()
                break
            case "menu": {
                if (menuItem.disabled?.(this.editor)) {
                    return
                }
                let flagCloseAllMenu = true
                if (!this.parentChain.length) {
                    this.parentChain = [menuItem]
                    if (this.openMenu) {
                        this.openMenu.open = false
                    }
                    this.openMenu = menuItem
                    this.openMenu.open = true
                } else {
                    const isMenuItemInParentChain = this.parentChain[
                        this.parentChain.length - 1
                    ].content.find(menu => menu.id === menuItem.id)
                    if (isMenuItemInParentChain) {
                        //Do not close all open menus
                        this.parentChain.push(menuItem)
                    } else if (!isMenuItemInParentChain) {
                        for (
                            let index = this.parentChain.length - 2;
                            index >= 0;
                            index--
                        ) {
                            if (
                                this.parentChain[index].content.find(
                                    menu => menu.id === menuItem.id
                                )
                            ) {
                                const noOfRemovals =
                                    this.parentChain.length - (index + 1)
                                if (noOfRemovals > 0) {
                                    //not last element
                                    this.parentChain.splice(
                                        index + 1,
                                        noOfRemovals
                                    )
                                }
                                this.closeOtherMenu(
                                    this.parentChain[
                                        this.parentChain.length - 1
                                    ],
                                    menuItem
                                )
                                this.parentChain.push(menuItem)
                                flagCloseAllMenu = false
                                break
                            }
                        }
                    }
                    if (flagCloseAllMenu && !isMenuItemInParentChain) {
                        this.closeAllMenu(menu)
                        this.parentChain = [menuItem]
                    }
                }
                menuItem.open = true
                this.update()
                break
            }
            default:
                break
        }
    }

    closeAllMenu(menu: HeaderbarMenuItem): void {
        menu.content.forEach(menuItem => {
            if (menuItem.type === "menu" && menuItem.open) {
                menuItem.open = false
                this.closeAllMenu(menuItem)
            }
        })
    }

    closeOtherMenu(
        menu: HeaderbarMenuItem,
        currentMenuItem: HeaderbarMenuItem
    ): void {
        menu.content.forEach(menuItem => {
            if (menuItem.type === "menu" && menuItem.open) {
                if (
                    !this.parentChain.includes(menuItem) &&
                    currentMenuItem != menuItem
                ) {
                    menuItem.open = false
                }
                this.closeOtherMenu(menuItem, currentMenuItem)
            }
        })
    }

    isMobileLayout(): boolean {
        if (typeof window.matchMedia === "function") {
            return window.matchMedia("(max-width: 500px)").matches
        }
        return window.innerWidth <= 500
    }

    toggleMobileMenu(): void {
        if (!this.mobileMenu) {
            this.mobileMenu = new MobileMenu(this.editor)
        }
        this.mobileMenu.toggle()
    }

    openMobileMenu(menuId: string | null = null): void {
        if (!this.mobileMenu) {
            this.mobileMenu = new MobileMenu(this.editor)
        }
        this.mobileMenu.open(menuId)
    }

    onKeydown(event: KeyboardEvent): void {
        if (
            findTarget(event, "#document-path") ||
            findTarget(event, "#document-heading")
        ) {
            return
        }
        let name = keyName(event)
        if (event.altKey) {
            name = "Alt-" + name
        }
        if (event.ctrlKey) {
            name = "Ctrl-" + name
        }
        if (event.metaKey) {
            name = "Meta-" + name
        }
        if (event.shiftKey) {
            name = "Shift-" + name
        }

        if (this.isMobileLayout()) {
            if (name === "Alt-m") {
                event.preventDefault()
                event.stopPropagation()
                this.toggleMobileMenu()
                return
            }
            const model = this.editor.menu.headerbarModel as HeaderbarModel
            const topMenu = model.content.find(
                item => item.type === "menu" && item.keys === name
            )
            if (topMenu) {
                event.preventDefault()
                event.stopPropagation()
                this.openMobileMenu(topMenu.id || null)
                return
            }
        }

        if (this.openMenu) {
            if (
                ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(
                    name
                )
            ) {
                event.preventDefault()
                event.stopPropagation()
                this.changeCursorMenuItem(name)
                return
            } else if (["Enter", " "].includes(name) && this.cursorMenuItem) {
                event.preventDefault()
                event.stopPropagation()
                const menuItem = this.cursorMenuItem
                if (menuItem.type === "menu") {
                    this.cursorMenuItem = menuItem.content[0]
                }
                this.executeMenuItem(
                    menuItem,
                    this.parentChain[this.parentChain.length - 1]
                )
                return
            } else if (name === "Escape") {
                event.preventDefault()
                event.stopPropagation()
                this.openMenu.open = false
                this.cursorMenuItem = null
                this.openMenu = null
                this.parentChain = []
                this.update()
                return
            }
        }
        this.checkKeys(
            event,
            this.editor.menu.headerbarModel as HeaderbarModel,
            name
        )
    }

    onKeyup(event: KeyboardEvent): void {
        const target = findTarget(event, "#document-path")
            ? "#document-path"
            : findTarget(event, "#document-heading")
              ? "#document-heading"
              : null
        if (!target) {
            return
        }
        const docTitleEl = this.editor.dom.querySelector(target)
        if (
            !docTitleEl?.childNodes.length ||
            (docTitleEl.childNodes.length === 1 &&
                docTitleEl.firstChild?.nodeType === 3)
        ) {
            return
        }
        // Special key was pressed, we reset to text only and blur
        docTitleEl.innerHTML = (docTitleEl as HTMLElement).innerText
            .trim()
            .replace(/\r?\n|\r/g, "")
        ;(docTitleEl as HTMLElement).blur()
    }

    changeCursorMenuItem(name: string): void {
        const model = this.editor.menu.headerbarModel as HeaderbarModel
        if (!this.cursorMenuItem) {
            this.cursorMenuItem = this.parentChain[0].content[0]
        } else {
            if (["ArrowDown", "ArrowUp"].includes(name)) {
                let index = this.parentChain[
                    this.parentChain.length - 1
                ].content.indexOf(this.cursorMenuItem)
                if (name === "ArrowDown") {
                    if (
                        index <
                        this.parentChain[this.parentChain.length - 1].content
                            .length -
                            1
                    ) {
                        index++
                    } else {
                        index = 0
                    }
                } else {
                    if (index > 0) {
                        index--
                    } else {
                        index =
                            this.parentChain[this.parentChain.length - 1]
                                .content.length - 1
                    }
                }
                this.cursorMenuItem =
                    this.parentChain[this.parentChain.length - 1].content[index]
            } else if (name === "ArrowLeft") {
                if (this.parentChain.length > 1) {
                    this.cursorMenuItem =
                        this.parentChain[this.parentChain.length - 1]
                    this.parentChain.pop()
                    this.closeAllMenu(
                        this.parentChain[this.parentChain.length - 1]
                    )
                } else {
                    const currentMenuIndex = model.content.findIndex(
                        menu => menu.open
                    )
                    const newMenuIndex = currentMenuIndex
                        ? currentMenuIndex - 1
                        : model.content.length - 1
                    if (this.openMenu) {
                        this.openMenu.open = false
                    }
                    this.openMenu = model.content[newMenuIndex]
                    this.openMenu.open = true
                    this.cursorMenuItem = this.openMenu.content[0]
                    this.parentChain = [this.openMenu]
                }
            } else if (name === "ArrowRight") {
                if (this.cursorMenuItem.type === "menu") {
                    const menuItem = this.cursorMenuItem
                    this.cursorMenuItem = menuItem.content[0]
                    this.executeMenuItem(
                        menuItem,
                        this.parentChain[this.parentChain.length - 1]
                    )
                } else {
                    const currentMenuIndex = model.content.findIndex(
                        menu => menu.open
                    )
                    const newMenuIndex =
                        currentMenuIndex === model.content.length - 1
                            ? 0
                            : currentMenuIndex + 1
                    if (this.openMenu) {
                        this.openMenu.open = false
                    }
                    this.openMenu = model.content[newMenuIndex]
                    this.openMenu.open = true
                    this.cursorMenuItem = this.openMenu.content[0]
                    this.parentChain = [this.openMenu]
                }
            }
        }
        this.update()
    }

    getAccessKeyHTML(title: string, accessKey: string | undefined): string {
        if (!accessKey) {
            return escapeText(title)
        }
        const index = title.toLowerCase().indexOf(accessKey.toLowerCase())
        if (index === -1) {
            return escapeText(title)
        }
        return `${escapeText(title.substring(0, index))}<span class="fw-access-key">${escapeText(title.charAt(index))}</span>${escapeText(title.substring(index + 1))}`
    }

    /** Persist an edited folder path (span#document-path). */
    saveFolderPath(): void {
        if (this.editor.app.isOffline()) {
            return this.update()
        }
        const el = this.editor.dom.querySelector(
            "#document-path"
        ) as HTMLElement | null
        if (!el) {
            return
        }
        // Normalise to a leading/trailing-slashed folder path.
        let folder = el.innerText.trim().replace(/^\/+|\/+$/g, "")
        folder = folder.replace(/\/{2,}/g, "/")
        const path = folder ? `/${folder}/` : "/"
        this.editor.docInfo.path = path
        this.editor.onPathChange?.(path)
        if (this.editor.ws) {
            this.editor.ws.send(() => {
                return {
                    type: "path_change",
                    path
                }
            })
        }
        this.update()
    }

    /** Persist an edited file name (h1#document-heading) by replacing the
     * text of the document's first block. */
    saveFileName(): void {
        if (this.editor.app.isOffline()) {
            return this.update()
        }
        const el = this.editor.dom.querySelector(
            "#document-heading"
        ) as HTMLElement | null
        if (!el) {
            return
        }
        const name = el.innerText.replace(/\r?\n|\r/g, " ").trim()
        if (!name) {
            return this.update()
        }
        const view = this.editor.view
        const firstBlock = view.state.doc.firstChild
        if (!firstBlock || firstBlock.textContent === name) {
            return this.update()
        }
        const start = 0
        const end = firstBlock.nodeSize - 1
        const tr = view.state.tr.insertText(name, start + 1, end)
        view.dispatch(tr)
        this.update()
    }

    onFocusout(event: FocusEvent): void {
        if (findTarget(event, "#document-path")) {
            this.saveFolderPath()
        } else if (findTarget(event, "#document-heading")) {
            this.saveFileName()
        }
    }

    checkKeys(
        event: KeyboardEvent,
        menu: HeaderbarModel | HeaderbarMenuItem,
        nameKey: string
    ): void {
        menu.content.forEach(menuItem => {
            if ("keys" in menuItem && menuItem.keys === nameKey) {
                event.preventDefault()

                // Now execute the menu item
                this.executeMenuItem(menuItem, menu as HeaderbarMenuItem)
            } else if (menuItem.type === "menu") {
                this.checkKeys(event, menuItem, nameKey)
            }
        })
    }

    update(): void {
        if (
            document.activeElement &&
            document.activeElement.matches("#document-path, #document-heading")
        ) {
            return
        }
        const diff = this.dd.diff(this.headerEl, this.getHeaderHTML())
        this.dd.apply(this.headerEl, diff)
        this.adjustOpenMenus()
        const model = this.editor.menu.headerbarModel as HeaderbarModel
        if (model.open) {
            this.editor.dom.classList.remove("header-closed")
        } else {
            this.editor.dom.classList.add("header-closed")
        }
        // The header height changes when collapsing/expanding, so re-measure
        // the fixed-chrome offset that positions the document content below it.
        // Set the variable directly here (the editor helper may not be
        // reachable from every header instance) and repeat after layout.
        const remeasure = () => {
            const header = this.editor.dom.querySelector("header")
            const toolbar = this.editor.dom.querySelector("#toolbar")
            if (!header || !toolbar) {
                return
            }
            const bottom = Math.max(
                header.getBoundingClientRect().bottom,
                toolbar.getBoundingClientRect().bottom
            )
            this.editor.dom.style.setProperty(
                "--fw-toolbar-bottom",
                `${bottom}px`
            )
        }
        requestAnimationFrame(remeasure)
        setTimeout(remeasure, 60)
        setTimeout(remeasure, 300)
    }

    /**
     * Flip submenus that reach past the bottom of the viewport upward, so
     * their items stay reachable on small screens.
     *
     * Only submenus are flipped: the top-level menus hang right under the
     * header bar at the top of the window, so flipping them would move
     * them off-screen rather than into view. A submenu flips when it
     * overflows the viewport bottom and there is more room above its
     * anchor item than below it.
     */
    adjustOpenMenus(): void {
        this.headerEl
            .querySelectorAll<HTMLElement>(".fw-pulldown.fw-open")
            .forEach(menuEl => {
                const anchor = menuEl.closest("li")
                if (!anchor) {
                    menuEl.classList.remove("fw-flip-up")
                    return
                }
                const menuRect = menuEl.getBoundingClientRect()
                const anchorRect = anchor.getBoundingClientRect()
                const spaceBelow = window.innerHeight - anchorRect.bottom
                const spaceAbove = anchorRect.top
                menuEl.classList.toggle(
                    "fw-flip-up",
                    menuRect.bottom > window.innerHeight &&
                        spaceAbove > spaceBelow
                )
            })
    }

    getPathText(): string {
        let text = this.editor.docInfo.path
        if (text.length && !text.endsWith("/")) {
            return text
        } else if (text === "/") {
            text = ""
        }
        text += this.getTitle().replace(/\//g, "") || gettext("Untitled")
        return text
    }

    /** Folder structure only, e.g. "folder 1/folder 2". Shows "/" at the root
     * (short and clickable). This is what span#document-path shows and
     * edits. */
    getFolderPath(): string {
        const folder = this.editor.docInfo.path.replace(/^\/+|\/+$/g, "")
        return folder || "/"
    }

    /** The file name, i.e. the document's first line. What h1#document-heading
     * shows and edits. */
    getFileName(): string {
        return this.getTitle() || gettext("Untitled")
    }

    getTitle(): string {
        const doc = this.editor.view.state.doc
        let title = ""
        doc.firstChild?.forEach(child => {
            if (!child.marks.find(mark => mark.type.name === "deletion")) {
                title += escapeText(child.textContent)
            }
        })
        return title.trim()
    }

    getHeaderHTML(): string {
        const model = this.editor.menu.headerbarModel as HeaderbarModel
        const collapsed = !model.open
        const editorOnlyMode =
            this.editor.app.settings.EDITOR_ONLY_MODE === true
        let closeTop = ""
        if (!editorOnlyMode) {
            let exitUrl: string
            if (this.editor.docInfo.token) {
                // Guest user — send to sign-up if open, otherwise to login
                exitUrl =
                    this.editor.app.settings?.REGISTRATION_OPEN ||
                    this.editor.app.settings?.SOCIALACCOUNT_OPEN
                        ? "/account/sign-up/"
                        : "/"
            } else {
                const folderPath = this.editor.docInfo.path.slice(
                    0,
                    this.editor.docInfo.path.lastIndexOf("/")
                )
                exitUrl =
                    !folderPath.length &&
                    this.editor.app.routes[""].app === "document"
                        ? "/"
                        : `/documents${encodeURI(folderPath)}/`
            }
            closeTop = `<div id="close-document-top" title="${this.editor.docInfo.token ? gettext("Sign up or log in") : gettext("Close the document and return to the document overview menu.")}">
                <a href="${exitUrl}" aria-label="${this.editor.docInfo.token ? gettext("Sign up or log in") : gettext("Close document")}" title="${this.editor.docInfo.token ? gettext("Sign up or log in") : gettext("Close the document and return to the document overview menu.")}">
                    <i class="fa-solid fa-times"></i>
                </a>
            </div>`
        }
        // A host-supplied logo, rendered before the document title. Hosts that
        // have no branding (the Django backend puts its own in the page chrome)
        // leave this unset and get no empty element.
        // A host-supplied logo replaces the editor's own fox branding. Without
        // one, the fox face is shown centred above the path line.
        const logo = this.editor.app.settings.LOGO_URL
        const logoHTML = `<img id="document-logo"${collapsed ? ' class="fw-hide"' : ""} src="${escapeText(
            logo || staticUrl("img/fidus_face.avif")
        )}" alt="${escapeText(gettext("Fidus Writer"))}" />`
        // The fox-face background on the title is the editor's own branding; a
        // host logo *replaces* it. The two are drawn at the same left offset but
        // at different sizes and heights, so if both render the header shows two
        // foxes stacked in its corner.
        const titleClass = logo ? ' class="host-logo"' : ""
        const editable = !(
            this.editor.app.isOffline() || !this.editor.pathEditable
        )
        // The path/name line (green, with a bookmark icon) and the document
        // title are two separate elements. The path stays editable and keeps
        // the id used by the save logic; the title is a read-only heading
        // derived from the first body line.
        return `<div>
            <button id="toggle-header-menu" type="button"
                aria-label="${gettext("Open/close header menu")}"
                aria-expanded="${collapsed ? "false" : "true"}"
                title="${gettext("Open/close header menu")}">
                <i class="fa-solid fa-angle-double-${collapsed ? "down" : "up"}"></i>
            </button>
            <button id="toggle-mobile-menu" type="button" class="toggle-mobile-menu"
                aria-label="${gettext("Open/close menu")} (Alt-m)"
                aria-keyshortcuts="Alt+m"
                title="${gettext("Open/close menu")} (Alt-m)">
                <i class="fa-solid fa-bars" aria-hidden="true"></i>
            </button>
            ${closeTop}
            <div id="document-top">
                <div id="document-top-center">
                    ${logoHTML}
                    <div id="document-path-row"${collapsed ? ' class="fw-hide"' : ""}>
                        ${this.getFolderPickerButton()}
                        <span id="document-path"${titleClass}${editable ? ' contenteditable="true"' : ""}>${escapeText(this.getFolderPath())}</span>
                    </div>
                    <h1 id="document-heading"${collapsed ? ' class="fw-hide"' : ""}${editable ? ' contenteditable="true"' : ""} data-placeholder="${escapeText(gettext("Untitled"))}">${escapeText(this.getFileName())}</h1>
                    <nav id="header-navigation">
                        ${this.getHeaderNavHTML()}
                    </nav>
                </div>
                ${this.getParticipantListHTML()}
            </div>
        </div>`
    }

    /**
     * The single folder icon in front of the path (screen 46-editor).
     *
     * When the host offers a folder list it is a button that opens the
     * folder picker dialog; otherwise it is a plain icon and clicking the
     * row focuses the editable path, like the rest of the row.
     */
    getFolderPickerButton(): string {
        const api = this.editor.app.apiConnectors?.document
        if (!api?.getFolderList) {
            return '<i class="fa-solid fa-folder document-path-icon" aria-hidden="true"></i>'
        }
        return `<button id="select-folder" type="button" class="select-folder-button" title="${gettext("Select folder")}" aria-label="${gettext("Select folder")}">
            <i class="fa-solid fa-folder" aria-hidden="true"></i>
        </button>`
    }

    getParticipantListHTML(): string {
        const participants = (
            this.editor.mod.collab as {
                participants: {
                    id: number
                    username?: string
                    name?: string
                    avatar?: string
                }[]
            }
        ).participants
        if (participants.length > 1) {
            return `
                <div id="connected-collaborators">
                    ${participants
                        .map(participant => avatarTemplate({user: participant}))
                        .join("")}
                </div>
            `
        } else {
            return ""
        }
    }

    getHeaderNavHTML(): string {
        const model = this.editor.menu.headerbarModel as HeaderbarModel
        return model.content
            .map(
                menu => `
                <div class="header-menu">
                    <span class="header-nav-item${menu.disabled?.(this.editor) ? " fw-disabled" : ""}"
                          title="${typeof menu.tooltip === "function" ? menu.tooltip(this.editor) : menu.tooltip}"
                          aria-label="${typeof menu.tooltip === "function" ? menu.tooltip(this.editor) : menu.tooltip}"
                          role="menuitem"
                          aria-haspopup="true">
                        ${this.getAccessKeyHTML(menu.title as string, menu.keys?.slice(-1))}
                        <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
                    </span>
                    ${menu.open ? this.getMenuHTML(menu) : ""}
                </div>
            `
            )
            .join("")
    }

    getMenuHTML(menu: HeaderbarMenuItem): string {
        const title =
            typeof menu.title === "function"
                ? menu.title(this.editor)
                : menu.title
        return `<div class="fw-pulldown fw-left fw-open"
                     role="menu"
                     aria-label="${title}"
                     title="${title}">
            <ul>
                ${menu.content
                    .map(
                        menuItem => `
                        <li role="none">
                            ${this.getMenuItemHTML(menuItem)}
                        </li>`
                    )
                    .join("")}
            </ul>
        </div>`
    }

    getMenuItemHTML(menuItem: HeaderbarItem): string {
        let returnValue = ""
        switch (menuItem.type) {
            case "action":
            case "setting":
                returnValue = this.getActionMenuItemHTML(menuItem)
                break
            case "menu":
                returnValue = this.getMenuMenuItemHTML(menuItem)
                break
            case "separator":
                returnValue = "<hr>"
                break
            default:
                break
        }
        return returnValue
    }

    getActionMenuItemHTML(
        menuItem: HeaderbarActionItem | HeaderbarSettingItem
    ): string {
        return `<span class="fw-pulldown-item${
            menuItem.selected?.(this.editor) ? " fw-selected" : ""
        }${menuItem.disabled?.(this.editor) ? " fw-disabled" : ""}${
            menuItem === this.cursorMenuItem ? " fw-cursor" : ""
        }"
        role="menuitem"
        ${menuItem.disabled?.(this.editor) ? 'aria-disabled="true"' : ""}
        ${menuItem.selected?.(this.editor) ? 'aria-checked="true"' : ""}
        ${menuItem.tooltip ? (typeof menuItem.tooltip === "function" ? `title="${menuItem.tooltip(this.editor)}" aria-label="${menuItem.tooltip(this.editor)}"` : `title="${menuItem.tooltip}" aria-label="${menuItem.tooltip}"`) : ""}>
            ${menuItem.icon ? `<i class="fa-solid fa-${menuItem.icon}" aria-hidden="true"></i>` : ""}
            ${typeof menuItem.title === "function" ? menuItem.title(this.editor) : menuItem.title}
        </span>`
    }

    getMenuMenuItemHTML(menuItem: HeaderbarMenuItem): string {
        return `<span class="fw-pulldown-item${
            menuItem.selected?.(this.editor) ? " fw-selected" : ""
        }${menuItem.disabled?.(this.editor) ? " fw-disabled" : ""}${
            menuItem === this.cursorMenuItem ? " fw-cursor" : ""
        }" ${menuItem.tooltip ? `title="${menuItem.tooltip}" aria-label="${menuItem.tooltip}"` : ""}>
            ${menuItem.icon ? `<i class="fa-solid fa-${menuItem.icon}"></i>` : ""}
            ${typeof menuItem.title === "function" ? menuItem.title(this.editor) : menuItem.title}
            <span class="fw-icon-right"><i class="fa-solid fa-caret-right"></i></span>
        </span>
        ${menuItem.open ? this.getMenuHTML(menuItem) : ""}`
    }
}
