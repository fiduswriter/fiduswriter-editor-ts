/**
 * Shared types used across the @fiduswriter/editor package.
 *
 * These types describe the public shape of the Editor instance and the
 * auxiliary objects attached to it. They are intentionally permissive for
 * module-specific sub-objects (`mod.*`) while the individual modules are
 * being converted to TypeScript.
 */

import type {Node, Schema} from "prosemirror-model"
import type {Plugin, Transaction} from "prosemirror-state"
import type {EditorView} from "prosemirror-view"
// @fiduswriter/frontend types have been inlined — no runtime dependency
import type {
    BibDB,
    BibDBEntries,
    BibDBEntry,
    CommentData,
    CSL,
    ImageDB,
    ImageDBEntries
} from "@fiduswriter/document"
import type {ImageApi, ImagePicker} from "@fiduswriter/image-manager"
import type {PollingOptions} from "./no_collab_save/scheduling.js"

export type {
    BibDB,
    BibDBEntries,
    BibDBEntry,
    CommentData,
    CSL,
    ImageDB,
    ImageDBEntries
}

/** Image database interface used by the editor (document and user DBs). */
export interface EditorImageDB extends ImageDB {
    saveImage(imageData: Record<string, unknown>): Promise<number>
    setImage(id: number, imageData: Record<string, unknown>): void
}

/** Bibliography database interface used by the editor. */
export interface EditorBibDB {
    db: Record<string, BibDBEntry>
}

/** API connector for document-level operations used by the editor. */
export interface EditorDocumentApi {
    createDocument(
        data: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    getWebSocketBase(data: {
        id: number
        token?: string
    }): Promise<{json: unknown; status: number}>
    getDocumentStyles(data: {
        id: number
        token?: string
    }): Promise<{json: unknown; status: number}>
    getDocumentData(data: {
        id: number | string
        token?: string
        v?: number
    }): Promise<{json: unknown; status: number}>
    /**
     * Optional cheap version probe used by the direct-save mode to detect
     * changes by other users without downloading the whole document. Hosts
     * with a versioned backend (etag, document version, …) should provide
     * this; when it is missing or does not return a numeric version, the
     * editor falls back to fetching the full document.
     */
    getDocumentVersion?(data: {
        id: number | string
        token?: string
    }): Promise<{json: unknown; status: number}>
    saveDocument(
        data: Record<string, unknown>,
        options?: {keepalive?: boolean}
    ): Promise<{json: unknown; status: number}>
    commentNotify(data: Record<string, unknown>): Promise<unknown>
    requestAccess(data: {
        document_id: number
        rights: string
    }): Promise<{json: unknown; status: number}>
    validateShareToken(token: string): Promise<{json: unknown; status: number}>
    listShareTokens(
        document_id: number
    ): Promise<{json: unknown; status: number}>
    createShareToken(
        data: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    revokeShareToken(token_id: number): Promise<{json: unknown; status: number}>
    getAccessRights(data: {
        document_ids: number[]
    }): Promise<{json: unknown; status: number}>
    saveAccessRights(data: {
        document_ids: number[]
        access_rights: unknown[]
    }): Promise<unknown>
    saveE2EEImage(
        data: Record<string, unknown>,
        files?: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    deleteE2EEImage(data: {doc_id: number; image_id: number}): Promise<unknown>
    uploadRevision(
        data: {note: string; document_id: number},
        files: Record<string, unknown>
    ): Promise<unknown>
    getTemplateForDoc(
        id: number | string,
        token: string | false
    ): Promise<{json: unknown; status: number}>
    /**
     * The folders and documents the user can place a document in.
     *
     * Optional: hosts without a backend that stores folder paths (the static
     * editor, the desktop application) keep the inline-editable path field.
     */
    getFolderList?(): Promise<{json: unknown; status: number}>
}

/** API connector for contact operations used by the editor. */
export interface EditorContactsApi {
    add(data: {user_string: string}): Promise<{json: unknown; status: number}>
}

/** API connector for sending user feedback, where the host provides one. */
export interface EditorFeedbackApi {
    send(data: {message: string}): Promise<unknown>
}

/** API connector for document import/copy operations used by the editor. */
export interface EditorDocumentImportApi {
    createDoc(
        data: Record<string, unknown>,
        files?: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    saveImage(
        data: Record<string, unknown>,
        files: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    saveE2EEImage(
        data: Record<string, unknown>,
        files: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
    saveDocument(
        data: Record<string, unknown>
    ): Promise<{json: unknown; status: number}>
}

/**
 * An extra entry a host adds to one of the editor's menus.
 *
 * Hosts without a Fidus Writer backend have document-level actions that the
 * editor cannot know about — Open, Save as, New — because in a standalone or
 * embedded editor the document lifecycle belongs to the host. Rather than have
 * the host bolt a separate toolbar onto the page, it can pass these and they
 * appear inside the editor's own menu. Hosts with a backend use the same shape
 * to extend any other menu.
 *
 * Deliberately mirrors the editor's internal headerbar action-item shape, so
 * there is one menu implementation and one look.
 */
export interface HostFileMenuItem {
    /**
     * Stable identifier. Optional, but supplying one lets a host replace its own
     * entry on a re-render instead of appending a duplicate.
     */
    id?: string
    /** Label. May be a function, e.g. to append the document title. */
    title: string | ((editor: Editor) => string)
    /** Tooltip text. */
    tooltip?: string | ((editor: Editor) => string)
    /**
     * Invoked when the entry is chosen. Receives the editor, so a host can reach
     * `editor.docInfo`, the export dialogs, and so on.
     */
    action: (editor: Editor) => void
    /** Hidden when this returns false. Defaults to always shown. */
    available?: (editor: Editor) => boolean
    /** Shown greyed out and unselectable when this returns true. */
    disabled?: (editor: Editor) => boolean
    /** A Font Awesome class name. */
    icon?: string
    /**
     * Sort weight within the menu. The editor renders entries in array
     * order, so this is only consulted when a host mixes its own entries with
     * its own; it does not reorder the editor's built-in items.
     */
    order?: number
}

/**
 * A host's contribution to the editor's menu bar: entries added to one of the
 * existing top-level menus, or an entirely new top-level menu.
 *
 * To extend an existing menu, give its `menuId` ("file", "settings", "tools",
 * "help", ...). To add a menu of the host's own, give both a `menuId` (any
 * unique string) and a `menuTitle`; the menu is appended at the far right of
 * the menu bar.
 */
export interface HostMenuContribution {
    /**
     * The menu to contribute to. For an existing menu this is its built-in id;
     * for a new menu, any string unique across the menu bar. When no menu with
     * this id exists and `menuTitle` is set, a new top-level menu is created.
     */
    menuId: string
    /**
     * Title of a new top-level menu. Ignored when a menu with `menuId` already
     * exists. May be a function of the editor, like any menu title.
     */
    menuTitle?: string | ((editor: Editor) => string)
    /**
     * Where new entries go within the menu: `"start"` (the default, right for
     * document-lifecycle entries such as New/Open/Save as) or `"end"` (right
     * for preference-like entries). Entries whose `id` replaces an existing one
     * always replace in place, whatever this is.
     */
    position?: "start" | "end"
    /**
     * Keyboard shortcut for a new top-level menu, e.g. "Alt-h". Ignored for
     * existing menus, which keep their own.
     */
    keys?: string
    /** The entries to add to (or, by id, replace within) the menu. */
    items: HostFileMenuItem[]
}

/** Minimal app interface — only the fields the Editor actually uses. */
export interface EditorApp {
    routes: Record<string, {app: string; [key: string]: unknown}>
    goTo: (url: string) => void
    settings: {
        APPS: string[]
        /**
         * Hosts without a Fidus Writer backend (embedded editors) can hide
         * the file menu items that require one: Share, Save snapshot,
         * Create copy. Defaults to showing them.
         */
        SHOW_FILE_MENU_ITEMS?: boolean
        /**
         * Host contributions to any menu, or whole new top-level menus,
         * populated from {@link StaticAppConfig.extraMenuItems}. Set by the
         * host plumbing; hosts should configure it rather than assign it.
         */
        EXTRA_MENU_ITEMS?: HostMenuContribution[]
        /**
         * The application version, shown in the About dialog. The Fidus Writer
         * server puts its own version here; standalone hosts can pass theirs
         * through `StaticAppConfig.version`. Unset means the About dialog does
         * not show a version line.
         */
        VERSION?: string
        /**
         * A host-supplied branding logo (the fox), rendered at the head of the
         * document header by `StaticAppConfig.logoUrl`. Unset or empty means no
         * logo element; the header then keeps the editor's own fox-face
         * background on the title.
         */
        LOGO_URL?: string
        /**
         * The pagination engine used by the print and PDF exporters
         * ("paginate-for-print" or "vivliostyle-pdf"). Hosts that select
         * "vivliostyle-pdf" must also bundle and register that engine
         * (see `@fiduswriter/document/exporter/print/engines/`). Defaults
         * to "paginate-for-print".
         */
        PRINT_ENGINE?: string
        /**
         * "external" disables autosaving; the host persists changes through
         * its own UI. "direct" saves without WebSocket collaboration.
         * "collaborative" (or unset) means normal WebSocket-based saving.
         */
        EDITOR_SAVE_MODE?: "collaborative" | "direct" | "external"
        /**
         * Optional overrides for the direct-save polling/autosave cadence
         * (see `no_collab_save/scheduling.ts`). Hosts normally set this via
         * `StaticAppConfig.savePolling`.
         */
        SAVE_POLLING?: Partial<PollingOptions>
        [key: string]: unknown
    }
    menuPlugins?: Array<
        [string, Record<string, {new (...args: unknown[]): {init(): void}}>]
    >
    name: string
    isOffline(): boolean
    csl: CSL
    bibDB?: EditorBibDB
    imageDB: EditorImageDB
    config?: {
        user?: {
            /**
             * User preferences as delivered by the host, e.g.
             * `grammar_check_continuous` (boolean) or
             * `grammar_check_ignored_words`/`_rules` (string arrays).
             */
            preferences?: Record<string, unknown>
        }
    }
    apiConnectors: {
        document: EditorDocumentApi
        documentImport: EditorDocumentImportApi
        image: ImageApi
        contacts: EditorContactsApi
        /**
         * Present when the host can accept user feedback (the Fidus Writer
         * server's `feedback` app). When present, the Help menu shows a
         * "Technical support" entry that opens a feedback form.
         */
        feedback?: EditorFeedbackApi
    }
    /**
     * Persist the per-user spell-checker ignore lists (see ModGrammar).
     * Provided by hosts with a logged-in user (Fidus Writer server,
     * WordPress, Nextcloud); without them the lists are session-only.
     */
    saveIgnoredWords?: (words: string[]) => Promise<void>
    saveIgnoredRules?: (rules: string[]) => Promise<void>
}

/** Document access role constants. */
export type CommentOnlyRole = "review" | "comment"
export type ReadOnlyRole = "read" | "read-without-comments"
export type ReviewRole = "review" | "review-tracked"
export type WriteRole = "write" | "write-tracked" | "review-tracked"
export type AccessRole =
    | "write"
    | "write-tracked"
    | "review"
    | "review-tracked"
    | "comment"
    | "read"
    | "read-without-comments"

export const COMMENT_ONLY_ROLES: CommentOnlyRole[] = ["review", "comment"]
export const READ_ONLY_ROLES: ReadOnlyRole[] = ["read", "read-without-comments"]
export const REVIEW_ROLES: ReviewRole[] = ["review", "review-tracked"]
export const WRITE_ROLES: WriteRole[] = [
    "write",
    "write-tracked",
    "review-tracked"
]

/** Information about the currently edited document. */
export interface DocInfo {
    id: number | string
    token?: string
    session_id?: string
    templateId?: number
    rights: string
    owner?: {
        id: number
        name?: string
        type?: string
        avatar?: string
        contacts: Array<{
            id: number | string
            type: string
            name: string
            avatar?: string
        }>
    }
    is_owner: boolean
    confirmedDoc: Node | false
    updated: Date | false
    dir: "ltr" | "rtl"
    path: string
    access_rights?: AccessRole
    wsBase?: string
    version?: number
    e2ee?: boolean
}

/** Aggregated editor module namespace (populated by individual modules). */
export interface EditorMod {
    [key: string]: unknown
    collab?: {
        doc: {
            sendToCollaborators(): void
            confirmVersion(n: number): void
            receiveDiff(data: unknown): void
            receiveSelectionChange(data: unknown): void
            checkVersion(offline?: boolean): void
            cancelCurrentlyCheckingVersion(): void
            confirmDiff(rid: number): void
            rejectDiff(rid: number): void
            awaitingDiffResponse: boolean
            footnoteRender: boolean
        }
        participants: Array<{
            id: number
            name?: string
            session_id?: string
            sessionIds?: string[]
        }>
        pastParticipants: Array<{id: number; name?: string}>
        updateParticipantList(participants: unknown[]): void
        colors: {
            ensureUserColor(id: number): void
        }
        chat: {
            newMessage(message: unknown): void
            showChat(participants: unknown[]): void
        }
    }
    marginboxes?: {
        updateDOM(): void
        view(view: EditorView): void
        init(): void
        marginBoxes: Array<{view?: string; type?: string; pos?: number}>
    }
    footnotes?: {
        fnEditor: {
            view: EditorView
            renderAllFootnotes(): void
            renderFootnote(
                content: unknown,
                index: number,
                tr: Transaction
            ): void
            removeFootnote(index: number, tr: Transaction): void
            applyDiffs(diffs: unknown[], cid: unknown): void
            schema: {cached: Record<string, unknown>}
        }
        init(): void
        layout: {updateDOM(): void}
    }
    comments?: {
        store: {
            reset(): void
            loadComments(comments: unknown): void
            unsentEvents(): unknown[]
            eventsSent(events: unknown[]): void
            receive(events: unknown[]): void
            comments: Record<string, unknown>
        }
        interactions: {
            createNewComment(): void
            isCurrentlyEditing(): boolean
            deactivateAll(): void
            deactivateSelectedChanges(): void
        }
    }
    documentTemplate?: {
        documentStyles: Array<{slug: string}>
        getCitationStyles(): Promise<unknown>
        setStyles(styles: unknown): void
        addDocPartSettings(): void
        addCitationStylesMenuEntries(): void
    }
    citations?: {
        init(): void
        resetCitations(): void
        layoutCitations(): void
    }
    navigator?: {
        init(): void
    }
    grammar?: {
        hasChecked: boolean
        continuous: boolean
        canCheck(): boolean
        isSupported(language: string): boolean
        checkText(): void
        startCheck(): void
        setContinuous(on: boolean): void
        removeMarks(): void
        onDocChanged(): void
        onLanguageChange(): void
        close(): void
        addIgnoredWord(term: string): void
        addIgnoredRule(ruleId: string): void
        setIgnoredWords(words: string[]): void
        setIgnoredRules(rules: string[]): void
        getIgnoredWords(): string[]
        getIgnoredRules(): string[]
    }
    track?: unknown
    db?: {
        bibDB: {
            db: BibDBEntries
            unsent: unknown[]
            setDB(value: BibDB): void
            unsentEvents(): unknown[]
            eventsSent(events: unknown[]): void
            receive(events: unknown[]): void
            hasReference(ref: unknown): boolean
            addReference(ref: unknown, id: number): number
        }
        imageDB: {
            db: ImageDBEntries
            unsent: unknown[]
            setDB(value: ImageDB): void
            unsentEvents(): unknown[]
            eventsSent(events: unknown[]): void
            receive(events: unknown[]): void
        }
        clean?(): void
    }
}

/** End-to-end encryption state attached to an editor. */
export interface EditorE2EE {
    key?: CryptoKey
    snapshotManager?: {
        setKey(key: CryptoKey): void
        sendInitialSnapshot(...args: unknown[]): void
        handleRequestSnapshot(data: unknown): void
        handleSnapshotReceived(data: unknown): void
        getEncryptedSnapshot(): Promise<any | null>
        reEncryptWithNewKey(
            newKey: CryptoKey,
            newSaltBase64: string,
            newIterations: number,
            newPassword?: string
        ): Promise<unknown>
        handleRekeyDone?(message: unknown): boolean
        handleRekeyRejected?(rid: string): boolean
    }
    encrypted?: boolean
    encryptionSalt?: string
    encryptionIterations?: number
    password?: string
    usesPassphrase?: boolean
}

/** Menu model registry created during editor construction. */
export interface EditorMenu {
    headerbarModel: unknown
    headerView?: {update(): void; destroy(): void}
    imageMenuModel: unknown
    navigatorFilterModel: unknown
    orderedListMenuModel: unknown
    selectionMenuModel: unknown
    tableMenuModel: unknown
    figureMenuModel: unknown
    toolbarModel: unknown
    toolbarViews?: Array<{update(): void; destroy(): void; onResize?(): void}>
    figureWidthMenuModel: unknown
    codeBlockMenuModel: unknown
    selectionMenuViews?: Array<{destroy(): void}>
}

/** User object attached to the editor. */
export interface EditorUser {
    id: number
    username: string
    emails: Array<{address: string; primary?: boolean}>
    name?: string
    avatar?: string
    is_authenticated?: boolean
}

/** Constructor options for the Editor class. */
export interface EditorOptions {
    app: EditorApp
    user: EditorUser
    /**
     * Optional container element to mount the editor into. When omitted, the
     * editor replaces `document.body` (full-page mode).
     */
    mount?: HTMLElement
}

/** Editor plugin tuple used to build the ProseMirror state. */
export type EditorPluginTuple =
    | [Plugin | ((...args: unknown[]) => Plugin)]
    | [Plugin | ((...args: unknown[]) => Plugin), () => Record<string, unknown>]

/** Main Editor instance shape used by modules, state plugins and menus. */
export interface Editor {
    app: EditorApp
    updateFixedChromeOffset?: () => void
    user: EditorUser
    editorPlugins: EditorPluginTuple[]
    citationDialogPlugins: EditorPluginTuple[] | null
    mod: EditorMod
    waitingForDocument: boolean
    docInfo: DocInfo
    schema: Schema & {cached: Record<string, unknown>}
    menu: EditorMenu
    client_id: number
    clientTimeAdjustment: number
    e2ee: EditorE2EE | null
    pathEditable: boolean
    /** Optional callback invoked after the user edited the document title/path in the header. */
    onPathChange?: (path: string) => void
    /**
     * Optional host-provided image picker. When set, the image selection
     * dialog invokes it instead of the built-in upload dialog when the user
     * activates "Add new image" (platform file pickers such as the Nextcloud
     * file picker or the WordPress media library).
     */
    imagePicker?: ImagePicker
    statePlugins: EditorPluginTuple[]
    view: EditorView
    currentView: EditorView
    dom: HTMLElement
    mount?: HTMLElement
    ws?: {
        connectionCount?: number
        online?: boolean
        connected?: boolean
        ws?: WebSocket
        init(): void
        close(): void
        send(
            data: string | (() => Record<string, unknown> | false | undefined)
        ): void
    }

    init(): Promise<void>
    startWebSocket(): void
    getDoc(options?: {
        use_current_view?: boolean
        changes?: string
    }): Record<string, unknown>
    close(): void
    scrollPosIntoView(pos: number, view: EditorView): void
    scrollBibliographyIntoView(_target?: string): void
    scrollIdIntoView(id: string): void
    scrollByDelta(delta: number, startEl?: HTMLElement | null): void
}

/** State plugin context object passed to most plugin constructors. */
export interface EditorPluginContext {
    editor: Editor
    viewType?: string
}

/** Helper type for transaction inputType metadata. */
export type InputType =
    | "deleteContentBackward"
    | "deleteContentForward"
    | "historyUndo"
    | "historyRedo"
    | "insertText"
    | "insertFromPaste"
    | string

export interface TransactionWithInputType extends Transaction {
    setMeta(key: "inputType", value: InputType): this
}
