import {test, expect, type Page} from "@playwright/test"

/**
 * Regression tests for navigating to headings via the document navigator.
 *
 * In full-page mode `.fw-editor` is <body class="fw-editor fw-scrollable">
 * with `height: 100vh` and `overflow-y: auto`, so document.body — not window —
 * is the scroll container. Clicking a navigator link used to call
 * window.scrollBy() (a no-op on window) and then focus() the link inside the
 * sticky navigator (scrolling the document back to the link's layout
 * position). The URL hash was still updated via the links state plugin's
 * history.replaceState(), producing a #H... URL without any scrolling.
 */

async function openEditorWithLongDoc(page: Page): Promise<void> {
    await page.setViewportSize({width: 1400, height: 900})
    await page.goto("/editor/?autostart=1")
    await page.waitForFunction(
        () => window.demoEditor !== undefined,
        undefined,
        {
            timeout: 90000
        }
    )
    await page.waitForFunction(
        () =>
            (window.demoEditor as any).mod?.collab?.doc?.initialDocLoaded ===
            true,
        undefined,
        {timeout: 90000}
    )

    await page.evaluate(() => {
        const ed = window.demoEditor
        const schema = ed.view.state.schema
        const nodes = []
        for (let i = 0; i < 40; i++) {
            nodes.push(
                schema.nodes.heading1.create(
                    {id: `H${1000 + i}`},
                    schema.text(`Heading number ${i}`)
                )
            )
            for (let j = 0; j < 6; j++) {
                nodes.push(
                    schema.nodes.paragraph.create(
                        null,
                        schema.text(
                            `Paragraph ${j} under heading ${i}. `.repeat(20)
                        )
                    )
                )
            }
        }
        let insertPos: number | null = null
        ed.view.state.doc.descendants((node, pos) => {
            if (
                insertPos === null &&
                node.type.name === "richtext_part" &&
                !node.attrs.hidden
            ) {
                insertPos = pos + node.nodeSize - 1
                return false
            }
            return insertPos === null
        })
        if (insertPos !== null) {
            ed.view.dispatch(ed.view.state.tr.insert(insertPos, nodes))
        }
    })

    await page.waitForSelector("h1#H1030", {timeout: 15000})
}

async function expectHeadingBelowHeader(page: Page, id: string): Promise<void> {
    await expect
        .poll(
            () =>
                page.evaluate(targetId => {
                    const h = document.querySelector(
                        `h1#${targetId}`
                    ) as HTMLElement | null
                    const header = document.querySelector(
                        ".fw-editor header"
                    ) as HTMLElement | null
                    if (!h || !header) {
                        return false
                    }
                    const rect = h.getBoundingClientRect()
                    const headerBottom = header.getBoundingClientRect().bottom
                    const offset = rect.top - headerBottom
                    return offset > 0 && offset < 40
                }, id),
            {timeout: 10000}
        )
        .toBe(true)
}

test("clicking a heading in the navigator scrolls the document to it", async ({
    page
}) => {
    await openEditorWithLongDoc(page)

    await page.click("#navigator-button")
    await page.waitForSelector('#navigator-list a[href="#H1030"]')

    const targetBefore = await page.evaluate(() => {
        const h = document.querySelector("h1#H1030") as HTMLElement
        return {top: h.getBoundingClientRect().top}
    })
    expect(targetBefore.top).toBeGreaterThan(2000)

    await page.click('#navigator-list a[href="#H1030"]')

    // Heading box sits just below the fixed header, body scrolled, hash set,
    // and keyboard focus stays on the navigator link.
    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const h = document.querySelector("h1#H1030") as HTMLElement
                    const header = document.querySelector(
                        ".fw-editor header"
                    ) as HTMLElement
                    const offset =
                        h.getBoundingClientRect().top -
                        header.getBoundingClientRect().bottom
                    return (
                        document.body.scrollTop > 5000 &&
                        offset > 0 &&
                        offset < 40 &&
                        window.location.hash === "#H1030" &&
                        document.activeElement?.tagName === "A"
                    )
                }),
            {timeout: 10000}
        )
        .toBe(true)
})

test("subsequent navigator clicks scroll down, back up, and to title", async ({
    page
}) => {
    await openEditorWithLongDoc(page)

    await page.click("#navigator-button")
    await page.waitForSelector('#navigator-list a[href="#H1035"]')

    await page.click('#navigator-list a[href="#H1035"]')
    await expectHeadingBelowHeader(page, "H1035")

    await page.click('#navigator-list a[href="#H1003"]')
    await expectHeadingBelowHeader(page, "H1003")

    await page.click('#navigator-list a[href="#title"]')
    await expect
        .poll(() => page.evaluate(() => document.body.scrollTop))
        .toBeLessThan(200)
})

test("opening navigator does not change the document scroll position", async ({
    page
}) => {
    await openEditorWithLongDoc(page)

    await page.evaluate(() => {
        document.body.scrollTo({
            top: 3000,
            left: 0,
            behavior: "instant" as ScrollBehavior
        })
    })
    const before = await page.evaluate(() => document.body.scrollTop)
    expect(before).toBeGreaterThan(2500)

    await page.click("#navigator-button")
    await expect(page.locator("#navigator")).toHaveClass(/opened/)

    const after = await page.evaluate(() => document.body.scrollTop)
    expect(Math.abs(after - before)).toBeLessThan(5)
})

test("scrollIdIntoView (deep links and internal links) scrolls the editor container", async ({
    page
}) => {
    await openEditorWithLongDoc(page)

    await page.evaluate(() => {
        window.demoEditor.scrollIdIntoView("H1025")
    })
    await expectHeadingBelowHeader(page, "H1025")

    // Also verify nested scroll containers are preferred over window/body.
    const nestedInfo = await page.evaluate(() => {
        const ed = window.demoEditor
        const outer = document.createElement("div")
        outer.style.height = "200px"
        outer.style.overflowY = "auto"
        const inner = document.createElement("div")
        inner.style.height = "1000px"
        outer.appendChild(inner)
        document.body.appendChild(outer)
        try {
            const found = (ed as any).getScrollContainer(inner)
            return {isOuter: found === outer}
        } finally {
            outer.remove()
        }
    })
    expect(nestedInfo.isOuter).toBe(true)
})
