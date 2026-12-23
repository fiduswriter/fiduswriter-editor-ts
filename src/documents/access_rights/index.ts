import {
    ContentMenu,
    Dialog,
    addAlert,
    enableDatePicker,
    ensureCSS,
    findTarget
} from "fwtoolkit"
import type {ContentMenuInit} from "fwtoolkit/content_menu"

import {AddContactDialog} from "../../contacts/add_dialog.js"
import type {EditorContactsApi, EditorDocumentApi} from "../../types.js"
import {
    contactRowTemplate,
    createShareTokenDialogTemplate,
    modeSwitchTemplate,
    peoplePanelTemplate,
    shareLinkPanelTemplate,
    shareTokenListTemplate,
    shareTokenRowTemplate
} from "./templates.js"
import type {AccessRightsRow} from "./templates.js"

ensureCSS(staticUrl("css/fwtoolkit/forms.css"))
ensureCSS(staticUrl("css/fwtoolkit/content_menu.css"))
ensureCSS(staticUrl("css/editor/access_rights_dialog.css"))

interface Contact {
    id: number | string
    type: string
    name: string
    username?: string
    avatar?: string
}

interface AccessRightHolder {
    id: number
    type: string
}

interface AccessRight {
    document_id?: number
    holder: AccessRightHolder
    rights: string
}

interface Collaborator {
    holder: Contact
    rights: string
    count: number
}

interface ShareToken {
    id: number
    share_url: string
    expires_at?: string
    note?: string
    rights: string
}

interface AccessRightsTabOptions {
    documentIds: number[]
    contacts: Contact[]
    newContactCall: (contactData: Contact) => void
    e2ee: boolean
    documentPassword?: string
    onShareSuccess?: (accessRights: AccessRight[]) => void
    settings: Record<string, unknown>
    container?: HTMLElement | null
    documentApi: EditorDocumentApi
    contactsApi: EditorContactsApi
    isOwner?: boolean
}

interface AccessRightMenuItem {
    type?: "header" | "action" | "separator"
    title: string
    tooltip?: string
    icon?: string
    right?: string
    action?: () => void
    selected?: boolean
}

/** Localized label per access right (menu items and row tooltips). */
const rightsLabels = (): Record<string, string> => ({
    write: gettext("Write"),
    "write-tracked": gettext("Write tracked"),
    comment: gettext("Comment"),
    read: gettext("Read"),
    review: gettext("Review"),
    "read-without-comments": gettext("Read only (no comments)"),
    "review-tracked": gettext("Review tracked")
})

/**
 * Build the collaborators list from raw access rights and document IDs.
 */
function getCollaborators(
    accessRights: AccessRight[],
    documentIds: number[]
): Collaborator[] {
    const docCollabs: Record<string, Collaborator> = {}
    accessRights.forEach(ar => {
        if (!ar.document_id || !documentIds.includes(ar.document_id)) {
            return
        }
        const holderIdent = ar.holder.type + ar.holder.id
        if (docCollabs[holderIdent]) {
            if (docCollabs[holderIdent].rights != ar.rights) {
                docCollabs[holderIdent].rights = "read"
            }
            docCollabs[holderIdent].count += 1
        } else {
            docCollabs[holderIdent] = Object.assign({}, ar, {
                holder: {id: ar.holder.id, type: ar.holder.type},
                count: 1
            }) as unknown as Collaborator
        }
    })
    return Object.values(docCollabs).filter(
        col => col.count === documentIds.length
    )
}

/**
 * Collect access rights from the unified contact list inside a container:
 * checked rows submit their rights, rows that had access rights before but
 * are now unchecked submit them as deleted.
 */
function collectAccessRights(container: HTMLElement): AccessRight[] {
    const accessRights: AccessRight[] = []
    container
        .querySelectorAll("#share-contact .fw-collaborator-tr")
        .forEach(el => {
            const htmlEl = el as HTMLElement
            const checkbox =
                htmlEl.querySelector<HTMLInputElement>(".fw-ar-check")
            const holder = {
                id: Number.parseInt(htmlEl.dataset.id || "0"),
                type: htmlEl.dataset.type || ""
            }
            if (checkbox?.checked) {
                accessRights.push({
                    holder,
                    rights: htmlEl.dataset.rights || "read"
                })
            } else if (htmlEl.dataset.wasCollaborator === "true") {
                accessRights.push({holder, rights: "delete"})
            }
        })
    return accessRights
}

/**
 * Reusable access-rights tab / panel.
 *
 * Can be embedded inside another dialog (e.g. the Document Settings dialog)
 * or wrapped in its own Dialog via DocumentAccessRightsDialog.
 *
 * Design 5 (screens 16/17): the panel has two modes — "Access Rights"
 * (unified contacts list with per-contact rights) and "Share link" — switched
 * through a segmented icon switch instead of a text tab bar.
 */
export class AccessRightsTab {
    documentIds: number[]
    contacts: Contact[]
    newContactCall: (contactData: Contact) => void
    singleDocumentId: number | null
    e2ee: boolean
    documentPassword: string
    onShareSuccess?: (accessRights: AccessRight[]) => void
    settings: Record<string, unknown>
    container: HTMLElement | null
    accessRights: AccessRight[]
    /** Whether the "Share link" mode is available (owners, single document). */
    canShareLink: boolean
    mode: "people" | "sharelink"
    /** 0: collaborators first, 1: A–Z, 2: Z–A */
    sortMode: 0 | 1 | 2
    documentApi: EditorDocumentApi
    contactsApi: EditorContactsApi
    isOwner: boolean
    private switchTip: HTMLElement | null = null

    constructor({
        documentIds,
        contacts,
        newContactCall,
        e2ee,
        documentPassword = "",
        onShareSuccess,
        settings,
        container = null,
        documentApi,
        contactsApi,
        isOwner = false
    }: AccessRightsTabOptions) {
        this.documentIds = documentIds
        this.contacts = contacts
        this.newContactCall = newContactCall
        this.singleDocumentId = documentIds.length === 1 ? documentIds[0] : null
        this.e2ee = e2ee
        this.documentPassword = documentPassword
        this.onShareSuccess = onShareSuccess
        this.settings = settings
        this.container = container || null
        this.isOwner = isOwner
        this.accessRights = []
        this.canShareLink = isOwner && this.singleDocumentId !== null
        this.mode = "people"
        this.sortMode = 0
        this.documentApi = documentApi
        this.contactsApi = contactsApi
    }

    load(): Promise<void> {
        return this.documentApi
            .getAccessRights({
                document_ids: this.documentIds
            })
            .catch(error => {
                addAlert("error", gettext("Cannot load document access data."))
                throw error
            })
            .then(({json}: {json: unknown}) => {
                const data = json as {access_rights: AccessRight[]}
                this.accessRights = data.access_rights
            })
    }

    /**
     * Unified rows: every contact, plus collaborators that are no longer in
     * the contacts list (so their access can still be managed/revoked).
     */
    getRows(): AccessRightsRow[] {
        const collaborators = getCollaborators(
            this.accessRights,
            this.documentIds
        )
        const rows: AccessRightsRow[] = this.contacts.map(contact => {
            const collaborator = collaborators.find(
                col =>
                    col.holder.type === contact.type &&
                    col.holder.id === contact.id
            )
            return {
                ...contact,
                rights: collaborator ? collaborator.rights : "read",
                shared: !!collaborator,
                wasCollaborator: !!collaborator
            }
        })
        collaborators.forEach(collaborator => {
            const known = rows.some(
                row =>
                    row.type === collaborator.holder.type &&
                    row.id === collaborator.holder.id
            )
            if (known) {
                return
            }
            const source = this.accessRights.find(
                ar =>
                    ar.holder.type === collaborator.holder.type &&
                    ar.holder.id === collaborator.holder.id
            )
            const holder = (source?.holder ?? {}) as Contact
            rows.push({
                id: collaborator.holder.id,
                type: collaborator.holder.type,
                name: holder.name || "",
                username: holder.username || "",
                avatar: holder.avatar,
                rights: collaborator.rights,
                shared: true,
                wasCollaborator: true
            })
        })
        return rows
    }

    render(): string {
        const labels = rightsLabels()
        const rows = this.getRows().map(row => ({
            ...row,
            rightLabel: labels[row.rights] || row.rights
        }))
        const addContactLabel =
            (this.settings?.REGISTRATION_OPEN as boolean | undefined) ||
            (this.settings?.SOCIALACCOUNT_OPEN as boolean | undefined)
                ? gettext("Add contact or invite new user")
                : gettext("Add contact")

        const e2eeWarningBanner = this.e2ee
            ? `<div class="e2ee-access-rights-warning">
                <strong><i class="fa-solid fa-lock"></i> ${gettext("End-to-end encrypted document")}</strong>
                <p>${gettext("This document is end-to-end encrypted. Collaborators without a personal passphrase will need the document password shared with them through a secure channel outside of Fidus Writer. Do not send the password through the document chat.")}</p>
            </div>`
            : ""

        const html = `<div class="fw-access-rights">
            ${e2eeWarningBanner}
            ${this.canShareLink ? modeSwitchTemplate() : ""}
            <div class="fw-ar-panel" id="ar-panel-people" role="tabpanel"${this.canShareLink ? ' aria-labelledby="ar-mode-people"' : ""}>
                ${peoplePanelTemplate({
                    rowsHtml: rows.map(row => contactRowTemplate(row)).join(""),
                    addContactLabel
                })}
            </div>
            ${
                this.canShareLink
                    ? `<div class="fw-ar-panel" id="ar-panel-sharelink" role="tabpanel" aria-labelledby="ar-mode-sharelink" hidden>${shareLinkPanelTemplate()}</div>`
                    : ""
            }
        </div>`

        if (this.container) {
            this.container.innerHTML = html
        }
        return html
    }

    bindEvents(): void {
        const container = this.container
        if (!container) {
            return
        }

        container.addEventListener("click", event => {
            const el: {target?: Element | null} = {}
            switch (true) {
                case findTarget(event, ".fw-ar-mode-btn", el):
                    this.showMode(
                        (el.target as HTMLElement).dataset.mode as
                            "people" | "sharelink"
                    )
                    break
                case findTarget(event, "#ar-show-sharelink", el):
                    this.showMode("sharelink")
                    break
                case findTarget(event, "#create-share-token-btn", el):
                    this.openCreateShareTokenDialog()
                    break
                case findTarget(event, ".copy-share-token-btn", el): {
                    const url = (
                        (el.target as HTMLElement).closest(
                            ".copy-share-token-btn"
                        ) as HTMLElement | null
                    )?.dataset.url
                    if (url) {
                        navigator.clipboard.writeText(url).then(
                            () =>
                                addAlert(
                                    "success",
                                    gettext("Link copied to clipboard.")
                                ),
                            () =>
                                addAlert(
                                    "error",
                                    gettext("Could not copy link.")
                                )
                        )
                    }
                    break
                }
                case findTarget(event, ".revoke-share-token-btn", el): {
                    const btn = (el.target as HTMLElement).closest(
                        ".revoke-share-token-btn"
                    ) as HTMLElement
                    const tokenId = Number.parseInt(btn.dataset.tokenId || "0")
                    const rowEl = btn.closest(".share-token-row")
                    if (rowEl) {
                        this.revokeShareToken(tokenId, rowEl as HTMLElement)
                    }
                    break
                }
                case findTarget(event, ".fw-add-button", el): {
                    const dialog = new AddContactDialog(
                        this.settings,
                        this.contactsApi
                    )
                    dialog.init().then(contactsData => {
                        const labels = rightsLabels()
                        ;(contactsData as Contact[]).forEach(contactData => {
                            if (contactData.id) {
                                const list =
                                    this.container?.querySelector(
                                        "#share-contact"
                                    )
                                list?.insertAdjacentHTML(
                                    "beforeend",
                                    contactRowTemplate({
                                        ...contactData,
                                        rights: "read",
                                        shared: true,
                                        wasCollaborator: true,
                                        rightLabel: labels.read
                                    })
                                )
                                this.newContactCall(contactData)
                            }
                        })
                    })
                    break
                }
                case findTarget(event, ".fw-ar-sort-btn", el):
                    this.sortMode =
                        this.sortMode === 2
                            ? 0
                            : ((this.sortMode + 1) as 0 | 1 | 2)
                    this.sortRowElements()
                    break
                case findTarget(event, ".edit-right-wrapper", el): {
                    const colRow = (el.target as HTMLElement).closest(
                        ".fw-collaborator-tr"
                    ) as HTMLElement
                    const currentRight = colRow.dataset.rights || "read"
                    const menu = this.getDropdownMenu(currentRight, newRight =>
                        this.updateRowRight(colRow, newRight)
                    )
                    const contentMenu = new ContentMenu({
                        menu: menu as ContentMenuInit,
                        menuPos: {
                            X: (event as MouseEvent).pageX,
                            Y: (event as MouseEvent).pageY
                        },
                        width: 311,
                        classes: "fw-ar-rights-menu"
                    })
                    contentMenu.open()
                    break
                }
                default:
                    break
            }
        })

        // Checkboxes share/unshare a contact; the rights button appears on
        // shared rows only.
        container.addEventListener("change", event => {
            const input = event.target as HTMLInputElement
            if (!input.classList?.contains("fw-ar-check")) {
                return
            }
            const row = input.closest(".fw-collaborator-tr") as HTMLElement
            if (!row) {
                return
            }
            const rightBtn = row.querySelector(
                ".fw-ar-right-btn"
            ) as HTMLElement | null
            if (input.checked) {
                if (!row.dataset.rights || row.dataset.rights === "delete") {
                    row.dataset.rights = row.dataset.prevRights || "read"
                }
                row.dataset.shared = "true"
                if (rightBtn) {
                    rightBtn.hidden = false
                    this.updateRowRight(row, row.dataset.rights)
                }
            } else {
                if (row.dataset.rights && row.dataset.rights !== "delete") {
                    row.dataset.prevRights = row.dataset.rights
                }
                row.dataset.shared = "false"
                if (rightBtn) {
                    rightBtn.hidden = true
                }
            }
        })

        // Dark tooltip naming the mode of the focused/hovered switch segment.
        container.addEventListener("mouseover", event => {
            const btn = (event.target as Element).closest(".fw-ar-mode-btn")
            if (btn) {
                this.showSwitchTip(btn as HTMLElement)
            }
        })
        container.addEventListener("mouseout", event => {
            if ((event.target as Element).closest(".fw-ar-mode-btn")) {
                this.hideSwitchTip()
            }
        })
        container.addEventListener("focusin", event => {
            const btn = (event.target as Element).closest(".fw-ar-mode-btn")
            if (btn) {
                this.showSwitchTip(btn as HTMLElement)
            }
        })
        container.addEventListener("focusout", event => {
            if ((event.target as Element).closest(".fw-ar-mode-btn")) {
                this.hideSwitchTip()
            }
        })
    }

    /** Show one of the two panels ("people" or "sharelink"). */
    showMode(mode: "people" | "sharelink"): void {
        this.mode = mode
        this.hideSwitchTip()
        const container = this.container
        if (!container) {
            return
        }
        container.querySelectorAll(".fw-ar-mode-btn").forEach(btn => {
            const buttonEl = btn as HTMLElement
            const active = buttonEl.dataset.mode === mode
            buttonEl.classList.toggle("fw-ar-mode-active", active)
            buttonEl.setAttribute("aria-selected", String(active))
        })
        const peoplePanel = container.querySelector(
            "#ar-panel-people"
        ) as HTMLElement | null
        const sharelinkPanel = container.querySelector(
            "#ar-panel-sharelink"
        ) as HTMLElement | null
        if (peoplePanel) {
            peoplePanel.hidden = mode !== "people"
        }
        if (sharelinkPanel) {
            sharelinkPanel.hidden = mode !== "sharelink"
            if (mode === "sharelink" && this.singleDocumentId) {
                this.loadShareTokens()
            }
        }
    }

    /** Re-order the row elements of the unified list per `sortMode`. */
    sortRowElements(): void {
        const list = this.container?.querySelector("#share-contact")
        if (!list) {
            return
        }
        const rows = Array.from(
            list.querySelectorAll(".fw-collaborator-tr")
        ) as HTMLElement[]
        const collator = new Intl.Collator(undefined, {sensitivity: "base"})
        const nameOf = (row: HTMLElement) => row.dataset.sortName || ""
        const sorted = [...rows]
        if (this.sortMode === 0) {
            sorted.sort((a, b) => {
                const sharedDiff =
                    (b.dataset.shared === "true" ? 1 : 0) -
                    (a.dataset.shared === "true" ? 1 : 0)
                return sharedDiff !== 0
                    ? sharedDiff
                    : collator.compare(nameOf(a), nameOf(b))
            })
        } else {
            sorted.sort((a, b) =>
                this.sortMode === 1
                    ? collator.compare(nameOf(a), nameOf(b))
                    : collator.compare(nameOf(b), nameOf(a))
            )
        }
        sorted.forEach(row => list.appendChild(row))
    }

    /** Sync a row's rights: data attribute, icon and button tooltip. */
    updateRowRight(rowEl: HTMLElement, newRight: string): void {
        rowEl.dataset.rights = newRight
        const icon = rowEl.querySelector(".fw-icon-access-right")
        icon?.setAttribute(
            "class",
            `fw-icon-access-right icon-access-${newRight}`
        )
        const button = rowEl.querySelector(".fw-ar-right-btn")
        const label = rightsLabels()[newRight] || newRight
        if (button) {
            button.setAttribute("title", label)
            button.setAttribute("aria-label", label)
        }
    }

    private showSwitchTip(buttonEl: HTMLElement): void {
        const label =
            buttonEl.dataset.mode === "people"
                ? gettext("Access Rights")
                : gettext("Share link")
        this.hideSwitchTip()
        const tip = document.createElement("div")
        tip.className = "fw-ar-switch-tooltip"
        tip.setAttribute("role", "tooltip")
        tip.textContent = label
        document.body.appendChild(tip)
        const rect = buttonEl.getBoundingClientRect()
        const left = Math.max(
            8,
            Math.min(
                window.innerWidth - (tip.offsetWidth || 0) - 8,
                rect.left + rect.width / 2 - (tip.offsetWidth || 0) / 2
            )
        )
        tip.style.left = `${left}px`
        tip.style.top = `${rect.bottom + 16}px`
        this.switchTip = tip
    }

    private hideSwitchTip(): void {
        if (this.switchTip) {
            this.switchTip.remove()
            this.switchTip = null
        }
    }

    getDropdownMenu(
        currentRight: string,
        onChange: (newRight: string) => void
    ): {content: AccessRightMenuItem[]} {
        const E2EE_ALLOWED_RIGHTS = ["write", "read-without-comments", "read"]

        const allItems: AccessRightMenuItem[] = [
            {
                type: "header",
                title: gettext("Basic"),
                tooltip: gettext("Basic access rights")
            },
            {
                type: "action",
                title: gettext("Write"),
                icon: "pencil",
                tooltip: gettext("Write"),
                right: "write",
                action: () => onChange("write"),
                selected: currentRight === "write"
            },
            {
                type: "action",
                title: gettext("Write tracked"),
                icon: "pencil",
                tooltip: gettext("Write with changes tracked"),
                right: "write-tracked",
                action: () => onChange("write-tracked"),
                selected: currentRight === "write-tracked"
            },
            {
                type: "action",
                title: gettext("Comment"),
                icon: "comment",
                tooltip: gettext("Comment only"),
                right: "comment",
                action: () => onChange("comment"),
                selected: currentRight === "comment"
            },
            {
                type: "action",
                title: gettext("Read"),
                icon: "eye",
                tooltip: gettext("Read"),
                right: "read",
                action: () => onChange("read"),
                selected: currentRight === "read"
            },
            {
                type: "header",
                title: gettext("Review"),
                tooltip: gettext("Access rights used within document review")
            },
            {
                type: "action",
                title: gettext("Read only (no comments)"),
                icon: "eye",
                tooltip: gettext(
                    "Read document but not see comments and chats of others"
                ),
                right: "read-without-comments",
                action: () => onChange("read-without-comments"),
                selected: currentRight === "read-without-comments"
            },
            {
                type: "action",
                title: gettext("Review"),
                icon: "comment",
                tooltip: gettext(
                    "Comment, but not see comments and chats of others"
                ),
                right: "review",
                action: () => onChange("review"),
                selected: currentRight === "review"
            },
            {
                type: "action",
                title: gettext("Review tracked"),
                icon: "pencil",
                tooltip: gettext(
                    "Write with tracked changes, but not see comments and chats of others"
                ),
                right: "review-tracked",
                action: () => onChange("review-tracked"),
                selected: currentRight === "review-tracked"
            }
        ]

        const content = this.e2ee
            ? allItems.filter(item => {
                  if (item.type === "header") {
                      return true
                  }
                  return item.right && E2EE_ALLOWED_RIGHTS.includes(item.right)
              })
            : allItems

        const filteredContent = content.filter((item, index) => {
            if (item.type === "header") {
                const nextItems = content.slice(index + 1)
                const nextAction = nextItems.find(i => i.type === "action")
                const nextHeader = nextItems.findIndex(i => i.type === "header")
                if (!nextAction) {
                    return false
                }
                if (
                    nextHeader >= 0 &&
                    nextHeader < nextItems.indexOf(nextAction)
                ) {
                    return false
                }
            }
            return true
        })

        return {content: filteredContent}
    }

    loadShareTokens(): void {
        const listEl = this.container?.querySelector("#share-token-list")
        if (!listEl) {
            return
        }
        listEl.innerHTML = `<p class="fw-ar-loading">${gettext("Loading…")}</p>`
        this.documentApi
            .listShareTokens(this.singleDocumentId as number)
            .then(({json}: {json: unknown}) => {
                const data = json as {tokens: ShareToken[]}
                listEl.innerHTML = shareTokenListTemplate({
                    tokens: data.tokens
                })
            })
            .catch(() => {
                listEl.innerHTML = `<p class="fw-ar-error">${gettext("Could not load share links.")}</p>`
            })
    }

    openCreateShareTokenDialog(): void {
        const createDialog = new Dialog({
            title: gettext("Create share link"),
            id: "create-share-token-dialog",
            width: 860,
            body: createShareTokenDialogTemplate(
                this.e2ee,
                this.documentPassword
            ),
            buttons: [
                {
                    text: gettext("Create"),
                    classes: "fw-dark",
                    click: () => {
                        const rights = (
                            createDialog.dialogEl.querySelector(
                                "#share-token-rights"
                            ) as HTMLSelectElement
                        ).value
                        const expiresRaw = (
                            createDialog.dialogEl.querySelector(
                                "#share-token-expires"
                            ) as HTMLInputElement
                        ).value
                        const note = (
                            createDialog.dialogEl.querySelector(
                                "#share-token-note"
                            ) as HTMLInputElement
                        ).value.trim()
                        this.documentApi
                            .createShareToken({
                                document_id: this.singleDocumentId,
                                rights,
                                expires_at: expiresRaw || "",
                                note
                            } as Record<string, unknown>)
                            .then(({json}: {json: unknown}) => {
                                const data = json as ShareToken
                                let shareUrl = data.share_url
                                if (this.e2ee) {
                                    const passwordInput =
                                        createDialog.dialogEl.querySelector(
                                            "#share-token-password"
                                        ) as HTMLInputElement | null
                                    const password = passwordInput
                                        ? passwordInput.value.trim()
                                        : ""
                                    if (password) {
                                        shareUrl = `${shareUrl}#?password=${encodeURIComponent(password)}`
                                    }
                                }
                                data.share_url = shareUrl
                                const listEl =
                                    this.container?.querySelector(
                                        "#share-token-list"
                                    )
                                const placeholder =
                                    listEl?.querySelector(".fw-ar-no-tokens")
                                if (placeholder) {
                                    placeholder.remove()
                                }
                                listEl?.insertAdjacentHTML(
                                    "beforeend",
                                    shareTokenRowTemplate({token: data})
                                )
                                addAlert(
                                    "success",
                                    gettext("Share link created.")
                                )
                            })
                            .catch(() =>
                                addAlert(
                                    "error",
                                    gettext("Could not create share link.")
                                )
                            )
                        createDialog.close()
                    }
                },
                {type: "cancel"}
            ]
        })
        createDialog.open()
        const expiresInput = createDialog.dialogEl.querySelector(
            "#share-token-expires"
        ) as HTMLInputElement
        enableDatePicker(expiresInput, true)
    }

    revokeShareToken(tokenId: number, rowEl: HTMLElement): void {
        this.documentApi
            .revokeShareToken(tokenId)
            .then(({json}: {json: unknown}) => {
                const data = json as {success: boolean}
                if (data.success) {
                    rowEl.remove()
                    const listEl =
                        this.container?.querySelector("#share-token-list")
                    if (!listEl?.querySelector(".share-token-row")) {
                        if (listEl) {
                            listEl.innerHTML = shareTokenListTemplate({
                                tokens: []
                            })
                        }
                    }
                    addAlert("success", gettext("Share link revoked."))
                } else {
                    addAlert("error", gettext("Could not revoke share link."))
                }
            })
            .catch(() =>
                addAlert("error", gettext("Could not revoke share link."))
            )
    }

    submit(): Promise<void> {
        const accessRights = collectAccessRights(this.container!)
        return this.documentApi
            .saveAccessRights({
                document_ids: this.documentIds,
                access_rights: accessRights
            })
            .then(() => {
                addAlert("success", gettext("Access rights have been saved"))
                if (this.onShareSuccess) {
                    this.onShareSuccess(accessRights)
                }
            })
            .catch(error => {
                addAlert("error", gettext("Access rights could not be saved"))
                throw error
            })
    }
}

/**
 * Standalone dialog wrapper around AccessRightsTab.
 * Supports both single-document and bulk-document editing.
 */
export class DocumentAccessRightsDialog {
    documentIds: number[]
    contacts: Contact[]
    newContactCall: (contactData: Contact) => void
    e2ee: boolean
    documentPassword: string
    onShareSuccess?: (accessRights: AccessRight[]) => void
    settings: Record<string, unknown>
    isOwner: boolean
    contactsApi: EditorContactsApi
    documentApi: EditorDocumentApi
    tab!: AccessRightsTab
    dialog!: Dialog

    constructor(
        documentIds: number[],
        contacts: Contact[],
        newContactCall: (contactData: Contact) => void,
        e2ee: boolean,
        documentPassword = "",
        onShareSuccess?: (accessRights: AccessRight[]) => void,
        settings: Record<string, unknown> = {},
        isOwner = false,
        contactsApi?: EditorContactsApi,
        documentApi?: EditorDocumentApi
    ) {
        this.documentIds = documentIds
        this.contacts = contacts
        this.newContactCall = newContactCall
        this.e2ee = e2ee
        this.documentPassword = documentPassword
        this.onShareSuccess = onShareSuccess
        this.settings = settings
        this.isOwner = isOwner
        this.contactsApi = contactsApi as EditorContactsApi
        this.documentApi = documentApi as EditorDocumentApi
    }

    init(): void {
        this.tab = new AccessRightsTab({
            documentIds: this.documentIds,
            contacts: this.contacts,
            newContactCall: this.newContactCall,
            e2ee: this.e2ee,
            documentPassword: this.documentPassword,
            onShareSuccess: this.onShareSuccess,
            settings: this.settings,
            documentApi: this.documentApi,
            contactsApi: this.contactsApi,
            isOwner: this.isOwner
        })
        this.tab.load().then(() => this.createDialog())
    }

    createDialog(): void {
        const html = this.tab.render()

        this.dialog = new Dialog({
            title: gettext("Share your document with others"),
            id: "access-rights-dialog",
            width: 690,
            height: 480,
            body: html,
            buttonsTop: true,
            buttons: [
                {
                    text: gettext("Submit"),
                    id: "access-rights-submit",
                    classes: "fw-green fw-dialog-button-primary",
                    click: () => {
                        this.tab
                            .submit()
                            .then(() => this.dialog.close())
                            .catch(() => false)
                    }
                },
                {
                    type: "cancel" as const
                }
            ]
        })
        this.dialog.open()

        // Set the container so events/bindings work on the dialog element
        this.tab.container = this.dialog.dialogEl
        this.tab.bindEvents()
    }
}
