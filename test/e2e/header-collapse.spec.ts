import {test, expect, type Page} from "@playwright/test"

/**
 * Header collapse behavior (design 5 board 46 expanded, board 48 collapsed).
 *
 * Clicking #toggle-header-menu toggles headerbarModel.open and the
 * header-closed class on .fw-editor. In the collapsed state #document-logo,
 * #document-path-row and #document-heading are all hidden, leaving an 80px
 * grey header bar holding just the centred menu pill row (plus toggle, close
 * button and collaborator avatars aligned with it). #header-navigation must
 * stay visible and interactive so menus still open in the collapsed header
 * (board 58).
 */

async function openEditor(page: Page, width = 1400): Promise<void> {
    await page.setViewportSize({width, height: 900})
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
}

async function measureHeader(page: Page) {
    return page.evaluate(() => {
        const info = (s: string) => {
            const el = document.querySelector(s) as HTMLElement | null
            if (!el) {
                return null
            }
            const r = el.getBoundingClientRect()
            return {
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
                width: r.width,
                height: r.height,
                display: getComputedStyle(el).display
            }
        }
        const headerEl = document.querySelector(
            ".fw-editor header"
        ) as HTMLElement
        return {
            headerClosed: document
                .querySelector(".fw-editor")!
                .classList.contains("header-closed"),
            headerbar: info("#headerbar"),
            headerBottom: headerEl.getBoundingClientRect().bottom,
            logo: info("#document-logo"),
            pathRow: info("#document-path-row"),
            heading: info("#document-heading"),
            nav: info("#header-navigation"),
            toggle: info("#toggle-header-menu"),
            contentTop: info("#editor-content")?.top
        }
    })
}

test("collapsing hides logo, path row and heading and shows slim menu bar; expanding restores", async ({
    page
}) => {
    await openEditor(page, 1400)

    // Expanded (board 46): logo, path row and heading visible, toggle aligned
    // with the menu pill row inside the grey bar.
    await expect(page.locator("#document-logo")).toBeVisible()
    await expect(page.locator("#document-path-row")).toBeVisible()
    await expect(page.locator("#document-heading")).toBeVisible()
    await expect(page.locator("#header-navigation")).toBeVisible()

    const expanded = await measureHeader(page)
    expect(expanded.toggle).not.toBeNull()
    const expToggleCenter = (expanded.toggle!.top + expanded.toggle!.bottom) / 2
    const expNavCenter = (expanded.nav!.top + expanded.nav!.bottom) / 2
    expect(Math.abs(expToggleCenter - expNavCenter)).toBeLessThan(4)
    expect(expanded.toggle!.bottom).toBeLessThanOrEqual(
        expanded.headerbar!.bottom
    )
    expect(expanded.toggle!.bottom).toBeGreaterThan(
        expanded.headerbar!.bottom - 30
    )

    // Collapse (board 48): logo, path row and heading all hidden.
    await page.click("#toggle-header-menu")
    await expect(page.locator(".fw-editor")).toHaveClass(/header-closed/)
    await expect(page.locator("#document-logo")).toBeHidden()
    await expect(page.locator("#document-path-row")).toBeHidden()
    await expect(page.locator("#document-heading")).toBeHidden()
    await expect(page.locator("#header-navigation")).toBeVisible()
    await expect(page.locator("#toggle-header-menu")).toHaveAttribute(
        "aria-expanded",
        "false"
    )

    await expect
        .poll(async () => (await measureHeader(page)).headerbar!.height)
        .toBeLessThanOrEqual(82)

    const collapsed = await measureHeader(page)
    expect(collapsed.logo!.display).toBe("none")
    expect(collapsed.pathRow!.display).toBe("none")
    expect(collapsed.heading!.display).toBe("none")
    expect(collapsed.headerbar!.height).toBeGreaterThanOrEqual(78)

    // Menu pills horizontally centred in the bar (not shifted right by padding).
    const navCenter = (collapsed.nav!.left + collapsed.nav!.right) / 2
    expect(Math.abs(navCenter - 700)).toBeLessThan(5)

    // Toggle vertically aligned with menu pills and inside the grey bar.
    const toggleCenter = (collapsed.toggle!.top + collapsed.toggle!.bottom) / 2
    const collapsedNavCenter = (collapsed.nav!.top + collapsed.nav!.bottom) / 2
    expect(Math.abs(toggleCenter - collapsedNavCenter)).toBeLessThan(4)
    expect(collapsed.toggle!.bottom).toBeLessThanOrEqual(
        collapsed.headerbar!.bottom
    )

    // Document content and sticky margin-box chrome start below the fixed header + toolbar.
    expect(collapsed.contentTop!).toBeGreaterThanOrEqual(
        collapsed.headerBottom - 1
    )

    // Board 58: menu pills still open dropdown menus while collapsed.
    await page.locator("#header-navigation .header-nav-item").first().click()
    await expect(
        page.locator("#header-navigation .fw-pulldown.fw-open").first()
    ).toBeVisible()

    // Expand again: everything comes back.
    await page.click("#toggle-header-menu")
    await expect(page.locator(".fw-editor")).not.toHaveClass(/header-closed/)
    await expect(page.locator("#document-logo")).toBeVisible()
    await expect(page.locator("#document-path-row")).toBeVisible()
    await expect(page.locator("#document-heading")).toBeVisible()
    await expect(page.locator("#toggle-header-menu")).toHaveAttribute(
        "aria-expanded",
        "true"
    )
})

test("collapsed logo stays hidden and pills stay centred at container-query widths", async ({
    page
}) => {
    await openEditor(page, 1400)

    for (const width of [1200, 1000]) {
        await page.setViewportSize({width, height: 900})
        await page.waitForTimeout(200)
        await page.click("#toggle-header-menu")
        await expect(page.locator("#document-logo")).toBeHidden()
        await expect(page.locator("#document-path-row")).toBeHidden()
        await expect(page.locator("#document-heading")).toBeHidden()

        const m = await measureHeader(page)
        expect(m.headerbar!.height).toBeLessThanOrEqual(82)
        expect(m.headerbar!.right).toBeLessThanOrEqual(width + 1)
        const navCenter = (m.nav!.left + m.nav!.right) / 2
        expect(Math.abs(navCenter - width / 2)).toBeLessThan(5)

        await page.click("#toggle-header-menu")
        await expect(page.locator("#document-logo")).toBeVisible()
    }
})

test("sticky margin-box header sticks below fixed chrome when collapsed", async ({
    page
}) => {
    await openEditor(page, 1400)

    // Insert enough paragraphs to make the document scrollable.
    await page.evaluate(() => {
        const ed = window.demoEditor
        const schema = ed.view.state.schema
        const nodes = []
        for (let i = 0; i < 120; i++) {
            nodes.push(
                schema.nodes.paragraph.create(
                    null,
                    schema.text(`Filler paragraph ${i}. `.repeat(15))
                )
            )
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
    await page.waitForTimeout(300)

    await page.click("#toggle-header-menu")
    await expect(page.locator(".fw-editor")).toHaveClass(/header-closed/)

    const res = await page.evaluate(async () => {
        document.body.scrollTop = 1500
        await new Promise(resolve => setTimeout(resolve, 300))
        const header = document.querySelector(
            ".fw-editor header"
        ) as HTMLElement
        const mbox = document.querySelector("#margin-box-header") as HTMLElement
        return {
            bodyScrollTop: document.body.scrollTop,
            headerBottom: header.getBoundingClientRect().bottom,
            mboxTop: mbox.getBoundingClientRect().top
        }
    })

    expect(res.bodyScrollTop).toBeGreaterThan(1000)
    expect(res.mboxTop).toBeGreaterThanOrEqual(res.headerBottom - 2)
})
