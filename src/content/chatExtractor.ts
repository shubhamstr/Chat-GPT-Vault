import { htmlToMarkdown } from "../services/markdown";
import type { ChatMessage } from "../types";
import { discoverConversationMessages } from "./domHelpers";

const EXCLUDED_SELECTORS = [
    ".chatgpt-workspace-btn-container",
    '[data-markdown-copy="exclude"]',
    ".turn-action-controls",
    "[data-conversation-role]",
    ".sr-only",
].join(", ");

export function extractMessageText(messageEl: HTMLElement): string {
    const markdownContainer = messageEl.querySelector(".markdown") as HTMLElement | null;
    const source = markdownContainer ?? messageEl;

    const clone = source.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(EXCLUDED_SELECTORS).forEach((el) => el.remove());
    return (clone.innerText || clone.textContent || "").trim();
}

export function extractMessageMarkdown(messageEl: HTMLElement): string {
    const markdownContainer = messageEl.querySelector(".markdown") as HTMLElement | null;
    if (markdownContainer) {
        return htmlToMarkdown(markdownContainer);
    }
    return htmlToMarkdown(messageEl);
}

/**
 * Walks discovered messages in document order to find the user prompt immediately preceding an assistant turn.
 */
export function findPreviousUserPrompt(assistantEl: HTMLElement): string | undefined {
    const messages = discoverConversationMessages();
    let idx = messages.findIndex(
        (m) => m.element === assistantEl || m.element.contains(assistantEl) || assistantEl.contains(m.element)
    );
    if (idx < 0) return undefined;

    for (idx = idx - 1; idx >= 0; idx--) {
        if (messages[idx].role === "user") {
            const text = extractMessageText(messages[idx].element);
            return text || undefined;
        }
    }
    return undefined;
}

export function getConversationTitle(): string {
    const raw = (document.title || "").replace(/\s*[-|]\s*ChatGPT\s*$/i, "").trim();
    if (raw && raw.toLowerCase() !== "chatgpt") {
        return raw;
    }
    return "ChatGPT Conversation";
}

export function extractConversation(): { title: string; url: string; messages: ChatMessage[] } {
    const discovered = discoverConversationMessages();
    const messages: ChatMessage[] = [];

    for (const item of discovered) {
        const content =
            item.role === "assistant"
                ? extractMessageMarkdown(item.element)
                : extractMessageText(item.element);
        if (content) {
            messages.push({ role: item.role, content });
        }
    }

    return {
        title: getConversationTitle(),
        url: window.location.href,
        messages,
    };
}

function findComposerElement(): HTMLElement | HTMLTextAreaElement | null {
    const byId = document.querySelector("#prompt-textarea");
    if (byId instanceof HTMLTextAreaElement || (byId instanceof HTMLElement && byId.isContentEditable)) {
        return byId;
    }

    const editables = Array.from(
        document.querySelectorAll<HTMLElement>(
            'form [contenteditable="true"], main [contenteditable="true"], div.ProseMirror[contenteditable="true"]'
        )
    );
    if (editables.length > 0) {
        return editables[editables.length - 1];
    }

    const textareas = Array.from(
        document.querySelectorAll<HTMLTextAreaElement>('form textarea, main textarea')
    );
    if (textareas.length > 0) {
        return textareas[textareas.length - 1];
    }

    return null;
}

export function insertTextIntoComposer(text: string): boolean {
    const composer = findComposerElement();
    if (!composer) return false;

    composer.focus();

    if (composer instanceof HTMLTextAreaElement) {
        const existing = composer.value;
        const nextValue = existing.trim() ? `${existing}\n\n${text}` : text;
        const setter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value"
        )?.set;
        if (setter) {
            setter.call(composer, nextValue);
        } else {
            composer.value = nextValue;
        }
        composer.dispatchEvent(new Event("input", { bubbles: true }));
        composer.dispatchEvent(new Event("change", { bubbles: true }));
        composer.setSelectionRange(nextValue.length, nextValue.length);
        return true;
    }

    // Contenteditable (ProseMirror / ChatGPT composer)
    const selection = window.getSelection();
    if (selection) {
        const range = document.createRange();
        range.selectNodeContents(composer);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
    }

    const existingText = (composer.innerText || "").trim();
    const payload = existingText ? `\n\n${text}` : text;

    let inserted: boolean;
    try {
        inserted = document.execCommand("insertText", false, payload);
    } catch {
        inserted = false;
    }

    if (!inserted) {
        const paragraphs = payload.split("\n").map((line) => {
            const p = document.createElement("p");
            if (line) {
                p.textContent = line;
            } else {
                p.appendChild(document.createElement("br"));
            }
            return p;
        });
        if (!existingText) {
            composer.innerHTML = "";
        }
        paragraphs.forEach((p) => composer.appendChild(p));
        composer.dispatchEvent(
            new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload })
        );
    }

    composer.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return true;
}
