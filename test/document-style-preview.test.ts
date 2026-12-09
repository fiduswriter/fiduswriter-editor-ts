// The document style preview (design5 boards 52–55) renders the current
// document with the candidate style applied. The style is only committed when
// the user confirms.
import {describe, test, expect} from "@jest/globals"

import {DocumentStylePreview} from "../dist/dialogs/document_style_preview.js"

const makeEditor = () => {
    const dispatched: unknown[] = []
    const editor = {
        view: {
            state: {
                doc: {attrs: {documentstyle: "old-style"}},
                tr: {
                    setDocAttribute: function (
                        this: {name: string; value: string},
                        name: string,
                        value: string
                    ) {
                        this.name = name
                        this.value = value
                        return this
                    },
                    setMeta: function (this: {name: string; value: string}) {
                        return this
                    }
                }
            },
            dom: {
                innerHTML: "<h1>My document</h1>"
            },
            dispatch: (tr: unknown) => dispatched.push(tr)
        },
        currentView: {focus: () => {}}
    }
    return {editor, dispatched}
}

describe("DocumentStylePreview", () => {
    test("resolves the font files of the style to their URLs", () => {
        const {editor} = makeEditor()
        const preview = new DocumentStylePreview(editor as never, {
            title: "The Modern Standard",
            slug: "modern-standard",
            contents:
                "@font-face {font-family: 'X'; src: url(X-Regular.woff);}\n" +
                ".user-contents {font-family: 'X';}",
            documentstylefile_set: [
                ["/media/style-files/X-Regular.woff", "X-Regular.woff"]
            ]
        })

        const css = preview.styleCSS()
        expect(css).toContain("url(/media/style-files/X-Regular.woff)")
        expect(css).not.toContain("url(X-Regular.woff)")
    })

    test("commits the style", () => {
        const {editor, dispatched} = makeEditor()
        const preview = new DocumentStylePreview(editor as never, {
            title: "The Modern Standard",
            slug: "modern-standard"
        })

        preview.commit()

        expect(dispatched).toHaveLength(1)
        expect((dispatched[0] as {name: string; value: string}).name).toBe(
            "documentstyle"
        )
        expect((dispatched[0] as {name: string; value: string}).value).toBe(
            "modern-standard"
        )
    })
})
