export type MessageRole = "user" | "assistant";

export const LEGACY_MESSAGE_SELECTOR =
    '[data-message-author-role="user"], [data-message-author-role="assistant"]';

export function getRoleFromAncestors(el: Element): MessageRole | null {
    let cur: Element | null = el;
    while (cur && cur !== document.body) {
        const searchKey =
            cur.getAttribute("data-content-search-unit-key") ||
            cur.getAttribute("data-chatgpt-search-unit-key") ||
            "";
        if (searchKey.endsWith(":user")) return "user";
        if (searchKey.endsWith(":assistant")) return "assistant";

        const transcriptKey = cur.getAttribute("data-transcript-key") || "";
        if (transcriptKey.startsWith("user-message-")) return "user";
        if (transcriptKey.startsWith("assistant-message-")) return "assistant";

        if (cur.hasAttribute("data-accepted-prompt-id")) return "user";

        if (cur.hasAttribute("data-transcript-key")) {
            const convRole = cur
                .querySelector("[data-conversation-role]")
                ?.getAttribute("data-conversation-role");
            if (convRole === "user" || convRole === "assistant") return convRole;
        }

        cur = cur.parentElement;
    }
    return null;
}

export function getActionBarRole(bar: HTMLElement): MessageRole | null {
    const ancestorRole = getRoleFromAncestors(bar);
    if (ancestorRole) return ancestorRole;

    if (bar.closest('[class*="group/user-message"]')) return "user";

    const labels = Array.from(bar.querySelectorAll("button[aria-label]")).map((btn) =>
        (btn.getAttribute("aria-label") || "").toLowerCase()
    );
    if (labels.some((l) => l === "copy message" || l === "edit message" || l === "share prompt")) {
        return "user";
    }
    if (
        labels.some(
            (l) =>
                l === "feedback" ||
                l === "read aloud" ||
                l === "sources" ||
                l === "good response" ||
                l === "bad response"
        )
    ) {
        return "assistant";
    }

    return null;
}

export function getMessageRoot(bar: HTMLElement, role: MessageRole): HTMLElement {
    const unitMatch = bar.closest(
        `[data-content-search-unit-key$=":${role}"], [data-chatgpt-search-unit-key$=":${role}"]`
    );
    if (unitMatch instanceof HTMLElement) return unitMatch;

    if (role === "user") {
        const promptMatch = bar.closest(
            '[data-accepted-prompt-id], [data-transcript-key^="user-message-"], [class*="group/user-message"]'
        );
        if (promptMatch instanceof HTMLElement) return promptMatch;
    } else {
        const transcriptMatch = bar.closest(
            "[data-transcript-key], [data-content-search-unit-key], [data-chatgpt-search-unit-key]"
        );
        if (transcriptMatch instanceof HTMLElement) return transcriptMatch;
    }

    const contentsWrap = bar.closest('[data-markdown-copy="contents"]');
    if (contentsWrap?.parentElement instanceof HTMLElement) {
        return contentsWrap.parentElement;
    }

    return bar.parentElement instanceof HTMLElement ? bar.parentElement : bar;
}

export interface DiscoveredMessage {
    role: MessageRole;
    element: HTMLElement;
    bar?: HTMLElement;
}

export function discoverConversationMessages(): DiscoveredMessage[] {
    const seen = new Set<HTMLElement>();
    const items: DiscoveredMessage[] = [];

    // 1. Legacy ChatGPT DOM
    document.querySelectorAll(LEGACY_MESSAGE_SELECTOR).forEach((el) => {
        if (!(el instanceof HTMLElement) || seen.has(el)) return;
        const role = el.getAttribute("data-message-author-role");
        if (role !== "user" && role !== "assistant") return;
        seen.add(el);
        items.push({ role, element: el });
    });

    // 2. Startup-v2 / virtualized-turn DOM
    document.querySelectorAll(".turn-action-controls").forEach((bar) => {
        if (!(bar instanceof HTMLElement)) return;
        if (bar.closest(LEGACY_MESSAGE_SELECTOR)) return;

        const role = getActionBarRole(bar);
        if (!role) return;

        const element = getMessageRoot(bar, role);
        if (seen.has(element)) return;
        seen.add(element);
        items.push({ role, element, bar });
    });

    // Sort in DOM document order
    items.sort((a, b) => {
        if (a.element === b.element) return 0;
        const pos = a.element.compareDocumentPosition(b.element);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
        return 0;
    });

    return items;
}
