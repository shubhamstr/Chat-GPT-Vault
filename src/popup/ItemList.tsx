import { useState } from "react";
import type { MouseEvent } from "react";
import type { SavedItem, VaultKind } from "../types";
import { copyMarkdown, copyText } from "../services/clipboard";
import { itemToMarkdown, slugifyFilename } from "../services/markdown";
import { extractTemplateVariables } from "../services/templates";
import { getUILocale, t } from "../utils/i18n";

interface ItemListProps {
    kind: VaultKind;
    items: SavedItem[];
    hasActiveFilter: boolean;
    onDelete: (id: string) => void;
    onUpdateItem: (id: string, patch: Partial<Pick<SavedItem, "title" | "content" | "tags" | "pinned">>) => void;
    onInsertPrompt?: (item: SavedItem) => void;
    onCopyPrompt?: (item: SavedItem, e: MouseEvent<HTMLButtonElement>) => void;
    onNotify?: (message: string, kind?: "success" | "info" | "error") => void;
}

function downloadMarkdown(item: SavedItem, kind: VaultKind) {
    const md = itemToMarkdown(item, kind);
    const filename = `${slugifyFilename(item.title, kind)}.md`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function flashButtonCheck(btn: HTMLButtonElement) {
    const originalHTML = btn.innerHTML;
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:#10a37f"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    setTimeout(() => {
        btn.innerHTML = originalHTML;
    }, 1500);
}

export default function ItemList({
    kind,
    items,
    hasActiveFilter,
    onDelete,
    onUpdateItem,
    onInsertPrompt,
    onCopyPrompt,
    onNotify,
}: ItemListProps) {
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
    const [expandedPrompts, setExpandedPrompts] = useState<Record<string, boolean>>({});
    const [tagInputs, setTagInputs] = useState<Record<string, string>>({});
    const [activeTagInputId, setActiveTagInputId] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState("");
    const [editContent, setEditContent] = useState("");

    const toggleExpand = (id: string) => {
        setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const togglePromptPreview = (id: string) => {
        setExpandedPrompts((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const startEditing = (item: SavedItem) => {
        setEditingId(item.id);
        setEditTitle(item.title);
        setEditContent(item.content);
    };

    const cancelEditing = () => {
        setEditingId(null);
        setEditTitle("");
        setEditContent("");
    };

    const saveEditing = (item: SavedItem) => {
        const nextTitle = editTitle.trim() || item.title || t("untitled");
        const nextContent = editContent.trim() ? editContent : item.content;
        onUpdateItem(item.id, { title: nextTitle, content: nextContent });
        cancelEditing();
        onNotify?.(kind === "note" ? t("itemNoteUpdated") : t("itemPromptUpdated"), "success");
    };

    const handleCopy = async (item: SavedItem, e: MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (kind === "prompt" && onCopyPrompt) {
            onCopyPrompt(item, e);
            return;
        }
        try {
            const btn = e.currentTarget;
            await copyText(item.content);
            flashButtonCheck(btn);
            onNotify?.(t("copiedToClipboard"), "success");
        } catch (err) {
            console.error("Copy failed", err);
            onNotify?.(t("copyFailed"), "error");
        }
    };

    const handleCopyMd = async (item: SavedItem, e: MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        try {
            const btn = e.currentTarget;
            await copyMarkdown(itemToMarkdown(item, kind));
            flashButtonCheck(btn);
            onNotify?.(t("itemCopiedMarkdown"), "success");
        } catch (err) {
            console.error("Copy markdown failed", err);
            onNotify?.(t("copyFailed"), "error");
        }
    };

    const handleAddTag = (itemId: string) => {
        setActiveTagInputId(itemId);
        setTagInputs((prev) => ({ ...prev, [itemId]: "" }));
    };

    const handleTagSubmit = (item: SavedItem) => {
        const inputVal = tagInputs[item.id]?.trim();
        if (inputVal) {
            const rawTags = inputVal
                .split(",")
                .map((t) => t.trim())
                .filter((t) => t.length > 0);
            const updatedTags = Array.from(new Set([...(item.tags || []), ...rawTags]));
            onUpdateItem(item.id, { tags: updatedTags });
        }
        setActiveTagInputId(null);
    };

    const handleRemoveTag = (item: SavedItem, tagToRemove: string) => {
        const updatedTags = (item.tags || []).filter((t) => t !== tagToRemove);
        onUpdateItem(item.id, { tags: updatedTags });
    };

    const formatDate = (dateStr: string) => {
        try {
            const date = new Date(dateStr);
            return date.toLocaleDateString(getUILocale(), {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
            });
        } catch {
            return t("itemUnknownDate");
        }
    };

    if (items.length === 0) {
        return (
            <div className="empty-state">
                <div className="empty-icon">{kind === "note" ? "📝" : "💾"}</div>
                <p className="empty-text">
                    {hasActiveFilter
                        ? kind === "note"
                            ? t("emptyNoMatchingNotes")
                            : t("emptyNoMatchingPrompts")
                        : kind === "note"
                          ? t("emptyNoNotes")
                          : t("emptyNoPrompts")}
                </p>
                <p className="empty-subtext">
                    {hasActiveFilter
                        ? t("emptyClearFilterHint")
                        : kind === "note"
                          ? t("emptyNotesHint")
                          : t("emptyPromptsHint")}
                </p>
            </div>
        );
    }

    return (
        <div className="list-content">
            {items.map((item) => {
                const isExpanded = !!expandedIds[item.id];
                const isAddingTag = activeTagInputId === item.id;
                const isEditing = editingId === item.id;
                const isLong = item.content.length > 180;
                const templateVars = kind === "prompt" ? extractTemplateVariables(item.content) : [];

                return (
                    <div key={item.id} className={`item-card ${item.pinned ? "item-card--pinned" : ""}`}>
                        {isEditing ? (
                            <div className="edit-form">
                                <input
                                    type="text"
                                    className="edit-title-input"
                                    value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)}
                                    placeholder={t("editTitlePlaceholder")}
                                    autoFocus
                                />
                                <textarea
                                    className="edit-content-input"
                                    value={editContent}
                                    onChange={(e) => setEditContent(e.target.value)}
                                    rows={5}
                                    placeholder={t("editContentPlaceholder")}
                                />
                                <div className="edit-actions">
                                    <button type="button" className="btn-secondary btn-sm" onClick={cancelEditing}>
                                        {t("cancel")}
                                    </button>
                                    <button type="button" className="btn-primary btn-sm" onClick={() => saveEditing(item)}>
                                        {t("save")}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <div className="item-header">
                                    <h4 className="item-title">
                                        {item.pinned && <span className="pin-indicator" title={t("pinIndicatorTitle")}>📌 </span>}
                                        {item.title}
                                    </h4>
                                    <span className="item-date">{formatDate(item.createdAt)}</span>
                                </div>

                                {(item.format === "markdown" || templateVars.length > 0) && (
                                    <div className="meta-badges">
                                        {item.format === "markdown" && (
                                            <span className="meta-badge meta-badge--md" title={t("badgeMarkdownTitle")}>
                                                MD
                                            </span>
                                        )}
                                        {templateVars.length > 0 && (
                                            <span
                                                className="meta-badge meta-badge--var"
                                                title={t("badgeVarsTitle", [templateVars.map((v) => `{{${v}}}`).join(", ")])}
                                            >
                                                {templateVars.length > 1
                                                    ? t("badgeVarPlural", [String(templateVars.length)])
                                                    : t("badgeVarSingular", [String(templateVars.length)])}
                                            </span>
                                        )}
                                    </div>
                                )}

                                {item.sourcePrompt && (
                                    <div className="source-prompt-box">
                                        <button
                                            type="button"
                                            className="source-prompt-toggle"
                                            onClick={() => togglePromptPreview(item.id)}
                                        >
                                            {expandedPrompts[item.id] ? "▾" : "▸"} {t("sourcePromptAsked")}{" "}
                                            <span>{item.sourcePrompt.replace(/\s+/g, " ").slice(0, 60)}{item.sourcePrompt.length > 60 ? "..." : ""}</span>
                                        </button>
                                        {expandedPrompts[item.id] && (
                                            <p className="source-prompt-text">{item.sourcePrompt}</p>
                                        )}
                                    </div>
                                )}

                                <p className={`item-preview ${isExpanded ? "expanded" : ""}`}>
                                    {item.content}
                                </p>

                                {isLong && (
                                    <button type="button" className="expand-toggle" onClick={() => toggleExpand(item.id)}>
                                        {isExpanded ? t("showLess") : t("showMore")}
                                    </button>
                                )}
                            </>
                        )}

                        <div className="item-tags">
                            {(item.tags || []).map((tag) => (
                                <span
                                    key={tag}
                                    className="tag-badge"
                                    title={t("tagRemoveTitle")}
                                    style={{ cursor: "pointer" }}
                                    onClick={() => handleRemoveTag(item, tag)}
                                >
                                    {tag} &times;
                                </span>
                            ))}

                            {isAddingTag ? (
                                <div className="tag-edit-wrapper">
                                    <input
                                        type="text"
                                        className="tag-input"
                                        placeholder={t("tagAddPlaceholder")}
                                        value={tagInputs[item.id] || ""}
                                        autoFocus
                                        onChange={(e) =>
                                            setTagInputs((prev) => ({
                                                ...prev,
                                                [item.id]: e.target.value,
                                            }))
                                        }
                                        onBlur={() => handleTagSubmit(item)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleTagSubmit(item);
                                            if (e.key === "Escape") setActiveTagInputId(null);
                                        }}
                                    />
                                </div>
                            ) : (
                                <button type="button" className="add-tag-btn" onClick={() => handleAddTag(item.id)}>
                                    <span>+</span> {t("tagAddButton")}
                                </button>
                            )}
                        </div>

                        <div className="item-footer">
                            {item.chatUrl ? (
                                <a
                                    href={item.chatUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="item-chat-link"
                                    title={t("itemSourceLinkTitle")}
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                        <polyline points="15 3 21 3 21 9"></polyline>
                                        <line x1="10" y1="14" x2="21" y2="3"></line>
                                    </svg>
                                    <span>{t("itemSourceLinkLabel")}</span>
                                </a>
                            ) : (
                                <div />
                            )}

                            <div className="item-actions">
                                {kind === "prompt" && onInsertPrompt && (
                                    <button
                                        type="button"
                                        className="insert-pill-btn"
                                        onClick={() => onInsertPrompt(item)}
                                        title={t("itemInsertTitle")}
                                    >
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                            <line x1="22" y1="2" x2="11" y2="13"></line>
                                            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                                        </svg>
                                        <span>{t("itemInsertLabel")}</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className={`action-btn ${item.pinned ? "action-btn--active" : ""}`}
                                    onClick={() => onUpdateItem(item.id, { pinned: !item.pinned })}
                                    title={item.pinned ? t("itemUnpinTitle") : t("itemPinTitle")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill={item.pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M12 17v5"></path>
                                        <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path>
                                    </svg>
                                </button>

                                <button
                                    type="button"
                                    className={`action-btn ${isEditing ? "action-btn--active" : ""}`}
                                    onClick={() => (isEditing ? cancelEditing() : startEditing(item))}
                                    title={isEditing ? t("itemCancelEditTitle") : t("itemEditTitle")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                    </svg>
                                </button>

                                <button
                                    type="button"
                                    className="action-btn"
                                    onClick={(e) => handleCopy(item, e)}
                                    title={templateVars.length > 0 ? t("itemFillVarsCopyTitle") : t("itemCopyTextTitle")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                    </svg>
                                </button>

                                {kind === "note" && (
                                    <button
                                        type="button"
                                        className="action-btn"
                                        onClick={(e) => handleCopyMd(item, e)}
                                        title={t("itemCopyMdMetaTitle")}
                                    >
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                            <polyline points="14 2 14 8 20 8"></polyline>
                                            <line x1="16" y1="13" x2="8" y2="13"></line>
                                            <line x1="16" y1="17" x2="8" y2="17"></line>
                                        </svg>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className="action-btn"
                                    onClick={() => {
                                        downloadMarkdown(item, kind);
                                        onNotify?.(t("itemDownloadedMd"), "success");
                                    }}
                                    title={t("itemExportMdTitle")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                        <polyline points="7 10 12 15 17 10"></polyline>
                                        <line x1="12" y1="15" x2="12" y2="3"></line>
                                    </svg>
                                </button>

                                <button
                                    type="button"
                                    className="action-btn delete"
                                    onClick={() => onDelete(item.id)}
                                    title={kind === "note" ? t("itemDeleteNoteTitle") : t("itemDeletePromptTitle")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="3 6 5 6 21 6"></polyline>
                                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
