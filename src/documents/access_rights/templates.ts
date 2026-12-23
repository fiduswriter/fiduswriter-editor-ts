import {escapeText} from "fwtoolkit"

interface Contact {
    id: number | string
    type: string
    name: string
    username?: string
    avatar?: string
}

/** One unified row of the "invite helpers" list. */
export interface AccessRightsRow extends Contact {
    rights: string
    shared: boolean
    wasCollaborator: boolean
    /** Localized label of `rights`, shown as the rights button tooltip. */
    rightLabel?: string
}

interface ShareToken {
    id: number | string
    expires_at?: string
    note?: string
    rights: string
    share_url: string
}

/**
 * Design 5 (screen 16): a two-segment icon switch that toggles between the
 * "Access Rights" (people) panel and the "Share link" panel. The active
 * segment is a dark half-pill; a dark tooltip below the segment names the
 * current mode.
 */
export const modeSwitchTemplate = () =>
    `<div class="fw-ar-mode-switch" role="tablist">
        <button type="button" class="fw-ar-mode-btn fw-ar-mode-active" data-mode="people" id="ar-mode-people" role="tab" aria-selected="true" aria-controls="ar-panel-people" aria-label="${gettext("Access Rights")}">
            <i class="fa-solid fa-key" aria-hidden="true"></i>
        </button>
        <button type="button" class="fw-ar-mode-btn" data-mode="sharelink" id="ar-mode-sharelink" role="tab" aria-selected="false" aria-controls="ar-panel-sharelink" aria-label="${gettext("Share link")}">
            <i class="fa-brands fa-git-alt" aria-hidden="true"></i>
        </button>
    </div>`

/** The "invite helpers" panel: header row, unified contact list, share-link CTA. */
export const peoplePanelTemplate = ({
    rowsHtml,
    addContactLabel
}: {
    rowsHtml: string
    addContactLabel: string
}) =>
    `<div class="fw-ar-list-header">
        <span class="fw-ar-list-title">${gettext("Invite helpers (from contacts)")}</span>
        <button type="button" class="fw-ar-sort-btn" title="${gettext("Sort")}" aria-label="${gettext("Sort")}">
            <i class="fa-solid fa-sort" aria-hidden="true"></i>
        </button>
        <button type="button" class="fw-button fw-light fw-square fw-add-button" title="${escapeText(addContactLabel)}" aria-label="${escapeText(addContactLabel)}">
            <i class="fa-solid fa-plus" aria-hidden="true"></i>
        </button>
    </div>
    <div class="fw-ar-list" id="share-contact">
        ${rowsHtml}
    </div>
    <div class="fw-ar-footer">
        <button type="button" class="fw-button fw-green" id="ar-show-sharelink">
            ${gettext("Share link")}
        </button>
    </div>`

/** A single row of the unified contact/collaborator list. */
export const contactRowTemplate = ({
    id,
    type,
    name,
    username,
    rights,
    shared,
    wasCollaborator,
    rightLabel
}: AccessRightsRow) => {
    const inputId = `ar-check-${type}-${id}`
    const subName = username && username !== name ? ` (${username})` : ""
    return `<div class="fw-ar-row fw-collaborator-tr" id="collaborator-${type}-${id}" data-type="${type}" data-id="${id}" data-rights="${rights}" data-shared="${shared}" data-was-collaborator="${wasCollaborator}" data-sort-name="${escapeText(name || "")}">
        <input type="checkbox" class="fw-check fw-ar-check" id="${inputId}" data-type="${type}" data-id="${id}"${shared ? " checked" : ""} aria-label="${escapeText(name || "")}">
        <label for="${inputId}" aria-hidden="true"></label>
        <label for="${inputId}" class="fw-ar-name-label"><span class="fw-ar-name">${escapeText(name || "")}</span><span class="fw-ar-subname">${escapeText(subName)}</span></label>
        <button type="button" class="fw-ar-right-btn edit-right-wrapper" title="${escapeText(rightLabel || rights)}" aria-label="${escapeText(rightLabel || rights)}"${shared ? "" : " hidden"}>
            <i class="fw-icon-access-right icon-access-${rights}"></i>
            <i class="fa-solid fa-caret-down edit-right" aria-hidden="true"></i>
        </button>
    </div>`
}

/** The share-link panel: token list plus the create button. */
export const shareLinkPanelTemplate = () =>
    `<div id="share-token-list">
        <p class="fw-ar-loading">${gettext("Loading…")}</p>
    </div>
    <button type="button" class="fw-button fw-green" id="create-share-token-btn">
        <i class="fa-solid fa-plus" aria-hidden="true"></i>&nbsp;${gettext("Create new share link")}
    </button>`

/** The list of active share-link tokens for a single document */
export const shareTokenListTemplate = ({tokens}: {tokens: ShareToken[]}) => {
    if (!tokens.length) {
        return `<p class="fw-ar-no-tokens">${gettext("No active share links yet.")}</p>`
    }
    return tokens.map(token => shareTokenRowTemplate({token})).join("")
}

/** A single share-link token row */
export const shareTokenRowTemplate = ({token}: {token: ShareToken}) => {
    const expiry = token.expires_at
        ? escapeText(token.expires_at.slice(0, 10))
        : gettext("never")
    const note = token.note ? escapeText(token.note) : ""
    return `<div class="share-token-row" data-token-id="${token.id}">
        <div class="share-token-meta">
            <span class="share-token-rights fw-bold">${escapeText(token.rights)}</span>
            <span class="share-token-expiry">&nbsp;·&nbsp;${gettext("expires")}: ${expiry}</span>
            ${note ? `<span class="share-token-note">&nbsp;·&nbsp;${note}</span>` : ""}
        </div>
        <div class="share-token-url-row">
            <input class="share-token-url-input" type="text" readonly value="${escapeText(token.share_url)}" />
            <button class="fw-button fw-light copy-share-token-btn" data-url="${escapeText(token.share_url)}" title="${gettext("Copy link")}">
                <i class="fa-solid fa-copy"></i>
            </button>
            <button class="fw-button fw-light revoke-share-token-btn" data-token-id="${token.id}" title="${gettext("Revoke")}">
                <i class="fa-solid fa-trash-alt"></i>
            </button>
        </div>
    </div>`
}

/** Sub-dialog for creating a new share link */
export const createShareTokenDialogTemplate = (
    e2ee = false,
    documentPassword = ""
) =>
    `<table class="fw-dialog-table">
        <tbody>
            <tr>
                <th><label for="share-token-rights">${gettext("Rights")}</label></th>
                <td class="fw-entry-field">
                    <select id="share-token-rights" class="fw-button fw-light fw-large">
                        ${
                            e2ee
                                ? `<option value="read">${gettext("Read only")}</option>
                               <option value="read-without-comments">${gettext("Read only (no comments)")}</option>
                               <option value="write">${gettext("Write")}</option>`
                                : `<option value="read">${gettext("Read only")}</option>
                               <option value="read-without-comments">${gettext("Read only (no comments)")}</option>
                               <option value="review">${gettext("Comment only (no comments of others)")}</option>
                               <option value="review-tracked">${gettext("Write tracked only (no comments of others)")}</option>
                               <option value="comment">${gettext("Comment only")}</option>
                               <option value="write">${gettext("Write")}</option>
                               <option value="write-tracked">${gettext("Write tracked only")}</option>`
                        }
                    </select>
                    <div class="fw-select-arrow fa-solid fa-caret-down"></div>
                </td>
            </tr>
            <tr>
                <th><label for="share-token-expires">${gettext("Expires")}</label></th>
                <td class="fw-entry-field">
                    <input id="share-token-expires" type="text" class="fw-light" placeholder="${gettext("YYYY-MM-DD or empty")}" pattern="\d{4}-\d{2}-\d{2}" />
                </td>
            </tr>
            <tr>
                <th><label for="share-token-note">${gettext("Note")}</label></th>
                <td class="fw-entry-field">
                    <input id="share-token-note" type="text" class="fw-light" placeholder="${gettext('optional label, e.g. "for reviewers"')}"/>
                </td>
            </tr>
            ${
                e2ee
                    ? `<tr>
                    <th><label for="share-token-password">${gettext("Document password")}</label></th>
                    <td class="fw-entry-field">
                        <input id="share-token-password" type="text" class="fw-light" value="${escapeText(documentPassword)}" placeholder="${gettext("Enter the document password to include it in the link")}" autocomplete="off" />
                        <p class="e2ee-share-warning">
                            <i class="fa-solid fa-exclamation-triangle"></i>
                            ${gettext("If you enter the password above, it will be embedded in the link (after #). Anyone with the link can open the document. Only share such links through secure channels.")}
                        </p>
                    </td>
                </tr>`
                    : ""
            }
        </tbody>
    </table>`
