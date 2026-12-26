// Document navigator regression tests:
// - Clicking a heading link must prevent native fragment navigation, delegate
//   to the editor's scrollIdIntoView(), and keep keyboard focus on the link
//   with {preventScroll: true}. A plain .focus() on a link inside the sticky
//   navigator scrolls the document back to the link's layout position and
//   cancels the smooth scroll to the heading.
// - scrollToActiveHeading() must scroll only #navigator-list, never the page.

import {
    describe,
    test,
    expect,
    jest,
    beforeAll,
    beforeEach
} from "@jest/globals"

let ModNavigator: any

beforeAll(async () => {
    await jest.unstable_mockModule("fwtoolkit", () => ({
        escapeText: (s: string) => s,
        findTarget: (
            event: Event,
            selector: string,
            el?: {target?: Element | null}
        ) => {
            const target =
                (event.target as Element | null)?.closest(selector) || null
            if (el) {
                el.target = target
            }
            if (target) {
                event.stopPropagation()
            }
            return !!target
        }
    }))
    ModNavigator = (await import("../dist/navigator/index.js")).ModNavigator
})

const makeEditor = (editorDom: HTMLElement) => ({
    dom: editorDom,
    mod: {},
    menu: {navigatorFilterModel: {content: []}},
    view: {
        state: {
            selection: {$head: {pos: 1}},
            doc: {descendants: () => {}}
        }
    },
    scrollIdIntoView: jest.fn(),
    scrollPosIntoView: jest.fn(),
    scrollBibliographyIntoView: jest.fn()
})

describe("ModNavigator", () => {
    let editorDom: HTMLElement

    beforeEach(() => {
        document.body.innerHTML = ""
        editorDom = document.createElement("div")
        editorDom.innerHTML = '<div id="navigator"></div>'
        document.body.appendChild(editorDom)
    })

    test("clicking a heading link scrolls via editor and focuses without scrolling page", () => {
        const editor = makeEditor(editorDom)
        const nav = new ModNavigator(editor)
        nav.init()

        const listEl = document.getElementById("navigator-list") as HTMLElement
        listEl.innerHTML =
            '<h2><a href="#H123">Target heading</a></h2><h2><a href="#H124">Other</a></h2>'

        const link = listEl.querySelector("a") as HTMLElement
        const focusSpy = jest.spyOn(link, "focus")

        const event = new MouseEvent("click", {
            bubbles: true,
            cancelable: true
        })
        const dispatched = link.dispatchEvent(event)

        expect(dispatched).toBe(false) // preventDefault() was called
        expect(event.defaultPrevented).toBe(true)
        expect(editor.scrollIdIntoView).toHaveBeenCalledWith("H123")
        expect(focusSpy).toHaveBeenCalledWith({preventScroll: true})
        expect(nav.lastSelectedTarget).toBe("H123")
        expect(
            (link.parentElement as HTMLElement).classList.contains(
                "active-heading"
            )
        ).toBe(true)
    })

    test("clicking bibliography link delegates to scrollBibliographyIntoView", () => {
        const editor = makeEditor(editorDom)
        const nav = new ModNavigator(editor)
        nav.init()

        const listEl = document.getElementById("navigator-list") as HTMLElement
        listEl.innerHTML = '<h1><a href="#bibliography">Bibliography</a></h1>'

        const link = listEl.querySelector("a") as HTMLElement
        link.dispatchEvent(
            new MouseEvent("click", {bubbles: true, cancelable: true})
        )
        expect(editor.scrollBibliographyIntoView).toHaveBeenCalled()
    })

    test("scrollToActiveHeading scrolls only the list container", () => {
        const editor = makeEditor(editorDom)
        const nav = new ModNavigator(editor)
        nav.init()

        const listEl = document.getElementById("navigator-list") as HTMLElement
        listEl.innerHTML = '<h2 class="active-heading"><a href="#H1">H</a></h2>'
        const activeHeading = listEl.querySelector(
            ".active-heading"
        ) as HTMLElement

        listEl.getBoundingClientRect = () =>
            ({top: 100, bottom: 300, height: 200}) as DOMRect
        activeHeading.getBoundingClientRect = () =>
            ({top: 400, bottom: 430, height: 30}) as DOMRect
        listEl.scrollTop = 0
        const scrollIntoViewSpy = jest.fn()
        activeHeading.scrollIntoView = scrollIntoViewSpy

        nav.scrollToActiveHeading()

        expect(listEl.scrollTop).toBe(130)
        expect(scrollIntoViewSpy).not.toHaveBeenCalled()
    })
})
