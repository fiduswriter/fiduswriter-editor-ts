import {avatarTemplate, escapeText, localizeDate} from "fwtoolkit"
import type {Node} from "prosemirror-model"

import {READ_ONLY_ROLES} from "../index.js"
import {serializeHelp} from "../document_template/index.js"
import {serializeComment} from "../comments/editors/index.js"
import type {DocInfo, EditorUser} from "../types.js"

export interface MarginBoxFilterOptions {
    track?: boolean
    comments?: boolean
    info?: boolean
    help?: boolean
    warning?: boolean
    commentsResolved?: boolean
    commentsOnlyMajor?: boolean
    commentsAuthor?: number
    trackAuthor?: number
    author?: number
    assigned?: number
}

export interface CommentAnswer {
    id: number | string
    user: number
    username: string
    date: number
    answer: unknown[]
}

export interface Comment {
    id: number
    user: number
    username: string
    date: number
    comment: unknown[]
    answers?: CommentAnswer[]
    isMajor?: boolean
    resolved?: boolean
    hidden?: boolean
    isGlobal?: boolean
    assignedUser?: number
    assignedUsername?: string
}

export interface TrackData {
    user: number
    username: string
    date: number
    before?: string[] | {type: string; attrs?: {order?: number; level?: number}}
    after?: string[]
}

export interface Participant {
    id: number
    name: string
}

interface ContactPerson {
    id: number | string
    type?: string
    name?: string
    avatar?: string
}

export interface CommentMarginBox {
    type: "comment"
    data: Comment
    view: string
    active: boolean
    pos?: number
}

export interface TrackMarginBox {
    type: "insertion" | "deletion" | "format_change" | "block_change"
    data: TrackData
    node: Node
    view: string
    active: boolean
    pos?: number
}

export interface HelpMarginBox {
    type: "help"
    data: {active?: boolean; help: unknown}
    active?: boolean
}

export interface WarningMarginBox {
    type: "warning"
    data: {active?: boolean; warning: string}
    active?: boolean
}

export type MarginBox =
    CommentMarginBox | TrackMarginBox | HelpMarginBox | WarningMarginBox

interface MarginBoxOptionComment {
    answer?: boolean
    id: number | string
    commentId?: number | string
    user: number
    resolved?: boolean
}

/** A template for an answer to a comment */
const COMMENT_SHOW_MORE_THRESHOLD = 120
const COMMENT_TRUNCATE_LENGTH = 110

function commentContentTemplate({
    serialized,
    isGlobal
}: {
    serialized: {html: string; text: string}
    isGlobal: boolean
}): string {
    if (isGlobal || serialized.text.length <= COMMENT_SHOW_MORE_THRESHOLD) {
        return `<p class="comment-p">${serialized.html}</p>`
    }
    const truncatedText = `${escapeText(
        serialized.text.slice(0, COMMENT_TRUNCATE_LENGTH - 1)
    )}…`
    return `<div class="comment-truncated"><p class="comment-p">${truncatedText}</p></div><div class="comment-full" style="display:none"><p class="comment-p">${serialized.html}</p></div>`
}

/** A template for an answer to a comment */
const answerCommentTemplate = ({
    answer,
    author,
    commentId,
    activeCommentAnswerId,
    active,
    user,
    isGlobal
}: {
    answer: CommentAnswer
    author: ContactPerson | undefined
    commentId: number | string
    activeCommentAnswerId: number | string | undefined
    active: boolean
    user: EditorUser
    isGlobal: boolean
}) => {
    const serialized = serializeComment(answer.answer)
    return `<div class="comment-item comment-answer collapse ${active ? "show" : ""}" id="comment-answer-${answer.id}">
        <div class="comment-user">
            ${author ? avatarTemplate({user: author}) : '<span class="fw-string-avatar"></span>'}
            <h5 class="comment-user-name">${escapeText(author?.name || answer.username)}</h5>
            <p class="comment-date">${localizeDate(answer.date)}</p>
        </div>
        ${
            active && answer.id === activeCommentAnswerId
                ? `<div class="comment-text-wrapper">
                <div class="comment-answer-form">
                    <div id="answer-editor"></div>
                </div>
           </div>`
                : `<div class="comment-text-wrapper">
               ${commentContentTemplate({serialized, isGlobal})}
           </div>
        <div class="comment-collapsible-buttons">
                ${
                    !isGlobal &&
                    serialized.text.length > COMMENT_SHOW_MORE_THRESHOLD
                        ? `<a type="button" class="comment-expand-compress show-more-less">${gettext("show more")}</a>`
                        : ""
                }
                </div>
           ${
               answer.user === user.id
                   ? `<span class="show-marginbox-options fa-solid fa-ellipsis-v" data-id="${answer.id}" data-commentId="${commentId}" data-answer=${true}></span>`
                   : ""
           }`
        }
    </div>`
}

interface SingleCommentTemplateProps {
    comment: Comment
    author: ContactPerson | undefined
    active: boolean
    editComment: boolean
}

/** A template to show one individual comment */
const singleCommentTemplate = ({
    comment,
    author,
    active,
    editComment
}: SingleCommentTemplateProps) => {
    const serialized = serializeComment(comment.comment)
    return `<div class="comment-item">
        <div class="comment-user">
            ${author ? avatarTemplate({user: author}) : '<span class="fw-string-avatar"></span>'}
            <h5 class="comment-user-name">${escapeText(author?.name || comment.username)}</h5>
            <p class="comment-date">${localizeDate(comment.date)}</p>
        </div>
        <div class="comment-text-wrapper">
            ${
                active && editComment
                    ? '<div id="comment-editor"></div>'
                    : `${commentContentTemplate({
                          serialized,
                          isGlobal: !!comment.isGlobal
                      })}`
            }
        </div>
        <div class="comment-collapsible-buttons">
                ${
                    !editComment &&
                    !comment.isGlobal &&
                    serialized.text.length > COMMENT_SHOW_MORE_THRESHOLD
                        ? `<a type="button" class="comment-expand-compress show-more-less">${gettext("show more")}</a>`
                        : ""
                }
                ${
                    !active && (comment.answers?.length || 0) > 0
                        ? `<a type="button" class="comment-expand-compress replies">+${comment.answers!.length} ${gettext("replies")}</a>`
                        : ""
                }
            </div>
    </div>`
}

/** A template for the editor of a first comment before it has been saved (not an answer to a comment). */
const firstCommentTemplate = ({
    comment,
    author
}: {
    comment: Comment
    author: ContactPerson | undefined
}) =>
    `<div class="comment-item">
        <div class="comment-user">
            ${author ? avatarTemplate({user: author}) : '<span class="fw-string-avatar"></span>'}
            <h5 class="comment-user-name">${escapeText(author?.name || comment.username)}</h5>
            <p class="comment-date">${localizeDate(comment.date)}</p>
        </div>
        <div class="comment-text-wrapper">
            <div id="comment-editor"></div>
        </div>
    </div>`

const helpTemplate = ({
    help,
    filterOptions
}: {
    help: {active?: boolean; help: unknown}
    filterOptions: MarginBoxFilterOptions
}) => {
    if (!filterOptions.help || !filterOptions.info) {
        return '<div class="margin-box help hidden"></div>'
    } else {
        return `<div class="margin-box help ${help.active ? "fw-active" : ""}"><div class="help-text-wrapper">${serializeHelp(help.help)}</div></div>`
    }
}

const warningTemplate = ({
    warning,
    filterOptions
}: {
    warning: {active?: boolean; warning: string}
    filterOptions: MarginBoxFilterOptions
}) => {
    if (!filterOptions.warning || !filterOptions.info) {
        return '<div class="margin-box fw-warning hidden"></div>'
    } else {
        return `<div class="margin-box fw-warning ${warning.active ? "fw-active" : ""}"><div class="help-text-wrapper">${warning.warning}</div></div>`
    }
}

const commentTemplate = ({
    comment,
    view,
    active,
    editComment,
    activeCommentAnswerId,
    user,
    docInfo,
    filterOptions
}: {
    comment: Comment
    view: string
    active: boolean
    editComment: boolean
    activeCommentAnswerId: number | string | undefined
    user: EditorUser
    docInfo: DocInfo
    filterOptions: MarginBoxFilterOptions
}) => {
    if (
        !filterOptions.comments ||
        (filterOptions.commentsOnlyMajor && !comment.isMajor) ||
        (!filterOptions.commentsResolved && comment.resolved) ||
        (filterOptions.commentsAuthor &&
            comment.user !== filterOptions.commentsAuthor) ||
        (filterOptions.assigned &&
            comment.assignedUser !== filterOptions.assigned) ||
        comment.hidden
    ) {
        return '<div class="margin-box comment hidden"></div>'
    }
    const author =
            comment.user === docInfo.owner?.id
                ? docInfo.owner
                : docInfo.owner?.contacts.find(
                      contact =>
                          contact.id === comment.user && contact.type === "user"
                  ),
        assignedUser = comment.assignedUser
            ? comment.assignedUser === docInfo.owner?.id
                ? docInfo.owner
                : docInfo.owner?.contacts.find(
                      contact =>
                          contact.id === comment.assignedUser &&
                          contact.type === "user"
                  ) || {
                      name: comment.assignedUsername || ""
                  }
            : false,
        assignedUsername = assignedUser ? assignedUser.name : false
    return `
        <div id="margin-box-${comment.id}" data-view="${view}" data-id="${comment.id}" data-user-id="${comment.user}"
            class="margin-box comment ${active ? "fw-active" : "inactive"} ${comment.resolved ? "resolved" : ""} ${comment.isMajor === true ? "comment-is-major-bgc" : ""} ${comment.isGlobal ? "global-comment" : ""}">
${
    comment.isGlobal
        ? `<div class="global-comment-label">${gettext("Document comment")}</div>`
        : ""
}
<div class="comment-answer-container">
${
    comment.comment.length === 0
        ? firstCommentTemplate({comment, author})
        : singleCommentTemplate({comment, author, active, editComment})
}
    ${
        assignedUsername
            ? `<div class="assigned-user">${gettext("Assigned to")} <em>${escapeText(assignedUsername || "")}</em></div>`
            : ""
    }
    ${
        comment.answers
            ? comment.answers
                  .map(answer =>
                      answerCommentTemplate({
                          answer,
                          author:
                              answer.user === docInfo.owner?.id
                                  ? docInfo.owner
                                  : docInfo.owner?.contacts.find(
                                        contact =>
                                            contact.id === answer.user &&
                                            contact.type === "user"
                                    ),
                          commentId: comment.id,
                          active,
                          activeCommentAnswerId,
                          user,
                          isGlobal: !!comment.isGlobal
                      })
                  )
                  .join("")
            : ""
    }
    ${
        comment.id > 0 &&
        ((comment.user === user.id &&
            !READ_ONLY_ROLES.includes(docInfo.access_rights || "")) ||
            docInfo.access_rights === "write") &&
        !editComment
            ? `<span class="show-marginbox-options comment-option fa-solid fa-ellipsis-v" data-id="${comment.id}" data-commentUser="${comment.user}"
></span>`
            : ""
    }
    </div>
    ${
        active &&
        !activeCommentAnswerId &&
        !editComment &&
        0 < comment.comment.length &&
        !READ_ONLY_ROLES.includes(docInfo.access_rights || "")
            ? `<div class="comment-item comment-answer comment-answer-editor">
                <div id="answer-editor"></div>
            </div>`
            : ""
    }
    </div>
`
}

const ACTIONS: Record<string, string> = {
    insertion: gettext("Insertion"),
    deletion: gettext("Deletion"),
    format_change: gettext("Format change"),
    block_change: gettext("Block change"),
    insertion_paragraph: gettext("New paragraph"),
    insertion_heading: gettext("New heading"),
    insertion_citation: gettext("Inserted citation"),
    insertion_blockquote: gettext("Wrapped into blockquote"),
    insertion_code_block: gettext("Added code block"),
    insertion_figure: gettext("Inserted figure"),
    insertion_list_item: gettext("New list item"),
    insertion_table: gettext("Inserted table"),
    insertion_keyword: gettext("New keyword: %(keyword)s"),
    deletion_paragraph: gettext("Merged paragraph"),
    deletion_heading: gettext("Merged heading"),
    deletion_citation: gettext("Deleted citation"),
    deletion_blockquote: gettext("Unwrapped blockquote"),
    deletion_code_block: gettext("Removed code block"),
    deletion_figure: gettext("Deleted figure"),
    deletion_list_item: gettext("Lifted list item"),
    deletion_table: gettext("Delete table"),
    deletion_keyword: gettext("Deleted keyword: %(keyword)s"),
    block_change_paragraph: gettext("Changed into paragraph"),
    block_change_heading: gettext("Changed into heading %(level)s"),
    block_change_code_block: gettext("Changed into code block")
}

const FORMAT_MARK_NAMES: Record<string, string> = {
    em: gettext("Emphasis"),
    strong: gettext("Strong"),
    underline: gettext("Underline")
}

const formatChangeTemplate = ({
    before,
    after
}: {
    before: string[]
    after: string[]
}) => {
    let returnText = ""
    if (before.length) {
        returnText += `<div class="format-change-info"><b>${gettext("Removed")}:</b> ${before.map(markName => FORMAT_MARK_NAMES[markName]).join(", ")}</div>`
    }
    if (after.length) {
        returnText += `<div class="format-change-info"><b>${gettext("Added")}:</b> ${after.map(markName => FORMAT_MARK_NAMES[markName]).join(", ")}</div>`
    }
    return returnText
}

const BLOCK_NAMES: Record<string, string> = {
    paragraph: gettext("Paragraph"),
    heading1: gettext("Heading 1"),
    heading2: gettext("Heading 2"),
    heading3: gettext("Heading 3"),
    heading4: gettext("Heading 4"),
    heading5: gettext("Heading 5"),
    heading6: gettext("Heading 6"),
    code_block: gettext("Code block"),
    ordered_list: gettext("Ordered list"),
    bullet_list: gettext("Bullet list")
}

const blockChangeTemplate = (
    {before}: {before: {type: string; attrs?: {order?: number}}},
    node: Node
) =>
    `<div class="format-change-info"><b>${gettext("Was")}:</b> ${BLOCK_NAMES[before.type]}${before.type === "ordered_list" && node.type.name === "ordered_list" ? `, ${gettext("start")}: ${before.attrs?.order}` : ""}</div>`

export const trackTemplate = ({
    type,
    data,
    node,
    active,
    docInfo,
    filterOptions
}: {
    type: TrackMarginBox["type"]
    data: TrackData
    node: Node
    active: boolean
    docInfo: DocInfo
    filterOptions: MarginBoxFilterOptions
}) => {
    if (
        !filterOptions.track ||
        (filterOptions.trackAuthor && data.user !== filterOptions.trackAuthor)
    ) {
        return '<div class="margin-box track hidden"></div>'
    }

    const author =
            data.user === docInfo.owner?.id
                ? docInfo.owner
                : docInfo.owner?.contacts.find(
                      contact =>
                          contact.id === data.user && contact.type === "user"
                  ),
        // Keyword chips are `tag` nodes, but the actions vocabulary (and its
        // translations) names them "keyword".
        actionNodeName = node.type.name === "tag" ? "keyword" : node.type.name,
        nodeActionType = `${type}_${actionNodeName}`,
        actionAttrs =
            node.type.name === "tag"
                ? Object.assign({}, node.attrs, {keyword: node.attrs.tag})
                : node.attrs

    return `
        <div class="margin-box track ${active ? "fw-active" : "inactive"}" data-type="${type}">
            <div class="track-${type}">
                <div class="comment-user">
                    ${author ? avatarTemplate({user: author}) : '<span class="fw-string-avatar"></span>'}
                    <h5 class="comment-user-name">${escapeText(author?.name || data.username)}</h5>
                    <p class="comment-date">${node.type.name === "text" ? `${gettext("ca.")} ` : ""}${localizeDate(data.date * 60000, "minutes")}</p>
                </div>
                <div class="track-title">
                    ${interpolate(ACTIONS[nodeActionType] ? ACTIONS[nodeActionType] : ACTIONS[type], actionAttrs as unknown as (string | number)[], true)}
                </div>
                ${type === "format_change" ? formatChangeTemplate({before: data.before as string[], after: data.after || []}) : type === "block_change" ? blockChangeTemplate({before: data.before as {type: string; attrs?: {order?: number}}}, node) : ""}
            </div>
            ${
                docInfo.access_rights === "write"
                    ? `<div class="track-ctas">
                        <button class="track-accept fw-button fw-dark" type="submit" data-type="${type}">${gettext("Accept")}</button>
                        <button class="track-reject fw-button fw-orange" type="submit" data-type="${type}">${gettext("Reject")}</button>
                    </div>`
                    : ""
            }

        </div>`
}

export const marginboxFilterTemplate = ({
    filterOptions,
    pastParticipants
}: {
    marginBoxes: MarginBox[]
    filterOptions: MarginBoxFilterOptions
    pastParticipants: Participant[]
}) => {
    // All section buttons are always shown as icons in the dark margin-bar
    // (design 5). A section with no content is rendered with the `fw-disabled`
    // class so it is dimmed but still visible; clicking it is a no-op because
    // the filter option toggles nothing when there is no matching content.
    const disabled = (on?: boolean) => (on ? "" : " fw-disabled")

    const commentsMenu = `<div class="fw-marginbox-options fw-pulldown fw-right"><ul>
        <li>
            <span class="fw-pulldown-item show-marginbox-options-submenu" title="${gettext("Author")}">
                ${gettext("Author")}
                <span class="fw-icon-right"><i class="fa-solid fa-caret-right"></i></span>
            </span>
            <div class="fw-pulldown marginbox-options-submenu">
                <ul>
                    <li><span class="fw-pulldown-item margin-box-filter-comments-author${filterOptions.commentsAuthor === 0 ? " fw-selected" : ""}" data-id="0" title="${gettext("Show comments from all authors.")}">
                        ${gettext("Any")}
                    </span></li>
                ${pastParticipants
                    .map(
                        user => `<li><span class="fw-pulldown-item margin-box-filter-comments-author${filterOptions.commentsAuthor === user.id ? " fw-selected" : ""}" data-id="${user.id}" title="${gettext("Show comments of ")} ${escapeText(user.name)}">
                            ${escapeText(user.name)}
                        </span></li>`
                    )
                    .join("")}
                </ul>
            </div>
        </li>
        <li>
            <span class="fw-pulldown-item show-marginbox-options-submenu" title="${gettext("Assignee")}">
                ${gettext("Assignee")}
                <span class="fw-icon-right"><i class="fa-solid fa-caret-right"></i></span>
            </span>
            <div class="fw-pulldown marginbox-options-submenu">
                <ul>
                    <li><span class="fw-pulldown-item margin-box-filter-comments-assigned${filterOptions.assigned === 0 ? " fw-selected" : ""}" data-id="0" title="${gettext("Show comments from all authors.")}">
                        ${gettext("Any/None")}
                    </span></li>
                ${pastParticipants
                    .map(
                        user => `<li><span class="fw-pulldown-item margin-box-filter-comments-assigned${filterOptions.assigned === user.id ? " fw-selected" : ""}" data-id="${user.id}" title="${gettext("Show comments of ")} ${escapeText(user.name)}">
                            ${escapeText(user.name)}
                        </span></li>`
                    )
                    .join("")}
                </ul>
            </div>
        </li>
        <li>
            <span class="fw-pulldown-item margin-box-filter-check">
                <input type="checkbox" class="fw-check fw-label-check"${filterOptions.commentsOnlyMajor ? " checked" : ""} id="margin-box-filter-comments-only-major">
                <label for="margin-box-filter-comments-only-major">${gettext("Only major comments")}</label>
            </span>
        </li>
        <li>
            <span class="fw-pulldown-item margin-box-filter-check">
                <input type="checkbox" class="fw-check fw-label-check"${filterOptions.commentsResolved ? " checked" : ""} id="margin-box-filter-comments-resolved">
                <label for="margin-box-filter-comments-resolved">${gettext("Resolved comments")}</label>
            </span>
        </li>
    </ul></div>`

    const trackMenu = `<div class="fw-marginbox-options fw-pulldown fw-right"><ul>
        <li>
            <span class="fw-pulldown-item show-marginbox-options-submenu" title="${gettext("Author")}">
                ${gettext("Author")}
                <span class="fw-icon-right"><i class="fa-solid fa-caret-right"></i></span>
            </span>
            <div class="fw-pulldown marginbox-options-submenu">
                <ul>
                    <li><span class="fw-pulldown-item margin-box-filter-track-author${filterOptions.trackAuthor === 0 ? " fw-selected" : ""}" data-id="0" title="${gettext("Show track changes from all authors.")}">
                        ${gettext("Any")}
                    </span></li>
                ${pastParticipants
                    .map(
                        user => `<li><span class="fw-pulldown-item margin-box-filter-track-author${filterOptions.trackAuthor === user.id ? " fw-selected" : ""}" data-id="${user.id}" title="${gettext("Show track changes of ")} ${escapeText(user.name)}">
                            ${escapeText(user.name)}
                        </span></li>`
                    )
                    .join("")}
                </ul>
            </div>
        </li>
    </ul></div>`

    const infoMenu = `<div class="fw-marginbox-options fw-pulldown fw-right"><ul>
        <li>
            <span class="fw-pulldown-item margin-box-filter-check">
                <input type="checkbox" class="fw-check fw-label-check"${filterOptions.help ? " checked" : ""} id="margin-box-filter-info-help">
                <label for="margin-box-filter-info-help">${gettext("Instructions")}</label>
            </span>
        </li>
        <li>
            <span class="fw-pulldown-item margin-box-filter-check">
                <input type="checkbox" class="fw-check fw-label-check"${filterOptions.warning ? " checked" : ""} id="margin-box-filter-info-warning">
                <label for="margin-box-filter-info-warning">${gettext("Warnings")}</label>
            </span>
        </li>
    </ul></div>`

    return `<div id="margin-box-filter-comments" class="margin-box-filter-button${disabled(filterOptions.comments)}" title="${gettext("Comments")}" aria-label="${gettext("Comments")}">
            <i class="fw-marginbox-filter-trigger fa-solid fa-comment" aria-hidden="true"></i>
            ${commentsMenu}
        </div>
        <div id="margin-box-filter-track" class="margin-box-filter-button${disabled(filterOptions.track)}" title="${gettext("Tracking")}" aria-label="${gettext("Tracking")}">
            <i class="fw-marginbox-filter-trigger fa-solid fa-pen" aria-hidden="true"></i>
            ${trackMenu}
        </div>
        <div id="margin-box-filter-info" class="margin-box-filter-button${disabled(filterOptions.info)}" title="${gettext("Informational")}" aria-label="${gettext("Informational")}">
            <i class="fw-marginbox-filter-trigger fa-solid fa-circle-info" aria-hidden="true"></i>
            ${infoMenu}
        </div>
        <div id="margin-box-filter-warning" class="margin-box-filter-button${disabled(filterOptions.warning)}" title="${gettext("Warnings")}" aria-label="${gettext("Warnings")}">
            <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
        </div>
        <div id="margin-box-filter-navigator" class="margin-box-filter-button" title="${gettext("Document navigator")}" aria-label="${gettext("Document navigator")}">
            <i class="fa-solid fa-book-bookmark" aria-hidden="true"></i>
        </div>`
}

/** A template to display global document comments in the main column */
export const globalCommentsTemplate = ({
    globalComments,
    editComment,
    activeCommentAnswerId,
    user,
    docInfo,
    filterOptions
}: {
    globalComments: CommentMarginBox[]
    editComment: boolean
    activeCommentAnswerId: number | string | undefined
    user: EditorUser
    docInfo: DocInfo
    filterOptions: MarginBoxFilterOptions
}) =>
    `<div id="global-comment-container"><div>${globalComments
        .map(mBox =>
            commentTemplate({
                comment: mBox.data,
                view: mBox.view,
                active: mBox.active,
                activeCommentAnswerId,
                editComment,
                user,
                docInfo,
                filterOptions
            })
        )
        .join("")}</div></div>`

/** A template to display all the margin boxes (comments, deletion/insertion notifications) */
export const marginBoxesTemplate = ({
    marginBoxes,
    editComment,
    activeCommentAnswerId,
    user,
    docInfo,
    filterOptions
}: {
    marginBoxes: MarginBox[]
    editComment: boolean
    activeCommentAnswerId: number | string | undefined
    user: EditorUser
    docInfo: DocInfo
    filterOptions: MarginBoxFilterOptions
}) =>
    `<div id="margin-box-container"><div>${marginBoxes
        .map((mBox, mBoxIndex) => {
            let returnValue = ""
            switch (mBox.type) {
                case "comment":
                    returnValue = commentTemplate({
                        comment: mBox.data,
                        view: mBox.view,
                        active: mBox.active,
                        activeCommentAnswerId,
                        editComment,
                        user,
                        docInfo,
                        filterOptions
                    })
                    break
                case "insertion":
                case "deletion":
                case "format_change":
                case "block_change":
                    returnValue = trackTemplate({
                        type: mBox.type,
                        node: mBox.node,
                        data: mBox.data,
                        active: mBox.active,
                        docInfo,
                        filterOptions
                    })
                    break
                case "help":
                    returnValue = helpTemplate({help: mBox.data, filterOptions})
                    break
                case "warning":
                    returnValue = warningTemplate({
                        warning: mBox.data,
                        filterOptions
                    })
                    break
                default:
                    break
            }
            // Stamp the index into marginBoxes so click handlers can resolve
            // the exact box by identity, never by counting DOM siblings.
            return returnValue.replace(
                /^(\s*)<([a-zA-Z][\w-]*)/,
                `$1<$2 data-mbox-index="${mBoxIndex}"`
            )
        })
        .join("")}</div></div>`

function getAssignees(docInfo: DocInfo): ContactPerson[] {
    return docInfo.owner ? [docInfo.owner, ...docInfo.owner.contacts] : []
}

export const marginBoxOptions = (
    comment: MarginBoxOptionComment,
    user: EditorUser,
    docInfo: DocInfo
) => {
    return `<div class="comment-answer-options fw-marginbox-options fw-pulldown">
                ${
                    !comment.answer
                        ? `<ul>
                    ${
                        comment.user === user.id
                            ? `<li><span class="fw-pulldown-item edit-comment" data-id="${comment.id}" title="${gettext("Edit")}">
                                    ${gettext("Edit")}
                                </span></li>`
                            : ""
                    }
                <li>
                    <span class="fw-pulldown-item show-marginbox-options-submenu" title="${gettext("Assign comment to user")}">
                        ${gettext("Assign to")}
                        <span class="fw-icon-right"><i class="fa-solid fa-caret-right"></i></span>
                    </span>
                    <div class="fw-pulldown marginbox-options-submenu">
                        <ul>
                            <li><span class="fw-pulldown-item unassign-comment" data-id="${comment.id}" title="${gettext("Remove user assignment from comment")}">${gettext("No-one")}</span></li>
                        ${getAssignees(docInfo)
                            .filter(contact => contact.type !== "userinvite")
                            .map(
                                contact =>
                                    `<li><span class="fw-pulldown-item assign-comment" data-id="${comment.id}" data-user="${contact.id}" data-username="${escapeText(contact.name || "")}" title="${gettext("Assign comment to")} ${escapeText(contact.name || "")}">${escapeText(contact.name || "")}</span></li>`
                            )
                            .join("")}
                        </ul>
                    </div>
                </li>
                <li>
                    ${
                        comment.resolved
                            ? `<span class="fw-pulldown-item recreate-comment" data-id="${comment.id}" title="${gettext("Recreate comment")}">${gettext("Recreate")}</span>`
                            : `<span class="fw-pulldown-item resolve-comment" data-id="${comment.id}" title="${gettext("Resolve comment")}">${gettext("Resolve")}</span>`
                    }

                </li>
                <li>
                    <span class="fw-pulldown-item fw-delete-comment" data-id="${comment.id}" title="${gettext("Delete comment")}">${gettext("Delete")}</span>
                </li>
            </ul>`
                        : `<ul>
                <li><span class="fw-pulldown-item edit-comment-answer" data-id="${comment.commentId}" data-answer="${comment.id}" title="${gettext("Edit")}">
                ${gettext("Edit")}
                </span></li>
                <li><span class="fw-pulldown-item delete-comment-answer" data-id="${comment.commentId}" data-answer="${comment.id}" title="${gettext("Delete")}">
                ${gettext("Delete")}
                </span></li>
           </ul>`
                }
            </div>`
}
