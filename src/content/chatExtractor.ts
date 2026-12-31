import { htmlToMarkdown } from "../services/markdown";

const EXCLUDED_SELECTORS = [
    ".chatgpt-workspace-btn-container",
    '[data-markdown-copy="exclude"]',
    ".turn-action-controls",
    "[data-conversation-role]",
    ".sr-only",
].join(", ");

export function extractMessageText(messageEl: HTMLElement): string {
    // If it's a legacy assistant message, prefer .markdown to bypass native chrome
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