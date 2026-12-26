import {getSettings} from "@fiduswriter/document/schema/convert"
import {docSchema} from "@fiduswriter/document/schema/document/index"
import type {ImagePicker} from "@fiduswriter/image-manager"
import {
    Dialog,
    WebSocketConnector,
    activateWait,
    addAlert,
    deactivateWait,
    ensureCSS,
    showSystemMessage,
    whenReady
} from "fwtoolkit"
import {E2EEEncryptor} from "fwtoolkit/e2ee/encryptor"
import {E2EEKeyManager} from "fwtoolkit/e2ee/key-manager"
/* eslint-disable @typescript-eslint/no-unused-vars */
import {
    enterPassphraseDialog,
    setupPassphraseDialog,
    showRecoveryKeyDialog
} from "fwtoolkit/e2ee/passphrase-dialog"
import {PassphraseManager} from "fwtoolkit/e2ee/passphrase-manager"
import {
    changePasswordDialog,
    createPasswordDialog
} from "fwtoolkit/e2ee/password-dialog"
/* eslint-enable @typescript-eslint/no-unused-vars */
import {collab, sendableSteps} from "prosemirror-collab"
import {baseKeymap} from "prosemirror-commands"
import {dropCursor} from "prosemirror-dropcursor"
import {buildKeymap} from "prosemirror-example-setup"
import {gapCursor} from "prosemirror-gapcursor"
import {history} from "prosemirror-history"
import {keymap} from "prosemirror-keymap"
import type {Node as ProseMirrorNode, Schema} from "prosemirror-model"
import {EditorState, Selection} from "prosemirror-state"
import {EditorView} from "prosemirror-view"

import {ModCitations} from "./citations/index.js"
import {ModCollab} from "./collab/index.js"
import {ModComments} from "./comments/index.js"
import {ModDB} from "./databases/index.js"
import {ModDocumentTemplate} from "./document_template/index.js"
import {RequestAccessDialog} from "./documents/access_rights/request_access_dialog.js"
import {E2EESnapshotManager} from "./e2ee/snapshot-manager.js"
import {ExportFidusFile} from "./exporter/native/file.js"
import {ModFootnotes} from "./footnotes/index.js"
import {ModGrammar} from "./grammar/index.js"
import {buildEditorKeymap, buildListIndentKeymap} from "./keymap.js"
import {
    addHostMenuItems,
    codeBlockMenuModel,
    figureMenuModel,
    figureWidthMenuModel,
    headerbarModel,
    imageMenuModel,
    navigatorFilterModel,
    orderedListMenuModel,
    selectionMenuModel,
    tableMenuModel,
    toolbarModel
} from "./menus/index.js"
import {ModMarginboxes} from "./marginboxes/index.js"
import {ModNavigator} from "./navigator/index.js"
import {NoCollabSave} from "./no_collab_save/index.js"
import type {PollingOptions} from "./no_collab_save/scheduling.js"
import {plugins as defaultEditorPlugins} from "./plugins/editor/index.js"
import {
    accessRightsPlugin,
    citationRenderPlugin,
    clipboardPlugin,
    codeBlockPlugin,
    collabCaretsPlugin,
    commentsPlugin,
    contributorInputPlugin,
    documentTemplatePlugin,
    figurePlugin,
    footnoteMarkersPlugin,
    grammarCheckPlugin,
    headerbarPlugin,
    inlineMathPlugin,
    inlineReferencePlugin,
    jumpHiddenNodesPlugin,
    linksPlugin,
    marginboxesPlugin,
    orderedListMenuPlugin,
    placeholdersPlugin,
    searchPlugin,
    selectionMenuPlugin,
    settingsPlugin,
    tableEditingPlugin,
    tablePlugin,
    tagInputPlugin,
    tocRenderPlugin,
    toolbarPlugin,
    trackPlugin
} from "./state_plugins/index.js"
import {
    ModTrack,
    acceptAllNoInsertions,
    amendTransaction
} from "./track/index.js"
import type {EditorApp, EditorUser, HostMenuContribution} from "./types.js"

// UUID v4 pattern for share tokens
const uuid4Pattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const COMMENT_ONLY_ROLES = ["review", "comment"]
export const READ_ONLY_ROLES = ["read", "read-without-comments"]
export const REVIEW_ROLES = ["review", "review-tracked"]
export const WRITE_ROLES = ["write", "write-tracked", "review-tracked"]

export class Editor {
    app: EditorApp
    user: EditorUser
    editorPlugins: any[]
    citationDialogPlugins: any[] | null
    mod: any
    waitingForDocument: boolean
    docInfo: any
    schema: Schema
    menu: any
    client_id: number
    clientTimeAdjustment: number
    e2ee: any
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
    statePlugins: any[]
    view!: EditorView
    currentView!: EditorView
    ws!: {
        connectionCount: number
        online: boolean
        connected: boolean
        ws: WebSocket
        init(): void
        close(): void
        send(
            data: string | (() => Record<string, unknown> | false | undefined)
        ): void
    }
    dom!: HTMLElement
    mount?: HTMLElement
    plugins?: Record<string, any>
    noCollabSave?: NoCollabSave

    constructor(
        {
            app,
            user,
            mount
        }: {
            app: EditorApp
            user: EditorUser
            mount?: HTMLElement
        },
        path: string,
        idString: string,
        editorPlugins = defaultEditorPlugins,
        citationDialogPlugins = null
    ) {
        this.app = app
        this.mount = mount
        this.editorPlugins = editorPlugins
        this.citationDialogPlugins = citationDialogPlugins
        // For unauthenticated guests, replace the bare config object with a
        // proper placeholder that has all the fields templates expect.
        this.user = user.is_authenticated
            ? user
            : ({
                  id: undefined,
                  username: "",
                  name: "",
                  is_authenticated: false
              } as any)
        this.mod = {}
        // Whether the editor is currently waiting for a document update. Set to true
        // initially so that diffs that arrive before document has been loaded are not
        // dealt with.
        this.waitingForDocument = true

        this.docInfo = {
            rights: "",
            owner: undefined,
            is_owner: false,
            confirmedDoc: false, // The latest doc as confirmed by the server.
            updated: false, // Latest update time stamp
            dir: "ltr", // standard direction, used in input fields, etc.
            path // Default doc path.
        }
        if (uuid4Pattern.test(idString)) {
            // Share token — store the raw UUID; init() will resolve it to a real doc id
            this.docInfo.id = idString
            this.docInfo.token = idString
        } else {
            let id = Number.parseInt(idString)
            if (isNaN(id)) {
                id = 0
                let templateId = Number.parseInt(idString.slice(1))
                if (isNaN(templateId)) {
                    templateId = 1
                }
                this.docInfo.templateId = templateId
            }
            this.docInfo.id = id
        }
        this.schema = docSchema
        // Provide a handler for decrypting end-to-end encrypted images. The
        // reusable document schema no longer includes E2EE code, so the main
        // app injects the decryption logic here after loading the schema.
        ;(this.schema as any).cached.decryptImage = (
            imageEntry: {image: string; original_file_type?: string},
            _dom: HTMLElement
        ) => {
            const key = this.e2ee?.key
            if (!key) {
                return Promise.reject(new Error("No E2EE key available"))
            }
            return E2EEEncryptor.decryptImageToUrl(
                imageEntry.image,
                key,
                imageEntry.original_file_type || "image/png"
            )
        }

        this.menu = {
            headerbarModel: headerbarModel(),
            imageMenuModel: imageMenuModel(),
            navigatorFilterModel: navigatorFilterModel(),
            orderedListMenuModel: orderedListMenuModel(),
            selectionMenuModel: selectionMenuModel(),
            tableMenuModel: tableMenuModel(),
            figureMenuModel: figureMenuModel(),
            toolbarModel: toolbarModel(),
            figureWidthMenuModel: figureWidthMenuModel(),
            codeBlockMenuModel: codeBlockMenuModel()
        }

        // Host-provided menu entries: whole menus, or entries for any of the
        // built-in ones. Applied after construction, like
        // `document_template` does for its own entry.
        addHostMenuItems(
            this.menu.headerbarModel,
            (app.settings as {EXTRA_MENU_ITEMS?: HostMenuContribution[]})
                .EXTRA_MENU_ITEMS
        )
        this.client_id = Math.floor(Math.random() * 0xffffffff)
        this.clientTimeAdjustment = 0

        // E2EE state: holds the encryption key and snapshot manager
        // for end-to-end encrypted documents. Set to an object with
        // { key, snapshotManager, encrypted, encryptionSalt, encryptionIterations }
        // when the document is encrypted and the user has entered the password.
        this.e2ee = null

        this.pathEditable = true // Set to false through plugin to disable path editing.

        this.statePlugins = [
            [inlineMathPlugin, () => ({editor: this})],
            [inlineReferencePlugin, () => ({editor: this})],
            [linksPlugin, () => ({editor: this})],
            [keymap, () => buildEditorKeymap(this.schema)],
            [keymap, () => buildKeymap(this.schema)],
            [buildListIndentKeymap, () => this.schema],
            [keymap, () => baseKeymap],
            [collab, () => ({clientID: this.client_id})],
            [history],
            [dropCursor],
            [gapCursor],
            [tableEditingPlugin],
            [jumpHiddenNodesPlugin],
            [placeholdersPlugin, () => ({editor: this})],
            [citationRenderPlugin, () => ({editor: this})],
            [headerbarPlugin, () => ({editor: this})],
            [toolbarPlugin, () => ({editor: this})],
            [selectionMenuPlugin, () => ({editor: this})],
            [collabCaretsPlugin, () => ({editor: this})],
            [footnoteMarkersPlugin, () => ({editor: this})],
            [commentsPlugin, () => ({editor: this})],
            [marginboxesPlugin, () => ({editor: this})],
            [tagInputPlugin, () => ({editor: this})],
            [contributorInputPlugin, () => ({editor: this})],
            [clipboardPlugin, () => ({editor: this, viewType: "main"})],
            [accessRightsPlugin, () => ({editor: this})],
            [settingsPlugin, () => ({editor: this})],
            [documentTemplatePlugin, () => ({editor: this})],
            [trackPlugin, () => ({editor: this})],
            [tablePlugin, () => ({editor: this})],
            [orderedListMenuPlugin, () => ({editor: this})],
            [figurePlugin, () => ({editor: this})],
            [codeBlockPlugin, () => ({editor: this})],
            [tocRenderPlugin, () => ({editor: this})],
            [grammarCheckPlugin, () => ({editor: this})],
            [searchPlugin]
        ]
    }

    init(): Promise<void> {
        ensureCSS([
            staticUrl("css/libs/mathlive/mathlive.css"),
            staticUrl("css/editor/editor.css"),
            staticUrl("css/editor/tags.css"),
            staticUrl("css/editor/contributors.css"),
            staticUrl("css/editor/document.css"),
            staticUrl("css/editor/carets.css"),
            staticUrl("css/editor/tracking.css"),
            staticUrl("css/editor/margin_boxes.css"),
            staticUrl("css/prosemirror.css"),
            staticUrl("css/editor/footnotes.css"),
            staticUrl("css/editor/chat.css"),
            staticUrl("css/editor/access_rights_dialog.css"),
            staticUrl("css/editor/citation_dialog.css"),
            staticUrl("css/editor/review.css"),
            staticUrl("css/fwtoolkit/add_remove_dialog.css"),
            staticUrl("css/bibliography/bibliography.css"),
            staticUrl("css/bibliography/forms.css"),
            staticUrl("css/editor/dot_menu.css"),
            staticUrl("css/cropper.min.css"),
            staticUrl("css/fwtoolkit/inline_tools.css"),
            staticUrl("css/editor/e2ee.css")
        ])
        new ModDocumentTemplate(this)
        const initPromises: Promise<unknown>[] = [
            whenReady(),
            this.mod.documentTemplate.getCitationStyles()
        ]
        if (this.docInfo.hasOwnProperty("templateId")) {
            // Check if this should be an E2EE document.
            // The E2EE mode can be indicated via:
            // 1. URL query parameter ?e2ee=true (from overview page)
            // 2. Global E2EE_MODE variable set by the settings
            const e2eeParam = new URLSearchParams(window.location.search).get(
                "e2ee"
            )
            const isE2EERequired = this.app.settings.E2EE_MODE === "required"
            const isE2EERequested = e2eeParam === "true" || e2eeParam === "1"
            const shouldEncrypt = isE2EERequired || isE2EERequested

            if (shouldEncrypt) {
                initPromises.push(this._createE2EEDocument())
            } else {
                initPromises.push(
                    this.app.apiConnectors.document
                        .createDocument({
                            template_id: this.docInfo.templateId,
                            path: this.docInfo.path
                        })
                        .then(({json}: {json: any}) => {
                            this.docInfo.id = json.id
                            window.history.replaceState(
                                "",
                                "",
                                `/document/${this.docInfo.id}/`
                            )
                            delete this.docInfo.templateId
                            return Promise.resolve()
                        })
                )
            }
        }
        // Handle token-based access (share links)
        if (uuid4Pattern.test(this.docInfo.id)) {
            this.docInfo.token = this.docInfo.id
            initPromises.push(
                this.app.apiConnectors.document
                    .validateShareToken(this.docInfo.token as string)
                    .then(({json, status}: {json: any; status: number}) => {
                        if (status === 200 && json.document_id) {
                            this.docInfo.id = json.document_id
                            this.docInfo.access_rights = json.rights
                            this.docInfo.wsBase = json.ws_base
                            return Promise.resolve()
                        } else {
                            // Token is invalid or expired
                            return Promise.reject(
                                new Error("Invalid or expired share link")
                            )
                        }
                    })
            )
        }
        return Promise.all(initPromises)
            .then(() => {
                new ModCitations(this)
                new ModFootnotes(this)
                return this.activateFidusPlugins()
            })
            .then(() => {
                activateWait(true)
                const stylesPayload: Record<string, unknown> = {
                    id: this.docInfo.id
                }
                if (this.docInfo.token) {
                    stylesPayload.token = this.docInfo.token
                }
                // Unset means the regular backend-driven collaborative
                // flow; only static hosts set an explicit mode.
                const editorSaveMode =
                    this.app.settings.EDITOR_SAVE_MODE ?? "collaborative"
                const collaborativeEditing = editorSaveMode === "collaborative"
                const documentApi = this.app.apiConnectors.document
                const wsBasePromise = collaborativeEditing
                    ? this.docInfo.wsBase
                        ? Promise.resolve({
                              json: {ws_base: this.docInfo.wsBase}
                          })
                        : documentApi.getWebSocketBase({
                              id: this.docInfo.id as number,
                              token: this.docInfo.token
                          })
                    : Promise.resolve({json: {ws_base: ""}})
                const stylesPromise = documentApi
                    .getDocumentStyles(
                        stylesPayload as {id: number; token?: string}
                    )
                    .catch(() => {
                        return {json: {}}
                    })
                const docDataPromise = documentApi
                    .getDocumentData(
                        stylesPayload as {id: number; token?: string}
                    )
                    .catch(error => {
                        // Only show "Invalid Share Link" for token validation errors.
                        // For authenticated users without access, offer to request access.
                        // This is also shown when the document does not exist so that we
                        // do not reveal whether a document with the given ID exists.
                        if (error.message === "Invalid or expired share link") {
                            deactivateWait()
                            const errorDialog = new Dialog({
                                title: gettext("Invalid Share Link"),
                                id: "invalid_share_link_dialog",
                                body: gettext(
                                    "This share link has expired or is invalid. Please ask the document owner for a new link."
                                ),
                                buttons: [
                                    {
                                        text: gettext("OK"),
                                        classes: "fw-dark",
                                        click: () => {
                                            window.location.href = "/"
                                        }
                                    }
                                ],
                                canClose: false
                            })
                            errorDialog.open()
                            return Promise.reject(false)
                        } else if (
                            error.status === 401 &&
                            this.user.is_authenticated
                        ) {
                            deactivateWait()
                            const requestAccessDialog = new RequestAccessDialog(
                                this.docInfo.id as number,
                                "",
                                documentApi,
                                Boolean(this.docInfo.token)
                            )
                            requestAccessDialog.open()
                            return Promise.reject(false)
                        } else {
                            deactivateWait()
                            console.error(
                                "Editor initialization failed:",
                                error
                            )
                        }
                        return Promise.reject(error)
                    })
                return Promise.all([
                    wsBasePromise,
                    stylesPromise,
                    docDataPromise
                ])
            })
            .then(([wsResult, stylesResult, docResult]) => {
                let resubScribed = false
                this.render()
                this.initEditor()
                // Unset means the regular backend-driven collaborative
                // flow; only static hosts set an explicit mode.
                const editorSaveMode =
                    this.app.settings.EDITOR_SAVE_MODE ?? "collaborative"
                const collaborativeEditing = editorSaveMode === "collaborative"
                if (collaborativeEditing) {
                    // Include token in WebSocket path if present
                    let wsPath = `/document/${this.docInfo.id}/`
                    if (this.docInfo.token) {
                        wsPath += `?token=${this.docInfo.token}`
                    }
                    this.ws = new WebSocketConnector({
                        base: (wsResult.json as any).ws_base,
                        path: wsPath,
                        appLoaded: () =>
                            Boolean(this.view.state.plugins.length),
                        anythingToSend: () =>
                            Boolean(sendableSteps(this.view.state)),
                        initialMessage: () => {
                            const message: Record<string, unknown> = {
                                type: "subscribe",
                                v: this.docInfo.version
                            }

                            if (this.ws.connectionCount) {
                                message.connection = this.ws.connectionCount
                            }
                            return message
                        },
                        resubScribed: () => {
                            if (
                                sendableSteps(
                                    this.mod.footnotes.fnEditor.view.state
                                )
                            ) {
                                this.mod.collab.doc.footnoteRender = true
                            }
                            resubScribed = true
                            this.mod.footnotes.fnEditor.renderAllFootnotes()
                            this.mod.collab.doc.awaitingDiffResponse = true // wait sending diffs till the version is confirmed
                        },
                        restartMessage: () => ({
                            type: "check_version",
                            v: this.docInfo.version
                        }),
                        messagesElement: () =>
                            this.dom.querySelector("#unobtrusive-messages"),
                        warningNotAllSent: gettext(
                            "Warning! Not all your changes have been saved! You could suffer data loss. Attempting to reconnect..."
                        ),
                        infoDisconnected: gettext(
                            "Disconnected. Attempting to reconnect..."
                        ),
                        receiveData: (data: Record<string, any>) => {
                            if (!this.dom.isConnected) {
                                return // user navigated away.
                            }
                            switch (data.type) {
                                case "chat":
                                    this.mod.collab.chat.newMessage(data)
                                    break
                                case "connections":
                                    this.mod.collab.updateParticipantList(
                                        data.participant_list
                                    )
                                    if (resubScribed) {
                                        // Reconnecting after offline with
                                        // local edits: ask the server to
                                        // save first so that the REST
                                        // refetch reflects the definitive
                                        // server state and adjustDocument
                                        // can run the tracked-changes merge.
                                        const missingSteps = sendableSteps(
                                            this.view.state
                                        )
                                        this.mod.collab.doc.checkVersion(
                                            missingSteps
                                        )
                                        resubScribed = false
                                    }
                                    break
                                case "session_info":
                                    this.docInfo.session_id = data.session_id
                                    // Update access rights from server
                                    if (data.access_right) {
                                        this.docInfo.access_rights =
                                            data.access_right
                                    }
                                    // Update guest user identity with session_id
                                    if (!this.user.is_authenticated) {
                                        this.user = {
                                            // Non-secret participant id from
                                            // the server. Never use the share
                                            // token as an identity.
                                            id: data.guest_id,
                                            username: `guest${data.session_id}`,
                                            name: `Guest ${data.session_id}`,
                                            is_authenticated: false
                                        } as any
                                    }
                                    // Handle E2EE encryption parameters from server
                                    if (data.e2ee) {
                                        if (!this.e2ee) {
                                            this.e2ee = {
                                                encrypted: true,
                                                encryptionSalt: data.e2ee_salt,
                                                encryptionIterations:
                                                    data.e2ee_iterations,
                                                key: null,
                                                snapshotManager:
                                                    new E2EESnapshotManager(
                                                        this
                                                    )
                                            }
                                        } else {
                                            this.e2ee.encrypted = true
                                            this.e2ee.encryptionSalt =
                                                data.e2ee_salt
                                            this.e2ee.encryptionIterations =
                                                data.e2ee_iterations
                                        }
                                    }
                                    break
                                case "refetch_doc":
                                    // The server has forced a DB save before
                                    // sending this message, so the REST response
                                    // will be at the current server version. Passing
                                    // our version (v) lets the endpoint include the
                                    // covering diffs as `m` so adjustDocument can
                                    // do a precise merge.
                                    this.app.apiConnectors.document
                                        .getDocumentData({
                                            id: this.docInfo.id as number,
                                            token: this.docInfo.token,
                                            v: this.docInfo.version as number
                                        })
                                        .then(({json}) => {
                                            this.mod.collab.doc.receiveDocument(
                                                json
                                            )
                                        })
                                    break
                                case "confirm_version":
                                    this.mod.collab.doc.cancelCurrentlyCheckingVersion()
                                    if (data["v"] !== this.docInfo.version) {
                                        this.mod.collab.doc.checkVersion()
                                        return
                                    }
                                    this.mod.collab.doc.confirmVersion(
                                        data["v"]
                                    )
                                    this.mod.collab.doc.enableDiffSending()
                                    break
                                case "selection_change":
                                    this.mod.collab.doc.cancelCurrentlyCheckingVersion()
                                    if (data["v"] !== this.docInfo.version) {
                                        this.mod.collab.doc.checkVersion()
                                        return
                                    }
                                    this.mod.collab.doc.receiveSelectionChange(
                                        data as any
                                    )
                                    break
                                case "path_change":
                                    this.docInfo.path = data["path"]
                                    this.menu.headerView.update()
                                    break
                                case "diff":
                                    if (data["cid"] === this.client_id) {
                                        // The diff origins from the local user.
                                        this.mod.collab.doc.confirmDiff(
                                            data["rid"]
                                        )
                                        return
                                    }
                                    if (data["v"] !== this.docInfo.version) {
                                        this.mod.collab.doc.checkVersion()
                                        return
                                    }
                                    this.mod.collab.doc.receiveDiff(data as any)
                                    break
                                case "confirm_diff":
                                    this.mod.collab.doc.confirmDiff(data["rid"])
                                    break
                                case "reject_diff":
                                    if (
                                        this.e2ee &&
                                        this.e2ee.snapshotManager &&
                                        this.e2ee.snapshotManager.handleRekeyRejected?.(
                                            data["rid"]
                                        )
                                    ) {
                                        break
                                    }
                                    this.mod.collab.doc.rejectDiff(data["rid"])
                                    break
                                case "e2ee_rekey_done":
                                    if (
                                        this.e2ee &&
                                        this.e2ee.snapshotManager
                                    ) {
                                        this.e2ee.snapshotManager.handleRekeyDone?.(
                                            data
                                        )
                                    }
                                    break
                                case "e2ee_rekey_rejected":
                                    if (
                                        this.e2ee &&
                                        this.e2ee.snapshotManager
                                    ) {
                                        this.e2ee.snapshotManager.handleRekeyRejected?.(
                                            data["rid"]
                                        )
                                    }
                                    break
                                case "chat_rejected":
                                    addAlert(
                                        "error",
                                        gettext(
                                            "The chat message was rejected by the server because this document is encrypted."
                                        )
                                    )
                                    break
                                case "patch_error":
                                    showSystemMessage(
                                        gettext(
                                            "Your document was out of sync and has been reset."
                                        )
                                    )
                                    break
                                case "access_right":
                                    if (
                                        data.access_right !==
                                        this.docInfo.access_rights
                                    ) {
                                        if (
                                            sendableSteps(this.view.state) &&
                                            !WRITE_ROLES.includes(
                                                data.access_right
                                            )
                                        ) {
                                            // If the user's new rights does not allow him to update document , then download a copy of the
                                            // same and ask him to re-open the document.
                                            this.handleAccessRightModification()
                                        } else {
                                            addAlert(
                                                "info",
                                                interpolate(
                                                    gettext(
                                                        "Your Access rights have been modified. You now have %(accessRight)s access to this document."
                                                    ),
                                                    {
                                                        accessRight:
                                                            data.access_right
                                                    } as any,
                                                    true
                                                )
                                            )
                                            this.docInfo.access_rights =
                                                data.access_right
                                        }
                                    }
                                    break
                                case "request_snapshot":
                                    // Server is asking a write-capable client to
                                    // send an encrypted snapshot for persistence.
                                    if (
                                        this.e2ee &&
                                        this.e2ee.snapshotManager
                                    ) {
                                        this.e2ee.snapshotManager.handleRequestSnapshot(
                                            data
                                        )
                                    }
                                    break
                                case "e2ee_snapshot_received":
                                    // Server confirmed that an encrypted snapshot
                                    // was saved. Informational — no action needed.
                                    if (
                                        this.e2ee &&
                                        this.e2ee.snapshotManager
                                    ) {
                                        this.e2ee.snapshotManager.handleSnapshotReceived(
                                            data
                                        )
                                    }
                                    break
                                default:
                                    break
                            }
                        },
                        failedAuth: () => {
                            // Clear all E2EE keys on session expiration
                            E2EEKeyManager.clearAllKeysFromSession()
                            PassphraseManager.clearKeysFromSession()
                            if (this.docInfo.token) {
                                // Token-based access failed
                                const tokenDialog = new Dialog({
                                    title: gettext("Invalid Share Link"),
                                    id: "invalid_token_dialog",
                                    body: gettext(
                                        "This share link has expired or is invalid. Please ask the document owner for a new link."
                                    ),
                                    buttons: [
                                        {
                                            text: gettext("OK"),
                                            classes: "fw-dark",
                                            click: () => {
                                                window.location.href = "/"
                                            }
                                        }
                                    ],
                                    canClose: false
                                })
                                tokenDialog.open()
                                return
                            }
                            if (
                                this.view.state.plugins.length &&
                                sendableSteps(this.view.state) &&
                                this.ws.connectionCount > 0
                            ) {
                                this.ws.online = false // To avoid Websocket trying to reconnect.
                                const sessionDialog = new Dialog({
                                    title: gettext("Session Expired"),
                                    id: "session_expiration_dialog",
                                    body: gettext(
                                        "Your session expired while you were offline, so we cannot save your work to the server any longer, but you can download it to your computer instead. Please consider importing it as a new document after logging in."
                                    ),
                                    buttons: [
                                        {
                                            text: gettext("Download Document"),
                                            click: () => {
                                                const doc = this.getDoc({
                                                    use_current_view: true
                                                })
                                                new ExportFidusFile(
                                                    this.app,
                                                    doc,
                                                    this.mod.db.bibDB,
                                                    this.mod.db.imageDB,
                                                    false
                                                )
                                            }
                                        },
                                        {
                                            text: gettext(
                                                "Proceed to Login page"
                                            ),
                                            classes: "fw-dark",
                                            click: () => {
                                                window.location.href = "/"
                                            }
                                        }
                                    ],
                                    canClose: false
                                })
                                sessionDialog.open()
                            } else {
                                window.location.href = "/"
                            }
                        }
                    }) as any
                }
                this.mod.documentTemplate.setStyles(stylesResult.json)
                const docIsE2EE =
                    (docResult.json as any).doc_info?.e2ee === true
                this.mod.collab.doc.receiveDocument(docResult.json)
                // For E2EE documents, delay the WebSocket connection until
                // after the password dialog and decryption are complete (see
                // _decryptAndLoadDoc). This ensures the key is available when
                // catch-up diffs arrive from the server.
                if (collaborativeEditing && !docIsE2EE) {
                    this.startWebSocket()
                } else if (!docIsE2EE) {
                    // In non-collaborative modes there is no server
                    // confirm_version message, so mark it locally.
                    this.mod.collab.doc.confirmVersion(this.docInfo.version)
                }
                if (editorSaveMode === "direct") {
                    if (!this.noCollabSave) {
                        this.noCollabSave = new NoCollabSave(
                            this,
                            this.app.settings.SAVE_POLLING as
                                Partial<PollingOptions> | undefined
                        )
                    }
                    this.noCollabSave.start()
                }
            }) as Promise<void>
    }

    /**
     * Open the WebSocket connection and attach the close listener.
     * Called immediately for non-E2EE documents and deferred until after
     * password entry + decryption for E2EE documents.
     */
    startWebSocket(): void {
        this.ws.init()
        this.ws.ws.addEventListener("close", () => {
            if (this.menu.toolbarViews) {
                this.menu.toolbarViews.forEach((view: any) => view.update())
            }
            if (this.menu.headerView) {
                ;(this.menu.headerView as any).update()
            }
        })
    }

    handleAccessRightModification(): void {
        // This function when invoked creates a copy of document in FW format and closes editor operation.
        new ExportFidusFile(
            this.app,
            this.getDoc({use_current_view: true}),
            this.mod.db.bibDB,
            this.mod.db.imageDB
        )
        const accessRightModifiedDialog = new Dialog({
            title: gettext("Access rights modified"),
            id: "access_rights_modified",
            body: gettext(
                "Your access rights were modified while you were offline, so we cannot save your work to the server any longer, and it is downloaded to your computer instead. Please consider importing it into a new document."
            ),
            buttons: [
                {
                    text: gettext("Leave editor"),
                    classes: "fw-dark",
                    click: () => {
                        window.location.href = "/"
                    }
                }
            ],
            canClose: false
        })
        accessRightModifiedDialog.open()
        this.close() // Close the editor operations.
    }

    /**
     * Create a new E2EE document.
     *
     * If the user has set up a personal passphrase, generates a random
     * document encryption key (DEK) and encrypts it with the master key.
     * Otherwise, prompts for a per-document password.
     *
     * @private
     */
    async _createE2EEDocument(): Promise<void> {
        let password: string,
            key: CryptoKey,
            saltBase64: string,
            iterations: number

        // Check if the user has a personal passphrase set up
        const hasPassphraseKeys = await PassphraseManager.hasEncryptionKeys()

        if (hasPassphraseKeys) {
            // Check if keys are unlocked in sessionStorage
            if (!PassphraseManager.hasKeysInSession()) {
                // Prompt for passphrase to unlock
                const result = (await new Promise(resolve => {
                    enterPassphraseDialog(
                        (pwd: string) =>
                            resolve({action: "unlock", passphrase: pwd}),
                        () => resolve({action: "recover"})
                    )
                })) as {action: string; passphrase?: string}
                if (result.action === "unlock" && result.passphrase) {
                    try {
                        await PassphraseManager.unlockWithPassphrase(
                            result.passphrase
                        )
                    } catch (_e) {
                        addAlert("error", gettext("Incorrect passphrase."))
                    }
                } else if (result.action === "recover") {
                    // Recovery flow
                    const {recoverWithKeyDialog} =
                        await import("fwtoolkit/e2ee/passphrase-dialog")
                    const recoverResult = await new Promise(resolve => {
                        recoverWithKeyDialog(resolve)
                    })
                    if (recoverResult) {
                        try {
                            const {newRecoveryKey} =
                                (await PassphraseManager.recoverWithRecoveryKey(
                                    (recoverResult as any).recoveryKey,
                                    (recoverResult as any).newPassphrase,
                                    (recoverResult as any).accountPassword
                                )) as {newRecoveryKey: string}
                            const {showRecoveryKeyDialog} =
                                await import("fwtoolkit/e2ee/passphrase-dialog")
                            await new Promise(resolve => {
                                showRecoveryKeyDialog(
                                    newRecoveryKey,
                                    resolve as any
                                )
                            })
                        } catch (e) {
                            addAlert(
                                "error",
                                gettext("Recovery failed: ") +
                                    (e as Error).message
                            )
                        }
                    }
                }
            }

            if (PassphraseManager.hasKeysInSession()) {
                // Generate a random document password that is itself a raw DEK
                password = await PassphraseManager.generateDocumentPassword()
            }
            // Fall through to per-document password if passphrase unlock failed
        }

        if (!password!) {
            // Prompt for per-document password
            password = await new Promise(resolve => {
                createPasswordDialog((pwd: string) => resolve(pwd))
            })
        }

        // Generate a random 16-byte salt
        const salt = E2EEKeyManager.generateSalt()
        saltBase64 = btoa(String.fromCharCode(...salt))
        iterations = 600000

        // Resolve password to encryption key
        key = await PassphraseManager.resolvePasswordToKey(
            password,
            salt,
            iterations
        )

        // Create the document on the server with E2EE parameters
        const {json, status} =
            await this.app.apiConnectors.document.createDocument({
                template_id: this.docInfo.templateId,
                path: this.docInfo.path,
                e2ee: true,
                e2ee_salt: saltBase64,
                e2ee_iterations: iterations
            })

        const createData = json as {id: number; error?: string}
        if (status === 403) {
            addAlert(
                "error",
                createData.error ||
                    gettext("E2EE is not enabled on this server.")
            )
            window.location.href = "/"
            return
        }

        this.docInfo.id = createData.id
        window.history.replaceState("", "", `/document/${this.docInfo.id}/`)
        delete this.docInfo.templateId

        // Store password in sessionStorage
        E2EEKeyManager.storePasswordInSession(
            this.docInfo.id as number,
            password
        )

        // If passphrase user, also save encrypted password on server
        if (hasPassphraseKeys && PassphraseManager.hasKeysInSession()) {
            try {
                await PassphraseManager.saveDocumentPassword(
                    this.docInfo.id as number,
                    password,
                    null as any,
                    "user",
                    true
                )
            } catch (_e) {
                console.error("Failed to save document password:", _e)
            }
        } else {
            // Non-passphrase user: cache the key in sessionStorage
            await E2EEKeyManager.storeKeyInSession(
                this.docInfo.id as number,
                key
            )
        }

        // Set up E2EE state on the editor
        this.e2ee = {
            encrypted: true,
            encryptionSalt: saltBase64,
            encryptionIterations: iterations,
            key: key,
            password: password,
            snapshotManager: new E2EESnapshotManager(this),
            usesPassphrase:
                hasPassphraseKeys && PassphraseManager.hasKeysInSession()
        }
        this.e2ee.snapshotManager.setKey(key)
    }

    close(): void {
        if (this.menu.toolbarViews) {
            this.menu.toolbarViews.forEach((view: any) => view.destroy())
        }
        if (this.menu.selectionMenuViews) {
            this.menu.selectionMenuViews.forEach((view: any) => view.destroy())
        }
        if (this.menu.headerView) {
            ;(this.menu.headerView as any).destroy()
        }
        if (this.mod.grammar) {
            ;(this.mod.grammar as {close(): void}).close()
        }
        // For E2EE documents, update the sessionStorage title cache with the
        // current ProseMirror title so the overview shows the correct title
        // immediately, even before the encrypted snapshot has been saved to the
        // DB.
        if (this.e2ee && this.view) {
            const titleNode = this.view.state.doc.firstChild
            if (titleNode) {
                let title = ""
                ;(titleNode as any).forEach((child: any) => {
                    if (
                        !child.marks.find(
                            (mark: any) => mark.type.name === "deletion"
                        )
                    ) {
                        title += child.textContent
                    }
                })
                sessionStorage.setItem(`e2ee_title_${this.docInfo.id}`, title)
            }
        }
        if (this.noCollabSave) {
            this.noCollabSave.stop()
            if (this.docInfo.access_rights === "write") {
                // Fire a final save before closing. For SPA navigation the
                // promise usually has enough time to complete; for actual page
                // unload the beforeunload/pagehide handler covers us.
                this.noCollabSave.save()
            }
        }
        if (this.ws) {
            // For E2EE documents, try to send one last encrypted snapshot before
            // closing so the title (and any last-minute edits) are persisted.
            // The WebSocket connector has an 80ms throttle between messages, so
            // we delay ws.close() to give the snapshot time to be queued and
            // sent. For SPA navigation 300ms is usually enough; for tab-close
            // the browser may still kill us early.
            // For non-E2EE documents we close immediately so the server's
            // disconnect handler saves the document to the DB before the
            // overview page loads its data (avoiding a race where the overview
            // would still see the old/empty title).
            if (
                this.e2ee &&
                this.e2ee.key &&
                this.e2ee.snapshotManager &&
                this.docInfo.access_rights === "write"
            ) {
                this.e2ee.snapshotManager.handleRequestSnapshot({})
                window.setTimeout(() => this.ws.close(), 300)
            } else {
                this.ws.close()
            }
        }
    }

    render(): void {
        if (this.mount) {
            // Embedded mode: render the editor inside the given container
            // element instead of replacing the page's <body>.
            this.dom = document.createElement("div")
            this.mount.appendChild(this.dom)
        } else {
            // Full-page mode (the default): the editor owns the whole page.
            this.dom = document.createElement("body")
            document.body = this.dom
        }
        this.dom.classList.add("fw-editor")
        this.dom.classList.add("fw-scrollable")
        this.dom.innerHTML = `<div id="editor">
            <div id="fw-wait"><i class="fa-solid fa-spinner fa-pulse"></i></div>
            <header>
                <nav id="headerbar"><div></div></nav>
                <nav id="toolbar"><div></div></nav>
            </header>
            <div id="editor-content">
                <div id="flow">
                    <div id="paper-editable">
                        <div id="document-editable" class="user-contents"></div>
                        <div id="footnote-box-container" class="user-contents">
                            <div id="citation-footnote-box-container"></div>
                        </div>
                    </div>
                    <div id="bibliography" class="doc-bibliography user-contents"></div>
                    <div id="global-comments">
                        <div id="global-comment-container"><div></div></div>
                        <button id="new-global-comment" class="fw-button fw-light" type="button">
                            ${gettext("Add document comment")}
                        </button>
                    </div>
                </div>
                <nav id="selection-menu"><div></div></nav>
                <div id="margin-box-column">
                    <div id="margin-box-header">
                        <button id="navigator-button"
                            aria-expanded="false"
                            aria-label="${gettext("Toggle document navigator")}"
                            title="${gettext("Document N̲avigator")}">
                            <span class="navigator-arrow-icon"><i class="fa-solid fa-table-cells"></i></span>
                        </button>
                        <div id="navigator"></div>
                        <div id="margin-box-filter"></div>
                    </div>
                    <div id="margin-box-container"><div></div></div>
                </div>
            </div>
            <div id="chat">
                <i class="resize-button fa-solid fa-angle-double-down"></i>
                <div id="chat-container"></div>
                <div id="messageform" contentEditable="true" class="empty"></div>
                <audio id="chat-notification">
                    <source src="${staticUrl("ogg/chat_notification.ogg")}" type="audio/ogg">
                </audio>
            </div>
        </div>
        <div id="unobtrusive-messages"></div>`
    }

    onResize(): void {
        if (!this.view || !this.mod.marginboxes) {
            // Editor not yet set up
            return
        }
        this.mod.marginboxes.updateDOM()
        this.mod.footnotes.layout.updateDOM()
        this.menu.toolbarViews?.forEach((view: any) => view.onResize())
    }

    onBeforeUnload(): boolean {
        if (this.app.isOffline()) {
            showSystemMessage(
                gettext(
                    "Changes you made to the document since going offline will be lost, if you choose to close/refresh the tab or close the browser."
                )
            )
            return true
        }
        this.close()
        return false
    }

    initEditor(): void {
        let setFocus = false
        this.view = new EditorView(
            this.dom.querySelector("#document-editable") as HTMLElement,
            {
                state: EditorState.create({
                    schema: this.schema
                }),
                handleDOMEvents: {
                    mousedown: (view, _event) => {
                        this.currentView = this.view
                        view.focus()
                        return false
                    },
                    focus: (view, _event) => {
                        if (!setFocus) {
                            this.currentView = this.view
                            // We focus once more, as focus may have disappeared due to
                            // disappearing placeholders.
                            setFocus = true
                            view.focus()
                            setFocus = false
                        }
                    }
                },
                dispatchTransaction: tr => {
                    const trackedTr = amendTransaction(
                        tr,
                        this.view.state,
                        this
                    )
                    const {state: newState, transactions} =
                        this.view.state.applyTransaction(trackedTr)
                    this.view.updateState(newState)
                    transactions.forEach(subTr => {
                        const footTr = subTr.getMeta("footTr")
                        if (footTr && footTr.steps.length) {
                            this.mod.footnotes.fnEditor.view.dispatch(footTr)
                        }
                    })
                    if (tr.steps.length) {
                        this.docInfo.updated = new Date()
                    }
                    if (
                        this.noCollabSave &&
                        tr.docChanged &&
                        !tr.getMeta("remote") &&
                        !tr.getMeta("noCollabConfirm")
                    ) {
                        // Local activity, including footnote edits forwarded
                        // by the footnote editor. Remote merges and the
                        // confirmation dispatch after a save are not edits.
                        this.noCollabSave.notifyEdit()
                    }
                    // Update the header bar to reflect any title changes
                    if (this.menu.headerView) {
                        this.menu.headerView.update()
                    }

                    this.mod.collab.doc.sendToCollaborators()
                }
            }
        )
        // The editor that is currently being edited in -- main or footnote editor
        this.currentView = this.view
        this.mod.citations.init()
        this.mod.footnotes.init()
        new ModDB(this)
        new ModCollab(this)
        new ModTrack(this)
        new ModMarginboxes(this)
        this.mod.marginboxes.init()
        new ModComments(this)
        new ModNavigator(this)
        this.mod.navigator.init()
        this.updateFixedChromeOffset()
        new ModGrammar(this)
    }

    /**
     * Publish the bottom edge of the sticky header + toolbar as
     * `--fw-toolbar-bottom` on the editor root. Narrow screens wrap the
     * toolbar, so fixed-position chrome (the margin-box column header and the
     * mobile navigator panel) anchors to this measured value instead of a
     * hard-coded pixel offset.
     */
    updateFixedChromeOffset(): void {
        const update = () => {
            const header = this.dom.querySelector("header") as HTMLElement
            const toolbar = this.dom.querySelector("#toolbar") as HTMLElement
            if (!header || !toolbar) {
                return
            }
            const bottom = Math.max(
                header.getBoundingClientRect().bottom,
                toolbar.getBoundingClientRect().bottom
            )
            this.dom.style.setProperty("--fw-toolbar-bottom", `${bottom}px`)
        }
        update()
        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(update)
            const headerEl = this.dom.querySelector("header")
            const toolbarEl = this.dom.querySelector("#toolbar")
            const headerbar = this.dom.querySelector("#headerbar")
            if (headerEl) observer.observe(headerEl)
            if (toolbarEl) observer.observe(toolbarEl)
            if (headerbar) observer.observe(headerbar)
        }
        // The toolbar wraps when the available width shrinks (container query),
        // which a ResizeObserver on the elements alone does not always catch on
        // the first paint after a breakpoint change.
        window.addEventListener("resize", update)
        window.addEventListener("load", update)
        // Web fonts change the header height after the first paint, so the
        // initial measurement is too small until they are ready.
        if (typeof document !== "undefined" && document.fonts) {
            document.fonts.ready.then(update).catch(() => {})
        }
        requestAnimationFrame(update)
        // A few delayed passes cover late layout (collab-driven header
        // rendering, participants list, font swap) without an ongoing loop.
        for (const delay of [50, 200, 500, 1000]) {
            setTimeout(update, delay)
        }
    }

    async activateFidusPlugins(): Promise<void> {
        if (this.plugins) {
            // Plugins have been activated already
            return
        }
        // Add plugins.
        this.plugins = {}

        await Promise.all(
            this.editorPlugins.map(([app, plugin]) => {
                if (!this.app.settings.APPS.includes(app)) {
                    return Promise.resolve()
                }
                return Promise.all(
                    Object.values(plugin).map(pluginExport => {
                        if (typeof pluginExport === "function") {
                            const name = (pluginExport as any).name
                            this.plugins![name] = new (pluginExport as any)(
                                this
                            )
                            return (
                                this.plugins![name].init() || Promise.resolve()
                            )
                        }
                        return Promise.resolve()
                    })
                )
            })
        )
    }

    // Collect all components of the current doc. Needed for saving and export
    // filters
    getDoc(options: {use_current_view?: boolean; changes?: string} = {}): any {
        const doc =
            this.app.isOffline() || Boolean(options.use_current_view)
                ? (this.view as any).docView.node
                : this.docInfo.confirmedDoc
        const pmDoc =
            options.changes === "acceptAllNoInsertions"
                ? acceptAllNoInsertions(doc)
                : doc

        let title = ""
        ;(pmDoc.firstChild as any).forEach((child: any) => {
            if (
                !child.marks.find((mark: any) => mark.type.name === "deletion")
            ) {
                title += child.textContent
            }
        })
        return {
            content: pmDoc.toJSON(),
            settings: getSettings(pmDoc),
            title: title.substring(0, 255),
            path: this.docInfo.path,
            version: this.docInfo.version,
            comments: this.mod.comments.store.comments,
            id: this.docInfo.id,
            updated: this.docInfo.updated
        }
    }

    /**
     * Find the element (or window) that actually scrolls the editor content.
     * In full-page mode `body.fw-editor` gets `height: 100vh` and
     * `overflow-y: auto` (via `fw-scrollable`), so `document.body` — not
     * `window` — is the scroll container. Embedded hosts may scroll an inner
     * editor element or an outer host container instead.
     */
    getScrollContainer(startEl?: HTMLElement | null): HTMLElement | Window {
        const start = startEl || (this.view?.dom as HTMLElement) || this.dom
        for (let el: HTMLElement | null = start; el; el = el.parentElement) {
            if (el === document.documentElement) {
                break
            }
            const style = window.getComputedStyle(el)
            if (
                style.overflowY !== "visible" &&
                style.overflowY !== "clip" &&
                el.clientHeight > 0 &&
                el.scrollHeight > el.clientHeight
            ) {
                return el
            }
        }
        return window
    }

    /**
     * Scroll a container (element or window) vertically by `top` pixels.
     */
    private scrollContainerBy(
        scroller: HTMLElement | Window,
        top: number
    ): void {
        if (!top || !isFinite(top) || Math.abs(top) < 1) {
            return
        }
        scroller.scrollBy({
            left: 0,
            top,
            behavior: "smooth"
        } as ScrollToOptions)
    }

    /**
     * Scroll the active scroll container vertically by `delta` pixels.
     */
    scrollByDelta(delta: number, startEl?: HTMLElement | null): void {
        this.scrollContainerBy(this.getScrollContainer(startEl), delta)
    }

    /**
     * Scroll an element into view just below the fixed editor header.
     */
    private scrollElementBelowHeader(el: HTMLElement): void {
        const scroller = this.getScrollContainer(el)
        const header = this.dom.querySelector("header") as HTMLElement | null
        const headerBottom = header ? header.getBoundingClientRect().bottom : 0
        const scrollerTop =
            scroller === window
                ? 0
                : (scroller as HTMLElement).getBoundingClientRect().top
        const topOffset = Math.max(headerBottom, scrollerTop) + 10
        this.scrollContainerBy(
            scroller,
            el.getBoundingClientRect().top - topOffset
        )
    }

    scrollIdIntoView(id: string): void {
        if (!id) {
            return
        }
        let foundPos: number | false = false
        let view: EditorView

        const searchDoc = (
            doc: ProseMirrorNode,
            editorView: EditorView
        ): void => {
            doc.descendants((node, pos) => {
                if (foundPos !== false) {
                    return false
                } else if (
                    node.attrs?.id === id &&
                    ((node.type as any).groups?.includes("heading") ||
                        [
                            "title",
                            "figure",
                            "table",
                            "code_block",
                            "bullet_list",
                            "ordered_list"
                        ].includes(node.type.name))
                ) {
                    foundPos = node.isTextblock ? pos + 1 : pos
                    view = editorView
                } else {
                    const anchorMark = node.marks.find(
                        mark => mark.type.name === "anchor"
                    )
                    if (anchorMark?.attrs.id === id) {
                        foundPos = pos + 1
                        view = editorView
                    }
                }
                return undefined
            })
        }

        searchDoc(this.view.state.doc, this.view)
        if (foundPos === false && this.mod.footnotes?.fnEditor?.view) {
            const fnView = this.mod.footnotes.fnEditor.view as EditorView
            searchDoc(fnView.state.doc, fnView)
        }
        if (foundPos !== false) {
            this.scrollPosIntoView(foundPos, view!)
        }
    }

    scrollPosIntoView(pos: number, view: EditorView): void {
        const $pos = view.state.doc.resolve(pos)
        view.dispatch(view.state.tr.setSelection(Selection.near($pos, 1)))
        view.focus()
        const scroller = this.getScrollContainer(view.dom as HTMLElement)
        const header = this.dom.querySelector("header") as HTMLElement | null
        const headerBottom = header ? header.getBoundingClientRect().bottom : 0
        const scrollerTop =
            scroller === window
                ? 0
                : (scroller as HTMLElement).getBoundingClientRect().top
        const topMenuHeight = Math.max(headerBottom, scrollerTop) + 10
        let targetTop = view.coordsAtPos(pos).top
        const domNode = view.domAtPos(pos).node
        const domEl = (
            domNode.nodeType === 1 ? domNode : domNode.parentElement
        ) as HTMLElement | null
        if (domEl) {
            const rect = domEl.getBoundingClientRect()
            if (rect.height > 0 || rect.top !== 0) {
                targetTop = rect.top
            }
        }
        const distanceFromTop = targetTop - topMenuHeight
        this.scrollContainerBy(scroller, distanceFromTop)
    }

    scrollBibliographyIntoView(): void {
        const bibliographyHeaderEl = document.querySelector(
            "h1.doc-bibliography-header"
        ) as HTMLElement | null
        if (!bibliographyHeaderEl) {
            return
        }
        this.scrollElementBelowHeader(bibliographyHeaderEl)
    }
}

export type {
    EditorDocumentApi,
    EditorDocumentImportApi,
    EditorContactsApi,
    EditorFeedbackApi,
    HostFileMenuItem,
    HostMenuContribution
} from "./types.js"
// Exported so a host can surface the ignored-words dialog from its own UI.
// The editor reaches it through the Settings menu; a host with its own menu
// entry (the desktop application's Preferences dialog) needs the same dialog.
export {DialogIgnoredWords} from "./grammar/ignored_words_dialog.js"
export {createStaticEditor} from "./static_editor.js"
export type {StaticEditorConfig} from "./static_editor.js"
export {createStaticApp} from "./static_app.js"
export type {
    StaticAppConfig,
    StaticDocumentStyle,
    StaticExportTemplate,
    StaticDocumentTemplate
} from "./static_app.js"
