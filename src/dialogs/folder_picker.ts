import {Dialog, MediaCardGrid, escapeText, gettext} from "fwtoolkit"

import type {Editor} from "../types.js"

interface FolderDocument {
    id: number
    title: string
    path: string
    is_owner?: boolean
    owner?: {id: number; name: string}
}

interface FolderListResponse {
    folders: string[]
    documents: FolderDocument[]
}

/**
 * The "Select folder" dialog.
 *
 * Folders are virtual: they are derived from the paths of the documents the
 * user can see. A folder without documents does not exist, so a folder
 * created here only comes into being once a document is moved into it.
 */
export class FolderPickerDialog {
    editor: Editor
    dialog: InstanceType<typeof Dialog> | false
    /** The path the user selected. */
    path: string
    /** The folders offered by the backend. */
    folders: string[]
    /** The documents offered by the backend. */
    documents: FolderDocument[]
    /** The path of the folder the cards are shown for. */
    currentPath: string

    constructor(editor: Editor) {
        this.editor = editor
        this.dialog = false
        this.path = editor.docInfo.path || "/"
        this.currentPath = "/"
        this.folders = []
        this.documents = []
    }

    init(): void {
        const api = this.editor.app.apiConnectors.document
        if (!api?.getFolderList) {
            return
        }
        api.getFolderList()
            .then(({json}) => {
                const response = json as FolderListResponse
                this.folders = response.folders || []
                this.documents = response.documents || []
                this.currentPath = this.path
                this.render()
            })
            .catch(() => {
                // The dialog stays closed if the folders cannot be loaded.
            })
    }

    /** The folders that are direct children of the given path. */
    childFolders(path: string): string[] {
        const prefix = path === "/" ? "/" : path
        return this.folders.filter(folder => {
            if (!folder.startsWith(prefix)) {
                return false
            }
            const rest = folder.slice(prefix.length)
            return rest.length > 0 && !rest.slice(0, -1).includes("/")
        })
    }

    /** The documents that live directly in the given path. */
    childDocuments(path: string): FolderDocument[] {
        return this.documents.filter(document => document.path === path)
    }

    /** The breadcrumb of the current path. */
    breadcrumb(): string[] {
        const parts = this.currentPath.split("/").filter(part => part)
        const crumbs = ["/"]
        parts.forEach(part => {
            crumbs.push(crumbs[crumbs.length - 1] + part + "/")
        })
        return crumbs
    }

    /** The folder name of the current path. */
    currentFolderName(): string {
        const parts = this.currentPath.split("/").filter(part => part)
        return parts.length ? parts[parts.length - 1] : "/"
    }

    /** Render the dialog content for the current path. */
    render(): void {
        const dialog = this.dialog as InstanceType<typeof Dialog>
        if (!dialog) {
            return
        }
        const contentEl = dialog.dialogEl.querySelector(
            "#folder-picker-content"
        ) as HTMLElement | null
        if (!contentEl) {
            return
        }
        const folders = this.childFolders(this.currentPath).map(path => ({
            id: path,
            title:
                path
                    .split("/")
                    .filter(part => part)
                    .pop() || path,
            image: null
        }))
        const documents = this.childDocuments(this.currentPath).map(
            document => ({
                id: String(document.id),
                title: document.title,
                metadata: [
                    {
                        label: gettext("Path"),
                        value: document.path
                    }
                ]
            })
        )
        const grid = new MediaCardGrid({
            id: "folder-picker-grid",
            label: gettext("Folders and documents"),
            items: [...folders, ...documents],
            emptyMessage: gettext("This folder is empty")
        })
        contentEl.innerHTML = `
            <div class="folder-picker-breadcrumb">
                ${this.breadcrumb()
                    .map(
                        (crumb, index) =>
                            `<button type="button" class="folder-picker-crumb" data-crumb="${escapeText(crumb)}">${escapeText(
                                index === 0 ? gettext("Root") : crumb
                            )}</button>`
                    )
                    .join('<span class="folder-picker-separator">/</span>')}
            </div>
            <div class="folder-picker-toolbar">
                <button type="button" class="fw-button fw-small folder-picker-new" data-action="new-folder">
                    <i class="fa-solid fa-folder-plus"></i> ${gettext("New folder")}
                </button>
                <button type="button" class="fw-button fw-small folder-picker-up" data-action="up"${this.currentPath === "/" ? " disabled" : ""}>
                    <i class="fa-solid fa-arrow-up"></i> ${gettext("Up")}
                </button>
            </div>
            <div id="folder-picker-cards"></div>`
        const cardsEl = contentEl.querySelector("#folder-picker-cards")
        if (cardsEl) {
            cardsEl.appendChild(grid.element)
        }
        this.bind(contentEl)
    }

    /** Wire the dialog's buttons. */
    bind(contentEl: HTMLElement): void {
        contentEl
            .querySelectorAll<HTMLElement>(".folder-picker-crumb")
            .forEach(button => {
                button.addEventListener("click", () => {
                    this.currentPath = button.dataset.crumb || "/"
                    this.render()
                })
            })
        contentEl
            .querySelector<HTMLElement>(".folder-picker-new")
            ?.addEventListener("click", () => {
                this.createFolder()
            })
        contentEl
            .querySelector<HTMLElement>(".folder-picker-up")
            ?.addEventListener("click", () => {
                this.goUp()
            })
        contentEl
            .querySelector<HTMLElement>("#folder-picker-cards")
            ?.addEventListener("click", event => {
                const target = event.target as Element
                const folder = target.closest<HTMLElement>(
                    "[data-card-action], .fw-media-card"
                )
                if (!folder) {
                    return
                }
                const cardId = folder.dataset.cardAction
                if (cardId && cardId.startsWith("/")) {
                    this.currentPath = cardId
                    this.render()
                    return
                }
                if (cardId) {
                    this.path = this.currentPath
                    ;(this.dialog as InstanceType<typeof Dialog>).close()
                    this.applyPath(this.path)
                }
            })
    }

    /**
     * Add a child folder under the current path and select it.
     *
     * The folder only comes into being once a document is moved into it.
     */
    addFolder(name: string): string {
        const trimmed = name.trim()
        if (!trimmed) {
            return ""
        }
        const base = this.currentPath === "/" ? "/" : this.currentPath
        const path = `${base}${trimmed}/`
        if (!this.folders.includes(path)) {
            this.folders = [...this.folders, path].sort()
        }
        this.currentPath = path
        this.render()
        return path
    }

    /** Ask for the name of a new folder and create it. */
    createFolder(): void {
        const name = window.prompt(gettext("Name of the new folder"))
        if (!name) {
            return
        }
        this.addFolder(name)
    }

    /** Go to the parent folder. */
    goUp(): void {
        if (this.currentPath === "/") {
            return
        }
        const parts = this.currentPath.split("/").filter(part => part)
        parts.pop()
        this.currentPath = parts.length ? "/" + parts.join("/") + "/" : "/"
        this.render()
    }

    /** Apply the selected path to the document. */
    applyPath(path: string): void {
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
        this.editor.currentView?.focus()
    }

    /** Open the dialog. */
    open(): void {
        const dialog = new Dialog({
            id: "select-folder-dialog",
            title: gettext("Select folder"),
            width: 720,
            height: 520,
            scroll: true,
            buttonsTop: true,
            body: '<div id="folder-picker-content"></div>',
            buttons: [
                {
                    id: "folder-picker-confirm",
                    text: gettext("Confirm"),
                    classes: "fw-green fw-dialog-button-primary",
                    click: () => {
                        const path = this.path
                        dialog.close()
                        this.applyPath(path)
                    }
                },
                {
                    type: "cancel"
                }
            ],
            onClose: () => this.editor.currentView?.focus()
        })
        this.dialog = dialog
        dialog.open()
        this.init()
    }
}
