import {Dialog, escapeText, gettext} from "fwtoolkit"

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
        // The chain of folders from the root to the current path; each entry
        // gets a column, and the entry leading to the next column renders as
        // the light-green active row.
        const chain = this.pathChain(this.currentPath)
        const columns = chain.map((path, index) => ({
            path,
            selected: index < chain.length - 1 ? chain[index + 1] : null
        }))
        contentEl.innerHTML = `
            <div class="folder-picker-header">
                <button type="button" class="folder-picker-new" data-action="new-folder">
                    <i class="fa-solid fa-folder-plus"></i> ${gettext("New folder")}
                </button>
            </div>
            <div class="folder-picker-columns">
                ${columns
                    .map((column, index) =>
                        this.columnTemplate(
                            column.path,
                            column.selected,
                            index === 0
                        )
                    )
                    .join("")}
            </div>`
        this.bind(contentEl)
    }

    /** The folders leading from the root to the given path (inclusive). */
    pathChain(path: string): string[] {
        const chain = ["/"]
        const parts = path.split("/").filter(part => part)
        parts.forEach((part, index) => {
            chain.push("/" + parts.slice(0, index + 1).join("/") + "/")
        })
        return chain
    }

    /** A single column listing the children of the given path. */
    columnTemplate(
        path: string,
        selected: string | null,
        isFirst = false
    ): string {
        const folderName = (folder: string) =>
            folder
                .split("/")
                .filter(part => part)
                .pop() || folder
        const folders = this.childFolders(path)
        const documents = this.childDocuments(path)
        // The first column starts with a root row so the top-level folder
        // can be selected explicitly.
        const rootRow = isFirst
            ? `
                <button type="button" class="folder-picker-row folder-picker-row--folder folder-picker-row--root${
                    this.currentPath === "/" ? " folder-picker-row--active" : ""
                }" data-folder="/" aria-pressed="${
                    this.currentPath === "/" ? "true" : "false"
                }">
                    <i class="fa-solid fa-folder"></i>
                    <span class="folder-picker-row-name">${gettext("Root")}</span>
                    <i class="fa-solid fa-chevron-right folder-picker-row-chevron"></i>
                </button>`
            : ""
        const rows = [
            rootRow,
            ...folders.map(
                folder => `
                <button type="button" class="folder-picker-row folder-picker-row--folder${
                    folder === selected ? " folder-picker-row--active" : ""
                }" data-folder="${escapeText(folder)}" aria-pressed="${
                    folder === selected ? "true" : "false"
                }">
                    <i class="fa-solid fa-folder"></i>
                    <span class="folder-picker-row-name">${escapeText(folderName(folder))}</span>
                    <i class="fa-solid fa-chevron-right folder-picker-row-chevron"></i>
                </button>`
            ),
            ...documents.map(
                document => `
                <div class="folder-picker-row folder-picker-row--document">
                    <i class="fa-solid fa-file"></i>
                    <span class="folder-picker-row-name">${escapeText(document.title)}</span>
                </div>`
            )
        ]
        return `<div class="folder-picker-column">${
            rows.length
                ? rows.join("")
                : `<div class="folder-picker-empty">${gettext("This folder is empty")}</div>`
        }</div>`
    }

    /** Wire the dialog's buttons. */
    bind(contentEl: HTMLElement): void {
        // Re-render replaces the rows, so remember whether the user was
        // navigating with the keyboard and hand focus to the equivalent row.
        const hadFocus = contentEl.contains(document.activeElement)
        contentEl
            .querySelector<HTMLElement>(".folder-picker-new")
            ?.addEventListener("click", () => {
                this.createFolder()
            })
        contentEl
            .querySelectorAll<HTMLElement>(".folder-picker-row--folder")
            .forEach(row => {
                row.addEventListener("click", () => this.activateRow(row))
                row.addEventListener("keydown", event =>
                    this.onRowKeydown(event, row, contentEl)
                )
            })
        // Roving tabindex: only the active row (or the first row) sits in
        // the tab order; the arrow keys move between rows.
        const rows = Array.from(
            contentEl.querySelectorAll<HTMLElement>(".folder-picker-row")
        )
        const active =
            contentEl.querySelector<HTMLElement>(
                ".folder-picker-row--active"
            ) || rows[0]
        rows.forEach(row => {
            row.tabIndex = row === active ? 0 : -1
        })
        if (hadFocus && active) {
            active.focus()
        }
    }

    /** Select the row's folder, or unselect it when already selected. */
    activateRow(row: HTMLElement): void {
        const folder = row.dataset.folder || "/"
        if (folder === this.currentPath) {
            // Clicking the selected folder again unselects it: the
            // selection falls back to its parent folder.
            this.currentPath = this.parentPath(folder)
        } else {
            this.currentPath = folder
        }
        this.render()
    }

    /** Move focus to a row, keeping the roving tabindex in sync. */
    focusRow(row: HTMLElement | null | undefined): void {
        if (!row) {
            return
        }
        row.closest(".folder-picker-column")
            ?.querySelectorAll<HTMLElement>(".folder-picker-row")
            .forEach(other => {
                other.tabIndex = -1
            })
        row.tabIndex = 0
        row.focus()
    }

    /** Finder-style column navigation with the arrow keys. */
    onRowKeydown(
        event: KeyboardEvent,
        row: HTMLElement,
        contentEl: HTMLElement
    ): void {
        const column = row.closest(".folder-picker-column")
        if (!column) {
            return
        }
        const columns = Array.from(
            contentEl.querySelectorAll<HTMLElement>(".folder-picker-column")
        )
        const columnIndex = columns.indexOf(column as HTMLElement)
        const rows = Array.from(
            column.querySelectorAll<HTMLElement>(".folder-picker-row")
        )
        const rowIndex = rows.indexOf(row)
        const nextColumn = columns[columnIndex + 1]
        const previousColumn = columns[columnIndex - 1]
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault()
                this.focusRow(rows[rowIndex + 1] || rows[0])
                break
            case "ArrowUp":
                event.preventDefault()
                this.focusRow(rows[rowIndex - 1] || rows[rows.length - 1])
                break
            case "ArrowRight":
                if (!row.classList.contains("folder-picker-row--folder")) {
                    break
                }
                event.preventDefault()
                if (row.dataset.folder !== this.currentPath) {
                    // Select the folder; focus lands on its row again after
                    // the re-render.
                    this.activateRow(row)
                } else if (nextColumn) {
                    // Already selected: step into the next column.
                    this.focusRow(
                        nextColumn.querySelector(".folder-picker-row")
                    )
                }
                break
            case "ArrowLeft":
                event.preventDefault()
                this.focusRow(
                    previousColumn?.querySelector(
                        ".folder-picker-row--active"
                    ) || previousColumn?.querySelector(".folder-picker-row")
                )
                break
        }
    }

    /** The parent folder of the given path (the root parents to itself). */
    parentPath(path: string): string {
        const parts = path.split("/").filter(part => part)
        parts.pop()
        return parts.length ? "/" + parts.join("/") + "/" : "/"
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
            body: '<div id="folder-picker-content"></div>',
            buttons: [
                {
                    id: "folder-picker-confirm",
                    text: gettext("Confirm"),
                    classes: "fw-green fw-dialog-button-primary",
                    click: () => {
                        const path = this.currentPath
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
