import {Dialog, gettext} from "fwtoolkit"

import type {Editor} from "../types.js"

/** A document style as the backend serialises it. */
export interface PreviewDocumentStyle {
    title: string
    slug: string
    /** The CSS of the style. */
    contents?: string
    /** The font files of the style as [url, filename] pairs. */
    documentstylefile_set?: Array<[string, string]>
}

/**
 * The document style preview.
 *
 * Picking a style in Settings ▸ Document Style opens this dialog, which
 * renders the current document with the candidate style applied. The style is
 * only committed when the user confirms.
 */
export class DocumentStylePreview {
    editor: Editor
    style: PreviewDocumentStyle
    dialog: InstanceType<typeof Dialog> | false
    /** The slug of the style that is currently applied. */
    previousSlug: string

    constructor(editor: Editor, style: PreviewDocumentStyle) {
        this.editor = editor
        this.style = style
        this.dialog = false
        this.previousSlug = editor.view.state.doc.attrs.documentstyle as string
    }

    /** The CSS of the style with the font files resolved to their URLs. */
    styleCSS(): string {
        const contents = this.style.contents || ""
        const files = this.style.documentstylefile_set || []
        return files.reduce((css, [url, filename]) => {
            return css.replace(
                new RegExp(`url\\(${filename}\\)`, "g"),
                `url(${url})`
            )
        }, contents)
    }

    /** The HTML of the document, as it is shown in the preview. */
    documentHTML(): string {
        const container = this.editor.view.dom as HTMLElement
        const clone = container.cloneNode(true) as HTMLElement
        // The preview shows the document content, not the editing furniture.
        clone
            .querySelectorAll("[contenteditable]")
            .forEach(element => element.removeAttribute("contenteditable"))
        return clone.innerHTML
    }

    /** Open the preview. */
    open(): void {
        const dialog = new Dialog({
            id: "document-style-preview",
            title: gettext("Document style"),
            width: 720,
            height: 620,
            scroll: true,
            buttonsTop: true,
            body: `<div class="document-style-preview">
                <div class="document-style-preview-sheet">
                    <style>${this.styleCSS()}</style>
                    <div class="user-contents">${this.documentHTML()}</div>
                </div>
            </div>`,
            buttons: [
                {
                    id: "document-style-preview-confirm",
                    text: gettext("Confirm"),
                    classes: "fw-green fw-dialog-button-primary",
                    click: () => {
                        dialog.close()
                        this.commit()
                    }
                },
                {
                    id: "document-style-preview-cancel",
                    text: gettext("Cancel"),
                    classes: "fw-dialog-button-link",
                    click: () => {
                        dialog.close()
                    }
                }
            ],
            onClose: () => this.editor.currentView?.focus()
        })
        this.dialog = dialog
        dialog.open()
    }

    /** Apply the style to the document. */
    commit(): void {
        this.editor.view.dispatch(
            this.editor.view.state.tr
                .setDocAttribute("documentstyle", this.style.slug)
                .setMeta("settings", true)
        )
    }
}
