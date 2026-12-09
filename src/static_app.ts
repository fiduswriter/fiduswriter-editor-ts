import type {CSL, EditorImageDB, HostMenuContribution} from "./types.js"
import {BibliographyDB} from "@fiduswriter/bibliography-manager/database"
import type {BibliographyApi} from "@fiduswriter/bibliography-manager"
import {ImageDB} from "@fiduswriter/image-manager/database"
import type {ImageApi} from "@fiduswriter/image-manager"
import type {Image, SaveImageResponse} from "@fiduswriter/image-manager/types"
import {FW_DOCUMENT_VERSION} from "@fiduswriter/document/schema"
import {extractTemplate} from "@fiduswriter/document/importer/native/extract_template"

import type {
    EditorApp,
    EditorContactsApi,
    EditorDocumentApi,
    EditorDocumentImportApi
} from "./types.js"
import type {PollingOptions} from "./no_collab_save/scheduling.js"

export interface StaticDocumentStyle {
    title: string
    slug: string
    contents: string
    documentstylefile_set: Array<[string, string]>
}

export interface StaticExportTemplate {
    title: string
    file_type: string
    template_file: string
}

export interface StaticDocumentTemplate {
    title: string
}

export interface StaticAppConfig {
    /** Locale code used by the editor, e.g. "en". */
    locale: string
    /** gettext function for UI strings. */
    gettext: (msgid: string) => string
    /** CSL engine instance. */
    csl: CSL
    /**
     * Function returning the document payload the editor should load.
     * Called whenever the editor refreshes document data from the server.
     */
    documentData: () => Promise<{
        doc: Record<string, unknown>
        doc_info: Record<string, unknown>
        time: number
    }>
    /**
     * Optional callback returning the current document content node.
     * Used by File > Download to extract a template definition from the document.
     */
    getDocContent?: () => Record<string, unknown> | undefined
    /** Initial image entries keyed by image id. */
    initialImages?: Record<number, Image>
    /** Document styles available for the document template. */
    documentStyles?: StaticDocumentStyle[]
    /** Export templates available for the document template. */
    exportTemplates?: StaticExportTemplate[]
    /** Document templates keyed by import id. */
    documentTemplates?: Record<string, StaticDocumentTemplate>
    /** Optional override for the template API response. */
    getTemplateForDoc?: (
        docId: string | number,
        token: string | false
    ) => Promise<Record<string, unknown>>
    /** Application name. */
    appName?: string
    /** Routes table used by the app router. */
    routes?: Record<string, {app: string}>
    /**
     * Optional handler called when the editor tries to save the document.
     * Defaults to a no-op that returns version 0. Receives the editor's
     * save options (e.g. `keepalive` for unload saves) so hosts can forward
     * them to their transport.
     */
    onSaveDocument?: (
        data: Record<string, unknown>,
        options?: {keepalive?: boolean}
    ) => Promise<{
        json: Record<string, unknown>
        status: number
    }>
    /**
     * Editor save mode:
     * - "external" (default): the host drives saving through
     *   `onSaveDocument`; no autosave runs inside the editor.
     * - "direct": the editor autosaves with an adaptive cadence (frequent
     *   while editing, slower while idle/blurred, paused while hidden or
     *   offline) via the `saveDocument` connector. `onSaveDocument` is used
     *   as the save connector and should return `{json: {version}, status}`
     *   (or `{json, status: 409}` on version conflict, which triggers the
     *   built-in merge).
     */
    saveMode?: "external" | "direct"
    /**
     * Optional overrides for the direct-save polling/autosave cadence.
     * Defaults: 10 s while editing, idle ramp 20/40/80 s up to 120 s,
     * blurred up to 300 s, paused while hidden with a 5-minute safety
     * probe. See `no_collab_save/scheduling.ts` for all fields.
     */
    savePolling?: Partial<PollingOptions>
    /**
     * Whether to show the file-menu items that require a Fidus Writer
     * backend (Share, Save snapshot, Create copy). Defaults to `true`.
     * Standalone hosts (embedded editor without a backend) set this to
     * `false` to match the behavior of a normal external-mode editor.
     */
    fileMenuItems?: boolean
    /**
     * Host contributions to any of the editor's menus, or whole new
     * top-level menus. See {@link HostMenuContribution}: extend an existing
     * menu by its id ("file", "settings", "tools", "help", ...) or create a
     * menu of the host's own by adding a `menuTitle`. The desktop application
     * uses this for New…, Open… and Save as… in the File menu and for "User
     * preferences" at the end of the Settings menu.
     *
     * An entry whose `id` matches an existing one replaces it, so rebuilding
     * the menu does not accumulate duplicates.
     */
    extraMenuItems?: HostMenuContribution[]
    /**
     * The application version, shown in the About dialog under Help. The
     * Fidus Writer server passes its own version through the page settings;
     * a standalone host passes the version of the application it embeds the
     * editor into. Omitted means the About dialog shows no version line.
     */
    version?: string
    /**
     * URL of a logo to show at the head of the editor's header, before the
     * document title.
     *
     * The editor has no branding of its own — the Django backend puts its logo
     * in the page chrome around the editor — so a standalone or embedded host
     * supplies one. Omitted or empty means no logo element is rendered, rather
     * than an empty one.
     */
    logoUrl?: string
    /**
     * The pagination engine used by the print and PDF exporters
     * ("paginate-for-print" or "vivliostyle-pdf"). The host must also
     * register the engine (see
     * `@fiduswriter/document/exporter/print/engines/`). Defaults to
     * "paginate-for-print".
     */
    printEngine?: string
    /**
     * Optional API connector overrides. When provided, these replace the
     * corresponding in-memory connectors, letting the editor talk to a real
     * backend (e.g. Django) instead of the static in-memory stores.
     */
    apiConnectors?: Partial<{
        document: EditorDocumentApi
        documentImport: EditorDocumentImportApi
        image: ImageApi
        bibliography: BibliographyApi
        contacts: EditorContactsApi
    }>
    /**
     * Optional user preferences that control inline editing helpers.
     * Recognized keys include `inline_references`, `inline_math`,
     * `grammar_check_continuous`, `grammar_check_ignored_words` and
     * `grammar_check_ignored_rules` (the latter two string arrays).
     */
    userPreferences?: Record<string, unknown>
    /**
     * Optional callbacks for persisting the per-user spell-checker
     * ignore lists when the user adds an ignored word/rule or edits the
     * lists in the "Ignored words" dialog. Without them the lists are
     * session-only.
     */
    onSaveIgnoredWords?: (words: string[]) => Promise<void>
    onSaveIgnoredRules?: (rules: string[]) => Promise<void>
}

interface StoredImage {
    id: number
    title: string
    file_type: string
    image: string
    thumbnail?: string
    width: number
    height: number
    added: number
    cats: number[]
    copyright: Image["copyright"]
    [key: string]: unknown
}

function fileToDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = reject
        reader.readAsDataURL(file)
    })
}

function getImageDimensions(
    dataUrl: string
): Promise<{width: number; height: number}> {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve({width: img.width, height: img.height})
        img.onerror = reject
        img.src = dataUrl
    })
}

/**
 * Create an {@link EditorApp} for a statically served Fidus Writer editor.
 *
 * This wires up in-memory API connectors so that the editor can run without a
 * backend server. It is used by the standalone demo and can be used by any
 * static deployment of `@fiduswriter/editor`.
 */
export async function createStaticApp(
    config: StaticAppConfig
): Promise<EditorApp> {
    const documentStyles = config.documentStyles || []
    const exportTemplates = config.exportTemplates || []
    const documentTemplates = config.documentTemplates || {}

    // In-memory store for images uploaded during this session.
    const sessionImages: Record<number, StoredImage> = {}
    let nextImageId = 1

    if (config.initialImages) {
        Object.entries(config.initialImages).forEach(([id, image]) => {
            sessionImages[Number(id)] = image as StoredImage
        })
        // Advance the session id counter past the seeded ids so a new
        // upload cannot overwrite a seeded image.
        nextImageId = Math.max(0, ...Object.keys(sessionImages).map(Number)) + 1
    }

    async function storeImage(
        data: Record<string, unknown>,
        files: Record<string, unknown>
    ): Promise<StoredImage> {
        const id = data.id ? Number(data.id) : nextImageId++
        const existing = sessionImages[id]
        const file =
            (files?.image as {file?: Blob})?.file ??
            (files?.image as Blob) ??
            (data.image as Blob)

        let imageUrl = existing?.image ?? ""
        let fileType = existing?.file_type ?? "png"
        let width = existing?.width ?? 0
        let height = existing?.height ?? 0

        if (file) {
            imageUrl = await fileToDataUrl(file)
            fileType =
                (data.original_file_type as string) ||
                (file as File).type ||
                "image/png"
            const dimensions = await getImageDimensions(imageUrl)
            width = dimensions.width
            height = dimensions.height
        }

        const image: StoredImage = {
            id,
            title: (data.title as string) || existing?.title || "",
            file_type: fileType,
            image: imageUrl,
            width,
            height,
            added: existing?.added || Date.now(),
            cats: (data.cats as number[]) || existing?.cats || [],
            copyright: (data.copyright as Image["copyright"]) ||
                existing?.copyright || {freeToRead: true, licenses: []}
        }
        sessionImages[id] = image
        return image
    }

    const defaultGetTemplateForDoc = async () => {
        const docContent = config.getDocContent?.() as
            Record<string, unknown> | undefined
        const template = docContent
            ? extractTemplate(docContent as unknown as any)
            : null
        const title =
            ((docContent as any)?.attrs?.template as string) ||
            ((template as any)?.content?.attrs?.template as string) ||
            ""
        return {
            json: {
                id: 1,
                title,
                content: template?.content ?? {},
                doc_version: FW_DOCUMENT_VERSION,
                export_templates: exportTemplates.map(template => ({
                    fields: {
                        template_file: template.template_file,
                        file_type: template.file_type,
                        title: template.title
                    }
                })),
                document_styles: documentStyles.map(style => ({
                    fields: {
                        contents: style.contents,
                        slug: style.slug,
                        title: style.title,
                        documentstylefile_set: style.documentstylefile_set
                    }
                }))
            },
            status: 200
        }
    }

    const documentApi: EditorDocumentApi = {
        createDocument: async () => ({json: {id: 1}, status: 200}),
        getWebSocketBase: async () => ({json: {ws_base: ""}, status: 200}),
        getDocumentStyles: async () => ({
            json: {
                export_templates: exportTemplates,
                document_styles: documentStyles,
                document_templates: documentTemplates
            },
            status: 200
        }),
        getDocumentData: async () => {
            const data = await config.documentData()
            return {json: data, status: 200}
        },
        saveDocument: async (data, options) => {
            if (config.onSaveDocument) {
                return config.onSaveDocument(data, options)
            }
            return {json: {version: 0}, status: 200}
        },
        commentNotify: async () => Promise.resolve(),
        requestAccess: async () => ({json: {}, status: 200}),
        validateShareToken: async () => ({json: {}, status: 404}),
        listShareTokens: async () => ({json: [], status: 200}),
        createShareToken: async () => ({json: {}, status: 200}),
        revokeShareToken: async () => ({json: {}, status: 200}),
        getAccessRights: async () => ({json: {}, status: 200}),
        saveAccessRights: async () => Promise.resolve(),
        saveE2EEImage: async () => ({json: {}, status: 200}),
        deleteE2EEImage: async () => Promise.resolve(),
        uploadRevision: async () => Promise.resolve(),
        getTemplateForDoc: async (id, token) => {
            if (config.getTemplateForDoc) {
                return {
                    json: await config.getTemplateForDoc(id, token),
                    status: 200
                }
            }
            return defaultGetTemplateForDoc()
        }
    }

    const documentImportApi: EditorDocumentImportApi = {
        createDoc: async () => ({json: {id: 1}, status: 200}),
        saveImage: async (data, files) => {
            const image = await storeImage(
                data as Record<string, unknown>,
                (files as Record<string, unknown>) || {}
            )
            return {json: {id: image.id}, status: 200}
        },
        saveE2EEImage: async () => ({json: {}, status: 200}),
        saveDocument: async data => {
            if (config.onSaveDocument) {
                return config.onSaveDocument(data)
            }
            return {json: {version: 0}, status: 200}
        }
    }

    const imageApi: ImageApi = {
        getImages: async () => ({
            imageCategories: [],
            images: Object.values(sessionImages) as Image[]
        }),
        saveImage: async (data, files = {}) => {
            const image = await storeImage(
                data as Record<string, unknown>,
                files as Record<string, unknown>
            )
            return {
                errormsg: {},
                values: image
            } as SaveImageResponse
        },
        saveCategories: async () => ({entries: []}),
        renameImage: async (id, title) => {
            const image = sessionImages[id]
            if (image) {
                image.title = title
            }
            return {
                errormsg: {},
                values: image
            } as SaveImageResponse
        },
        deleteImages: async ids => {
            ids.forEach(id => delete sessionImages[id])
            return Promise.resolve()
        }
    }

    const bibliographyApi: BibliographyApi = {
        getDB: async () => ({
            bib_categories: [],
            bib_list: [],
            last_modified: -1,
            number_of_entries: 0,
            user_id: 1
        }),
        saveBibEntries: async tmpDB => ({
            id_translations: Object.keys(tmpDB).map(tmpId => [
                Number.parseInt(tmpId),
                Number.parseInt(tmpId)
            ])
        }),
        saveCategories: async () => ({entries: []}),
        deleteCategory: async () =>
            new Response(JSON.stringify({}), {status: 200}),
        deleteBibEntries: async () =>
            new Response(JSON.stringify({}), {status: 200})
    }

    const contactsApi: EditorContactsApi = {
        add: async () => ({json: {}, status: 200})
    }

    const appName = config.appName || "fiduswriter-static-editor"

    // Hosts may override individual connectors (e.g. to talk to a real
    // backend). Merge per-connector so that a host which only overrides some
    // methods of a connector (e.g. document.getDocumentData/saveDocument)
    // keeps the in-memory defaults for the rest (getDocumentStyles,
    // getTemplateForDoc, ...) instead of losing them.
    const overrides = config.apiConnectors || {}

    const app = {
        name: appName,
        routes: config.routes || {
            "": {app: "document"},
            document: {app: "document"}
        },
        goTo: () => {},
        isOffline: () => false,
        settings: {
            APPS: [appName],
            EDITOR_SAVE_MODE: config.saveMode ?? "external",
            SAVE_POLLING: config.savePolling,
            EDITOR_ONLY_MODE: true,
            E2EE_MODE: "disabled",
            LANGUAGE: config.locale,
            // Hosts without a Fidus Writer backend (embedded / standalone
            // editor) hide the file-menu items that need one: Share, Save
            // snapshot, Create copy.
            SHOW_FILE_MENU_ITEMS: config.fileMenuItems ?? true,
            // Read by the Editor constructor and spliced into the menus.
            EXTRA_MENU_ITEMS: config.extraMenuItems ?? [],
            // Shown by the About dialog (Help menu).
            VERSION: config.version,
            LOGO_URL: config.logoUrl ?? "",
            PRINT_ENGINE: config.printEngine
        },
        csl: config.csl,
        config: {
            user: {
                preferences: config.userPreferences ?? {}
            }
        },
        apiConnectors: {
            document: {...documentApi, ...overrides.document},
            documentImport: {...documentImportApi, ...overrides.documentImport},
            image: {...imageApi, ...overrides.image},
            bibliography: overrides.bibliography ?? bibliographyApi,
            contacts: overrides.contacts ?? contactsApi
        },
        saveIgnoredWords: config.onSaveIgnoredWords,
        saveIgnoredRules: config.onSaveIgnoredRules
    } as unknown as EditorApp

    const bibDB = new BibliographyDB(app as any)
    const imageDB = new ImageDB(app as any) as unknown as EditorImageDB
    imageDB.setImage = (_id: number, _data: Record<string, unknown>) => {}

    ;(app as any).bibDB = bibDB
    ;(app as any).imageDB = imageDB

    return app
}
