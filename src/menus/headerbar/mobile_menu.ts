import {NavigationDrawer, escapeText, gettext} from "fwtoolkit"

import type {Editor} from "../../types.js"

/**
 * The mobile editor menu.
 *
 * On narrow viewports the header collapses to a burger button that opens a
 * full-screen overlay with two levels: the top-level menus of the header
 * model, and the items of the chosen menu.
 *
 * The data source is the header model, so the mobile menu can never drift
 * from the desktop menu.
 */
export class MobileMenu {
    editor: Editor
    drawer: InstanceType<typeof NavigationDrawer> | false
    /** The menu whose items are shown. `null` shows the top-level menus. */
    openMenuId: string | null

    constructor(editor: Editor) {
        this.editor = editor
        this.drawer = false
        this.openMenuId = null
    }

    /** The header model, which holds the menus and their items. */
    get model(): {
        content: {
            id: string
            title: string | ((editor: Editor) => string)
            type: string
            open: boolean
            content: {
                id?: string
                title: string | ((editor: Editor) => string)
                type: string
                disabled?: (editor: Editor) => boolean
                action?: (editor: Editor) => void
            }[]
        }[]
    } {
        return this.editor.menu.headerbarModel as never
    }

    /** The title of a menu item, resolved against the editor. */
    title(item: {title: string | ((editor: Editor) => string)}): string {
        return typeof item.title === "function"
            ? item.title(this.editor)
            : item.title
    }

    /** The title of the currently open menu, for the drawer header. */
    headerTitle(): string {
        if (!this.openMenuId) {
            return gettext("Menu")
        }
        const menu = this.model.content.find(
            item => item.id === this.openMenuId
        )
        return menu ? this.title(menu) : gettext("Menu")
    }

    /** Open the overlay, optionally directly on one of the top-level menus. */
    open(menuId: string | null = null): void {
        if (menuId !== null) {
            this.openMenuId = menuId
        }
        if (this.drawer) {
            this.render()
            this.drawer.open()
            this.focusFirstItem()
            return
        }
        const drawer = new NavigationDrawer({
            id: "editor-mobile-menu",
            header: gettext("Menu"),
            label: gettext("Menu"),
            fullScreen: true,
            modal: true,
            breakpoint: 500,
            closeOnBackdrop: false,
            initialFocus: ".fw-mobile-menu-item",
            onOpenChange: state => {
                if (!state.open) {
                    this.openMenuId = null
                }
            }
        })
        this.drawer = drawer
        drawer.element.addEventListener("click", event => this.onClick(event))
        drawer.contentElement.addEventListener("keydown", event =>
            this.onKeydown(event)
        )
        this.render()
        drawer.open()
        this.focusFirstItem()
    }

    /** Toggle the overlay. */
    toggle(): void {
        const drawer = this.drawer
        if (drawer && drawer.isOpen()) {
            this.close()
        } else {
            this.open()
        }
    }

    /** Close the overlay. */
    close(): void {
        if (this.drawer) {
            this.drawer.close()
        }
    }

    private focusFirstItem(): void {
        const drawer = this.drawer
        if (!drawer) {
            return
        }
        const first = drawer.contentElement.querySelector<HTMLElement>(
            ".fw-mobile-menu-item:not(:disabled)"
        )
        first?.focus()
    }

    private onKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && this.openMenuId) {
            event.preventDefault()
            event.stopPropagation()
            this.openMenuId = null
            this.render()
            this.focusFirstItem()
            return
        }
        const drawer = this.drawer
        if (!drawer) {
            return
        }
        const items = Array.from(
            drawer.contentElement.querySelectorAll<HTMLElement>(
                ".fw-mobile-menu-item:not(:disabled)"
            )
        )
        const currentIndex = items.indexOf(
            document.activeElement as HTMLElement
        )
        if (currentIndex === -1) {
            return
        }
        let nextIndex: number | undefined
        switch (event.key) {
            case "ArrowDown":
                nextIndex = (currentIndex + 1) % items.length
                break
            case "ArrowUp":
                nextIndex = (currentIndex - 1 + items.length) % items.length
                break
            case "Home":
                nextIndex = 0
                break
            case "End":
                nextIndex = items.length - 1
                break
            default:
                return
        }
        event.preventDefault()
        items[nextIndex]?.focus()
    }

    /** Render the current level. */
    render(): void {
        const drawer = this.drawer as InstanceType<typeof NavigationDrawer>
        if (!drawer) {
            return
        }
        const titleEl = drawer.element.querySelector(
            ".fw-navigation-drawer-title"
        )
        if (titleEl) {
            titleEl.textContent = this.headerTitle()
        }
        const backEl = drawer.element.querySelector(
            ".fw-navigation-drawer-back-button"
        )
        if (backEl) {
            ;(backEl as HTMLElement).hidden = !this.openMenuId
        }
        drawer.contentElement.innerHTML = this.openMenuId
            ? this.itemsHTML()
            : this.menusHTML()
    }

    /**
     * App-section links (Dokumente, Bibliografie, ...) shown above the
     * editor menus. Hosts provide them via the optional
     * `MOBILE_MENU_SECTIONS` setting ({title, href}[]); absent by default.
     */
    appSections(): {title: string; href: string}[] {
        const sections = (
            this.editor.app?.settings as
                | {MOBILE_MENU_SECTIONS?: {title: string; href: string}[]}
                | undefined
        )?.MOBILE_MENU_SECTIONS
        return Array.isArray(sections) ? sections : []
    }

    /** The list of the top-level menus. */
    menusHTML(): string {
        const sections = this.appSections()
        const sectionsHTML = sections.length
            ? `<ul class="fw-mobile-menu-list">
                ${sections
                    .map(
                        section =>
                            `<li><button type="button" class="fw-mobile-menu-item" data-section-href="${escapeText(section.href)}"><span>${escapeText(section.title)}</span></button></li>`
                    )
                    .join("")}
            </ul>`
            : ""
        const separatorHTML = sections.length
            ? `<li class="fw-mobile-menu-separator" role="separator"></li>`
            : ""
        return `${sectionsHTML}<ul class="fw-mobile-menu-list">
            ${separatorHTML}
            ${this.model.content
                .map(
                    menu => `<li>
                        <button type="button" class="fw-mobile-menu-item fw-mobile-menu-submenu" data-menu-id="${escapeText(menu.id)}">
                            <span>${escapeText(this.title(menu))}</span>
                            <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
                        </button>
                    </li>`
                )
                .join("")}
        </ul>`
    }

    /** The items of the open menu. */
    itemsHTML(): string {
        const menu = this.model.content.find(
            item => item.id === this.openMenuId
        )
        if (!menu) {
            return ""
        }
        return `<ul class="fw-mobile-menu-list">
            ${menu.content
                .map(item => {
                    if (item.type === "separator") {
                        return `<li class="fw-mobile-menu-separator" role="separator"></li>`
                    }
                    const disabled = item.disabled?.(this.editor)
                    const isSubmenu = item.type === "menu"
                    const label = isSubmenu ? gettext("More") : this.title(item)
                    return `<li>
                        <button type="button" class="fw-mobile-menu-item${
                            isSubmenu ? " fw-mobile-menu-submenu" : ""
                        }" data-menu-item-id="${escapeText(item.id || "")}" data-menu-item-type="${escapeText(item.type)}"${disabled ? " disabled" : ""}>
                            <span>${escapeText(label)}</span>
                            ${
                                isSubmenu
                                    ? '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>'
                                    : ""
                            }
                        </button>
                    </li>`
                })
                .join("")}
        </ul>`
    }

    /** Handle a click in the overlay. */
    onClick(event: Event): void {
        const target = event.target as Element | null
        if (!target) {
            return
        }
        const section = target.closest<HTMLElement>("[data-section-href]")
        if (section) {
            event.preventDefault()
            const href = section.dataset.sectionHref
            this.close()
            if (href) {
                this.editor.app.goTo(href)
            }
            return
        }
        const submenu = target.closest<HTMLElement>("[data-menu-id]")
        if (submenu) {
            event.preventDefault()
            this.openMenuId = submenu.dataset.menuId || null
            this.render()
            this.focusFirstItem()
            return
        }
        const item = target.closest<HTMLElement>("[data-menu-item-id]")
        if (item) {
            event.preventDefault()
            if (item.dataset.menuItemType === "menu") {
                this.openMenuId = item.dataset.menuItemId || null
                this.render()
                this.focusFirstItem()
                return
            }
            this.runItem(item.dataset.menuItemId || "")
            return
        }
        const back = target.closest<HTMLElement>(
            ".fw-navigation-drawer-back-button"
        )
        if (back) {
            event.preventDefault()
            this.openMenuId = null
            this.render()
            this.focusFirstItem()
        }
    }

    /**
     * Run a menu item.
     *
     * The desktop view's `executeMenuItem` is DOM-coupled for the "menu"
     * case, so the mobile menu dispatches over the model itself.
     */
    runItem(id: string): void {
        const menu = this.model.content.find(
            item => item.id === this.openMenuId
        )
        const item = menu?.content.find(entry => entry.id === id)
        if (!item || item.type === "separator" || item.type === "menu") {
            return
        }
        if (item.disabled?.(this.editor)) {
            return
        }
        item.action?.(this.editor)
        this.close()
    }
}
