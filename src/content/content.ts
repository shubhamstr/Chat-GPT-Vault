import { injectWorkspaceButtons } from "./injectButtons";

const STYLE_ID = "chatgpt-workspace-content-styles";

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
        .chatgpt-workspace-btn-container {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 10px;
            padding: 8px 0 4px;
            border-top: 1px dashed rgba(0, 0, 0, 0.08);
            width: 100%;
            box-sizing: border-box;
            flex-shrink: 0;
        }
        .chatgpt-workspace-btn-container--user {
            justify-content: flex-end;
            border-top: none;
            margin-top: 4px;
            padding: 4px 0 0;
        }
        :is(.dark, [data-theme="dark"], [style*="color-scheme: dark"]) .chatgpt-workspace-btn-container {
            border-top-color: rgba(255, 255, 255, 0.1);
        }
        .chatgpt-workspace-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background-color: rgba(0, 0, 0, 0.04);
            border: 1px solid rgba(0, 0, 0, 0.08);
            color: #4b5563;
            border-radius: 8px;
            padding: 5px 10px;
            font-size: 12px;
            font-weight: 500;
            font-family: inherit;
            line-height: 1.2;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            user-select: none;
            outline: none;
            box-sizing: border-box;
        }
        :is(.dark, [data-theme="dark"], [style*="color-scheme: dark"]) .chatgpt-workspace-btn {
            background-color: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.14);
            color: #e5e7eb;
        }
        .chatgpt-workspace-btn:hover {
            background-color: rgba(0, 0, 0, 0.08);
            border-color: rgba(0, 0, 0, 0.15);
            color: #111827;
            transform: translateY(-1px);
        }
        :is(.dark, [data-theme="dark"], [style*="color-scheme: dark"]) .chatgpt-workspace-btn:hover {
            background-color: rgba(255, 255, 255, 0.15);
            border-color: rgba(255, 255, 255, 0.24);
            color: #ffffff;
            transform: translateY(-1px);
        }
        .chatgpt-workspace-btn:active {
            transform: translateY(0);
        }
        .chatgpt-workspace-btn svg {
            color: inherit;
            flex-shrink: 0;
        }
    `;
    document.head.appendChild(style);
}

type MessageRole = "user" | "assistant";

function getRoleFromAncestors(el: Element): MessageRole | null {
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
            const convRole = cur.querySelector("[data-conversation-role]")?.getAttribute("data-conversation-role");
            if (convRole === "user" || convRole === "assistant") return convRole;
        }

        cur = cur.parentElement;
    }
    return null;
}

function getActionBarRole(bar: HTMLElement): MessageRole | null {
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

function getMessageRoot(bar: HTMLElement, role: MessageRole): HTMLElement {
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

function scanAndInject() {
    // 1. Legacy ChatGPT DOM ([data-message-author-role])
    const legacySelector = '[data-message-author-role="user"], [data-message-author-role="assistant"]';
    const legacyMessages = document.querySelectorAll(legacySelector);
    legacyMessages.forEach((msg) => {
        if (msg instanceof HTMLElement) {
            injectWorkspaceButtons(msg);
        }
    });

    // 2. Startup-v2 / virtualized-turn ChatGPT DOM (.turn-action-controls)
    const actionBars = document.querySelectorAll(".turn-action-controls");
    actionBars.forEach((bar) => {
        if (!(bar instanceof HTMLElement)) return;
        // Avoid double-injecting if already inside a handled legacy message node
        if (bar.closest(legacySelector)) return;

        const role = getActionBarRole(bar);
        if (!role) return;

        const messageEl = getMessageRoot(bar, role);
        const contentsWrap = bar.closest('[data-markdown-copy="contents"]');
        if (contentsWrap instanceof HTMLElement) {
            injectWorkspaceButtons(messageEl, {
                role,
                keyEl: bar,
                anchorEl: contentsWrap,
                position: "afterend",
            });
        } else {
            injectWorkspaceButtons(messageEl, {
                role,
                keyEl: bar,
                anchorEl: bar,
                position: "beforebegin",
            });
        }
    });
}

function isOwnNode(node: Node): boolean {
    if (!(node instanceof Element)) return false;
    return (
        node.classList.contains("chatgpt-workspace-btn-container") ||
        node.classList.contains("cw-toast-container") ||
        node.id === STYLE_ID
    );
}

function init() {
    if (!document.body) return;

    injectStyles();
    scanAndInject();

    let scanScheduled = false;
    const scheduleScan = () => {
        if (scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(() => {
            scanScheduled = false;
            scanAndInject();
        });
    };

    const observer = new MutationObserver((mutations) => {
        let shouldScan = false;
        for (const mutation of mutations) {
            if (mutation.type === "attributes") {
                shouldScan = true;
                break;
            }
            for (const node of mutation.addedNodes) {
                if (!isOwnNode(node)) {
                    shouldScan = true;
                    break;
                }
            }
            if (shouldScan) break;
        }
        if (shouldScan) {
            scheduleScan();
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
            "data-message-author-role",
            "data-content-search-unit-key",
            "data-chatgpt-search-unit-key",
            "data-transcript-key",
            "data-talvt-turn-state",
        ],
    });
}

// Run initial scripts
if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
}

