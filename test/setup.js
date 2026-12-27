import {Window} from "happy-dom"

const window = new Window()
const document = window.document

globalThis.window = window
globalThis.document = document
globalThis.HTMLElement = window.HTMLElement
globalThis.HTMLInputElement = window.HTMLInputElement
globalThis.HTMLSelectElement = window.HTMLSelectElement
globalThis.HTMLTextAreaElement = window.HTMLTextAreaElement
globalThis.HTMLButtonElement = window.HTMLButtonElement
globalThis.HTMLDivElement = window.HTMLDivElement
globalThis.Node = window.Node
globalThis.Element = window.Element
globalThis.Event = window.Event
globalThis.CustomEvent = window.CustomEvent
globalThis.MouseEvent = window.MouseEvent
globalThis.KeyboardEvent = window.KeyboardEvent
globalThis.DOMParser = window.DOMParser
globalThis.XMLSerializer = window.XMLSerializer
globalThis.getComputedStyle = () => ({})
globalThis.URL = window.URL
globalThis.Blob = window.Blob
globalThis.File = window.File
globalThis.FileReader = window.FileReader
globalThis.MutationObserver = window.MutationObserver
globalThis.ResizeObserver = window.ResizeObserver
globalThis.IntersectionObserver = window.IntersectionObserver
Object.defineProperty(globalThis, "navigator", {
    value: {userAgent: "node", language: "en-US", platform: "Linux"},
    configurable: true
})
globalThis.location = {
    href: "http://localhost/",
    protocol: "http:",
    hostname: "localhost"
}
globalThis.requestAnimationFrame = cb => setTimeout(cb, 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.gettext = msgid => msgid
globalThis.staticUrl = path => path
globalThis.interpolate = (fmt, args, named = false) => {
    // The host page's interpolate (Django jsi18n) supports both positional
    // %s and, with `named`, %(key)s placeholders. Mirror that here.
    if (named) {
        return fmt.replace(/%\((\w+)\)s/g, (match, key) => {
            const value = args[key]
            return value !== undefined ? String(value) : match
        })
    }
    let index = 0
    return fmt.replace(/%s/g, () => {
        const value = args[index++]
        return value !== undefined ? String(value) : ""
    })
}
