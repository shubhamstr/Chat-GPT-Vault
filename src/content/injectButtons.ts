import {
    extractConversation,
    extractMessageMarkdown,
    extractMessageText,
    findPreviousUserPrompt,
} from "./chatExtractor";
import {
    getSavedHashes,
    onVaultChanged,
    saveNote,
    savePrompt,
} from "../services/storage";
import { copyText, copyMarkdown } from "../services/clipboard";
import { conversationToMarkdown, generateMarkdown } from "../services/markdown";
import { computeContentHash } from "../services/templates";
import { showToast } from "../utils/toast";
import { t } from "../utils/i18n";
import type { ExtensionResponse, NoteItem, PromptItem, SavedItem, VaultKind } from "../types";

// SVGs for buttons
const SAVE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>`;
const CHECK_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
const COPY_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
const MARKDOWN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>`;

export interface InjectOptions {
    role?: "user" | "assistant";
    keyEl?: HTMLElement;
    anchorEl?: HTMLElement;
    position?: "append" | "beforebegin" | "afterend";
}

interface TrackedSaveButton {
    btn: HTMLButtonElement;
    kind: VaultKind;
    messageEl: HTMLElement;
}

const injectedContainers = new WeakMap<HTMLElement, HTMLElement>();
const trackedButtons = new Set<TrackedSaveButton>();

let savedNoteHashes = new Map<string, NoteItem>();
let savedPromptHashes = new Map<string, PromptItem>();
let syncInitialized = false;

function setButtonSavedState(btn: HTMLButtonElement, kind: VaultKind, isSaved: boolean) {
    const label = kind === "prompt" ? t("btnSavePrompt") : t("btnSaveNote");
    const savedLabel = kind === "prompt" ? t("btnSavedPrompt") : t("btnSavedNote");
    if (isSaved) {
        btn.classList.add("chatgpt-workspace-btn--saved");
        btn.innerHTML = `${CHECK_ICON}<span>${savedLabel}</span>`;
        btn.title = t("btnSavedTitle");
    } else {
        btn.classList.remove("chatgpt-workspace-btn--saved");
        btn.innerHTML = `${SAVE_ICON}<span>${label}</span>`;
        btn.title = label;
    }
}

function getMessageHash(messageEl: HTMLElement, kind: VaultKind): string {
    const content =
        kind === "note" ? extractMessageMarkdown(messageEl) : extractMessageText(messageEl);
    if (!content) return "";
    return computeContentHash(content);
}

function refreshButtonState(tracked: TrackedSaveButton) {
    if (!tracked.btn.isConnected) {
        trackedButtons.delete(tracked);
        return;
    }
    const hash = getMessageHash(tracked.messageEl, tracked.kind);
    if (!hash) {
        setButtonSavedState(tracked.btn, tracked.kind, false);
        return;
    }
    const isSaved =
        tracked.kind === "note"
            ? savedNoteHashes.has(hash) || savedNoteHashes.has(computeContentHash(extractMessageText(tracked.messageEl)))
            : savedPromptHashes.has(hash);
    setButtonSavedState(tracked.btn, tracked.kind, isSaved);
}

export async function refreshSavedState(): Promise<void> {
    try {
        const { notes, prompts } = await getSavedHashes();
        savedNoteHashes = notes;
        savedPromptHashes = prompts;
        trackedButtons.forEach(refreshButtonState);
    } catch {
        // Ignore when extension context is invalidated
    }
}

export function initSavedStateSync(): void {
    if (syncInitialized) return;
    syncInitialized = true;
    void refreshSavedState();
    onVaultChanged(() => {
        void refreshSavedState();
    });
}

export function removeInjectedButtons(): void {
    document.querySelectorAll(".chatgpt-workspace-btn-container").forEach((el) => el.remove());
    document.querySelectorAll("[data-cw-injected]").forEach((el) => {
        el.removeAttribute("data-cw-injected");
    });
    trackedButtons.clear();
}

export function injectWorkspaceButtons(messageEl: HTMLElement, options: InjectOptions = {}) {
    const keyEl = options.keyEl ?? messageEl;
    const existing = injectedContainers.get(keyEl);
    if (existing && existing.isConnected) {
        return;
    }

    const role = options.role ?? messageEl.getAttribute("data-message-author-role");
    if (role !== "user" && role !== "assistant") return;

    const container = document.createElement("div");
    container.className = `chatgpt-workspace-btn-container chatgpt-workspace-btn-container--${role}`;
    container.setAttribute("data-markdown-copy", "exclude");

    if (role === "user") {
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "chatgpt-workspace-btn";
        saveBtn.addEventListener("click", () => handleSavePrompt(messageEl, saveBtn));
        container.appendChild(saveBtn);

        const tracked: TrackedSaveButton = { btn: saveBtn, kind: "prompt", messageEl };
        trackedButtons.add(tracked);
        setButtonSavedState(saveBtn, "prompt", false);
        // Apply live state after attaching to DOM
        queueMicrotask(() => refreshButtonState(tracked));
    } else if (role === "assistant") {
        const saveNoteBtn = document.createElement("button");
        saveNoteBtn.type = "button";
        saveNoteBtn.className = "chatgpt-workspace-btn";
        saveNoteBtn.addEventListener("click", () => handleSaveNote(messageEl, saveNoteBtn));
        container.appendChild(saveNoteBtn);

        const tracked: TrackedSaveButton = { btn: saveNoteBtn, kind: "note", messageEl };
        trackedButtons.add(tracked);
        setButtonSavedState(saveNoteBtn, "note", false);
        queueMicrotask(() => refreshButtonState(tracked));

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "chatgpt-workspace-btn";
        copyBtn.innerHTML = `${COPY_ICON}<span>${t("btnCopy")}</span>`;
        copyBtn.title = t("btnCopyTitle");
        copyBtn.addEventListener("click", () => handleCopyText(messageEl));
        container.appendChild(copyBtn);

        const copyMDBtn = document.createElement("button");
        copyMDBtn.type = "button";
        copyMDBtn.className = "chatgpt-workspace-btn";
        copyMDBtn.innerHTML = `${MARKDOWN_ICON}<span>${t("btnCopyMarkdown")}</span>`;
        copyMDBtn.title = t("btnCopyMarkdownTitle");
        copyMDBtn.addEventListener("click", () => handleCopyMarkdown(messageEl));
        container.appendChild(copyMDBtn);
    }

    const anchorEl = options.anchorEl ?? messageEl;
    const position = options.position ?? "append";
    if (position === "beforebegin" || position === "afterend") {
        anchorEl.insertAdjacentElement(position, container);
    } else {
        anchorEl.appendChild(container);
    }

    injectedContainers.set(keyEl, container);
    messageEl.setAttribute("data-cw-injected", "true");
}

function getDefaultTitle(content: string): string {
    const cleanStr = content
        .replace(/^#+\s*/gm, "")
        .replace(/[`*_~>]/g, "")
        .trim()
        .replace(/\s+/g, " ");
    if (cleanStr.length <= 42) {
        return cleanStr || t("untitled");
    }
    return cleanStr.substring(0, 39) + "...";
}

function getFriendlyErrorMessage(err: unknown, fallback: string): string {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (errMsg.includes("storage is unavailable") || errMsg.includes("Extension context invalidated")) {
        return t("errorExtensionUpdated");
    }
    return fallback;
}

function openEditToast(kind: VaultKind, item: SavedItem, message: string) {
    const saveFn = kind === "note" ? saveNote : savePrompt;
    const updatedMsg = kind === "note" ? t("toastNoteUpdated") : t("toastPromptUpdated");
    const updateErrMsg = kind === "note" ? t("errorUpdateNote") : t("errorUpdatePrompt");
    showToast(message, {
        type: "success",
        interactive: true,
        duration: 8000,
        defaultTitle: item.title,
        defaultTags: item.tags,
        onSave: async (newTitle, tags) => {
            try {
                const updated: SavedItem = {
                    ...item,
                    title: newTitle,
                    tags,
                    updatedAt: new Date().toISOString(),
                };
                await saveFn(updated);
                showToast(updatedMsg, { type: "success", duration: 1500 });
            } catch (err) {
                console.error(`Failed to update ${kind}:`, err);
                showToast(getFriendlyErrorMessage(err, updateErrMsg), { type: "error" });
            }
        },
    });
}

async function handleSavePrompt(messageEl: HTMLElement, btn: HTMLButtonElement) {
    try {
        const text = extractMessageText(messageEl);
        if (!text) {
            showToast(t("errorEmptyPrompt"), { type: "error" });
            return;
        }

        const hash = computeContentHash(text);
        const existing = savedPromptHashes.get(hash);
        if (existing) {
            openEditToast("prompt", existing, t("toastAlreadySavedEdit"));
            return;
        }

        const defaultTitle = getDefaultTitle(text);
        const promptItem: PromptItem = {
            id: crypto.randomUUID(),
            title: defaultTitle,
            content: text,
            createdAt: new Date().toISOString(),
            chatUrl: window.location.href,
            tags: [],
            format: "text",
            contentHash: hash,
        };

        await savePrompt(promptItem);
        savedPromptHashes.set(hash, promptItem);
        setButtonSavedState(btn, "prompt", true);
        openEditToast("prompt", promptItem, t("toastPromptSaved"));
    } catch (err) {
        console.error("Failed to save prompt:", err);
        showToast(getFriendlyErrorMessage(err, t("errorSavePrompt")), { type: "error" });
    }
}

async function handleSaveNote(messageEl: HTMLElement, btn: HTMLButtonElement) {
    try {
        const markdown = extractMessageMarkdown(messageEl);
        const plainText = extractMessageText(messageEl);
        const content = markdown || plainText;
        if (!content) {
            showToast(t("errorEmptyNote"), { type: "error" });
            return;
        }

        const mdHash = computeContentHash(content);
        const textHash = computeContentHash(plainText);
        const existing = savedNoteHashes.get(mdHash) ?? savedNoteHashes.get(textHash);
        if (existing) {
            openEditToast("note", existing, t("toastAlreadySavedEdit"));
            return;
        }

        const sourcePrompt = findPreviousUserPrompt(messageEl);
        const defaultTitle = getDefaultTitle(plainText || content);
        const noteItem: NoteItem = {
            id: crypto.randomUUID(),
            title: defaultTitle,
            content,
            createdAt: new Date().toISOString(),
            chatUrl: window.location.href,
            tags: [],
            format: markdown ? "markdown" : "text",
            sourcePrompt,
            contentHash: mdHash,
        };

        await saveNote(noteItem);
        savedNoteHashes.set(mdHash, noteItem);
        setButtonSavedState(btn, "note", true);
        openEditToast("note", noteItem, t("toastNoteSavedMarkdown"));
    } catch (err) {
        console.error("Failed to save note:", err);
        showToast(getFriendlyErrorMessage(err, t("errorSaveNote")), { type: "error" });
    }
}

export async function handleSaveFullThread(): Promise<ExtensionResponse> {
    try {
        const { title, url, messages } = extractConversation();
        if (messages.length === 0) {
            showToast(t("errorNoMessagesFound"), { type: "error" });
            return { ok: false, error: t("errorNoMessagesOnPage") };
        }

        const markdown = conversationToMarkdown(title, url, messages);
        const hash = computeContentHash(markdown);
        const existing = savedNoteHashes.get(hash);
        if (existing) {
            openEditToast("note", existing, t("toastThreadAlreadySaved"));
            return { ok: true, count: messages.length, title: existing.title };
        }

        const noteItem: NoteItem = {
            id: crypto.randomUUID(),
            title: t("threadTitleWithCount", [title, String(messages.length)]),
            content: markdown,
            createdAt: new Date().toISOString(),
            chatUrl: url,
            tags: ["thread"],
            format: "markdown",
            contentHash: hash,
        };

        await saveNote(noteItem);
        savedNoteHashes.set(hash, noteItem);
        openEditToast("note", noteItem, t("threadSavedWithCount", [String(messages.length)]));
        return { ok: true, count: messages.length, title: noteItem.title };
    } catch (err) {
        console.error("Failed to save thread:", err);
        const message = getFriendlyErrorMessage(err, t("errorSaveFullThread"));
        showToast(message, { type: "error" });
        return { ok: false, error: message };
    }
}

async function handleCopyText(messageEl: HTMLElement) {
    try {
        const text = extractMessageText(messageEl);
        await copyText(text);
        showToast(t("toastCopiedPlain"), { type: "success", duration: 2000 });
    } catch (err) {
        console.error("Failed to copy text:", err);
        showToast(t("errorCopyText"), { type: "error" });
    }
}

async function handleCopyMarkdown(messageEl: HTMLElement) {
    try {
        const rawMarkdown = extractMessageMarkdown(messageEl);
        const formattedMarkdown = generateMarkdown(rawMarkdown);
        await copyMarkdown(formattedMarkdown);
        showToast(t("toastCopiedMarkdown"), { type: "success", duration: 2000 });
    } catch (err) {
        console.error("Failed to copy markdown:", err);
        showToast(t("errorCopyMarkdown"), { type: "error" });
    }
}
