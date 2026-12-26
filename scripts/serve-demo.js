#!/usr/bin/env node
// Build the demo site the same way Forgejo Pages does and serve it locally.
import {spawn} from "node:child_process"
import {createServer} from "node:http"
import * as fs from "node:fs/promises"
import {existsSync} from "node:fs"
import {extname, join, resolve} from "node:path"
import {fileURLToPath} from "node:url"

const __dirname = fileURLToPath(new URL(".", import.meta.url))
const ROOT = resolve(__dirname, "..")
const BUILD_DIR = join(ROOT, ".pages-build")

const MIME_TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".eot": "application/vnd.ms-fontobject",
    ".ogg": "audio/ogg",
    ".webmanifest": "application/manifest+json",
    ".gz": "application/gzip"
}

function run(command, args, env = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            stdio: "inherit",
            env: {...process.env, ...env},
            cwd: ROOT
        })
        child.on("close", code => {
            if (code === 0) {
                resolve()
            } else {
                reject(new Error(`Command failed with exit code ${code}`))
            }
        })
    })
}

async function ensureDir(dir) {
    await fs.mkdir(dir, {recursive: true})
}

async function copyCssFiles(sourceDir, destDir) {
    const entries = await fs.readdir(sourceDir)
    await Promise.all(
        entries
            .filter(name => name.endsWith(".css"))
            .map(name =>
                fs.copyFile(join(sourceDir, name), join(destDir, name))
            )
    )
}

async function buildDemo() {
    console.log("Cleaning build directory...")
    await fs.rm(BUILD_DIR, {recursive: true, force: true})
    await ensureDir(BUILD_DIR)

    console.log("Copying demo files...")
    await fs.cp(join(ROOT, "demo"), BUILD_DIR, {recursive: true})

    console.log("Bundling demos...")
    await run("node", [join(ROOT, "scripts", "build-demo.js")], {
        PAGES_BUILD_DIR: BUILD_DIR
    })

    console.log("Copying styles...")
    const cssDir = join(BUILD_DIR, "css")
    await ensureDir(cssDir)
    await copyCssFiles(join(ROOT, "node_modules", "fwtoolkit", "css"), cssDir)
    // Runtime component CSS is loaded via staticUrl("css/fwtoolkit/..."),
    // mirroring how the real app serves fwtoolkit assets.
    const fwtoolkitCssDir = join(cssDir, "fwtoolkit")
    await ensureDir(fwtoolkitCssDir)
    await copyCssFiles(
        join(ROOT, "node_modules", "fwtoolkit", "css"),
        fwtoolkitCssDir
    )
    await fs.copyFile(
        join(
            ROOT,
            "node_modules",
            "prosemirror-view",
            "style",
            "prosemirror.css"
        ),
        join(cssDir, "prosemirror.css")
    )
    const cropperCssSrc = join(
        ROOT,
        "node_modules",
        "cropperjs",
        "dist",
        "cropper.min.css"
    )
    if (existsSync(cropperCssSrc)) {
        await fs.copyFile(cropperCssSrc, join(cssDir, "cropper.min.css"))
    } else {
        // cropperjs v2+ renders its UI in shadow DOM and ships no stylesheet;
        // the demo pages still link ../css/cropper.min.css.
        await fs.writeFile(join(cssDir, "cropper.min.css"), "")
    }
    await copyCssFiles(join(ROOT, "css"), cssDir)
    await fs.copyFile(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "bibliography-manager",
            "css",
            "bibliography.css"
        ),
        join(cssDir, "bibliography.css")
    )
    // The image dialogs load their CSS at runtime via
    // ensureCSS(staticUrl("css/dialog_usermedia.css")).
    const imageManagerCssDir = join(
        ROOT,
        "node_modules",
        "@fiduswriter",
        "image-manager",
        "css"
    )
    if (existsSync(imageManagerCssDir)) {
        for (const entry of await fs.readdir(imageManagerCssDir)) {
            if (entry.endsWith(".css")) {
                await fs.copyFile(
                    join(imageManagerCssDir, entry),
                    join(cssDir, entry)
                )
            }
        }
    }
    // The document export stylesheet (css/document/document.css) and its
    // bundled Libertinus fallback fonts are provided by @fiduswriter/document.
    // The HTML/EPUB exporters fetch them via staticUrl("css/document/..."),
    // which the demo's staticUrl maps to this directory.
    const documentCssDir = join(cssDir, "document")
    await ensureDir(documentCssDir)
    await fs.cp(
        join(ROOT, "node_modules", "@fiduswriter", "document", "css"),
        documentCssDir,
        {recursive: true}
    )

    console.log("Copying static assets...")
    await fs.cp(join(ROOT, "static"), join(BUILD_DIR, "static"), {
        recursive: true
    })
    await fs.cp(join(ROOT, "demo", "static"), join(BUILD_DIR, "static"), {
        recursive: true
    })
    // vivliostyle-pdf fallback fonts + WOFF2 decoder wasm (bundled in
    // @fiduswriter/document) so the direct PDF export works in the demo.
    await ensureDir(join(BUILD_DIR, "static", "fonts"))
    await ensureDir(join(BUILD_DIR, "static", "woff2"))
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "document",
            "static-libs",
            "fonts"
        ),
        join(BUILD_DIR, "static", "fonts"),
        {recursive: true}
    )
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "document",
            "static-libs",
            "woff2"
        ),
        join(BUILD_DIR, "static", "woff2"),
        {recursive: true}
    )

    // The pagination polyfill the print and PDF exporters load into their
    // hidden iframe via staticUrl("paged/paged.polyfill.js"), which the demo's
    // staticUrl maps to static/paged/. Without it pagination never starts and
    // both Print and PDF export fail.
    //
    // Copy the directory wholesale so a rename of the file inside it keeps
    // working. Upstream paginate-for-print renamed its own dist file (1.1.0
    // paged.polyfill.js -> 1.1.1 paginate.polyfill.js), but
    // @fiduswriter/document still vendors it under static-libs/paged/ and
    // still requests that path, so the directory name here stays "paged".
    const pagedDir = join(BUILD_DIR, "static", "paged")
    await ensureDir(pagedDir)
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "document",
            "static-libs",
            "paged"
        ),
        pagedDir,
        {recursive: true}
    )
    const polyfill = join(pagedDir, "paged.polyfill.js")
    if (!existsSync(polyfill)) {
        throw new Error(
            `${polyfill} missing after copy — print and PDF export would 404.`
        )
    }
    console.log("Copied pagination polyfill ->", polyfill)

    console.log("Copying Font Awesome...")
    const faCssDir = join(BUILD_DIR, "css", "fontawesome", "css")
    const faFontsDir = join(BUILD_DIR, "css", "fontawesome", "webfonts")
    await ensureDir(faCssDir)
    await ensureDir(faFontsDir)
    await fs.copyFile(
        join(
            ROOT,
            "node_modules",
            "@fortawesome",
            "fontawesome-free",
            "css",
            "all.css"
        ),
        join(faCssDir, "all.css")
    )
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fortawesome",
            "fontawesome-free",
            "webfonts"
        ),
        faFontsDir,
        {recursive: true}
    )

    console.log("Copying MathLive assets...")
    const libsDir = join(BUILD_DIR, "css", "libs")
    await ensureDir(libsDir)
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "document",
            "static-libs",
            "css",
            "libs"
        ),
        libsDir,
        {recursive: true}
    )
    // The MathLive style bundle referenced by HTML exports (staticUrl("zip/…")).
    const zipDir = join(BUILD_DIR, "static", "zip")
    await ensureDir(zipDir)
    await fs.cp(
        join(
            ROOT,
            "node_modules",
            "@fiduswriter",
            "document",
            "static-libs",
            "zip"
        ),
        zipDir,
        {recursive: true}
    )

    console.log("Copying locales...")
    await fs.cp(join(ROOT, "locale"), join(BUILD_DIR, "locale"), {
        recursive: true
    })

    console.log("Copying spell/grammar language packs...")
    // The editor fetches packs at staticUrl("lingotweaker-packs/<pack>.pack.gz"),
    // which the demo's staticUrl maps under static/.
    const packsDir = join(BUILD_DIR, "static", "lingotweaker-packs")
    await ensureDir(packsDir)
    const nodeModulesDir = join(ROOT, "node_modules")
    for (const entry of await fs.readdir(nodeModulesDir)) {
        if (!entry.startsWith("lingotweaker-data-")) {
            continue
        }
        const packsSourceDir = join(nodeModulesDir, entry, "packs")
        if (!existsSync(packsSourceDir)) {
            continue
        }
        for (const packFile of await fs.readdir(packsSourceDir)) {
            if (packFile.endsWith(".pack.gz")) {
                await fs.copyFile(
                    join(packsSourceDir, packFile),
                    join(packsDir, packFile)
                )
            }
        }
    }

    console.log("Copying logo...")
    await fs.copyFile(join(ROOT, "logo.svg"), join(BUILD_DIR, "logo.svg"))
}

function serve() {
    const port = Number(process.env.PORT) || 8080

    const server = createServer(async (req, res) => {
        let url = new URL(req.url, `http://${req.headers.host}`).pathname
        if (url.endsWith("/")) {
            url += "index.html"
        }
        const filePath = join(BUILD_DIR, url)
        if (!filePath.startsWith(BUILD_DIR)) {
            res.writeHead(403)
            res.end("Forbidden")
            return
        }

        try {
            if (!existsSync(filePath)) {
                throw new Error("Not found")
            }
            const stat = await fs.stat(filePath)
            if (!stat.isFile()) {
                throw new Error("Not a file")
            }
            const file = await fs.open(filePath)
            const ext = extname(filePath)
            res.writeHead(200, {
                "Content-Type": MIME_TYPES[ext] || "application/octet-stream"
            })
            for await (const chunk of file.createReadStream()) {
                res.write(chunk)
            }
            res.end()
        } catch {
            res.writeHead(404)
            res.end("Not found")
        }
    })

    server.listen(port, () => {
        console.log(`Demo server running at http://localhost:${port}/editor/`)
        console.log("Press Ctrl+C to stop")
    })
}

await buildDemo()
serve()
