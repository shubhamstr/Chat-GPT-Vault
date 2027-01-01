import {
    handleSaveFullThread,
    initSavedStateSync,
    injectWorkspaceButtons,
    removeInjectedButtons,
} from "./injectButtons";
import { insertTextIntoComposer } from "./chatExtractor";
import { getActionBarRole, getMessageRoot, LEGACY_MESSAGE_SELECTOR } from "./domHelpers";
import {
    destroyCommandPalette,
    initCommandPalette,
    openCommandPalette,
} from "./commandPalette";
import { getExtensionEnabled, onExtensionEnabledChanged } from "../services/storage";
import { showToast } from "../utils/toast";
import { t } from "../utils/i18n";
import type { ExtensionMessage, ExtensionResponse } from "../types";

const STYLE_ID = "chatgpt-workspace-content-styles";
let isEnabled = false;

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
        .chatgpt-workspace-btn--saved {
            background-color: rgba(16, 163, 127, 0.12);
            border-color: rgba(16, 163, 127, 0.35);
            color: #0e8f6e;
        }
        :is(.dark, [data-theme="dark"], [style*="color-scheme: dark"]) .chatgpt-workspace-btn--saved {
            background-color: rgba(16, 163, 127, 0.2);
            border-color: rgba(16, 163, 127, 0.45);
            color: #34d399;
        }
        .chatgpt-workspace-btn svg {
            color: inherit;
            flex-shrink: 0;
        }
    `;
    document.head.appendChild(style);
}

function scanAndInject() {
    if (!isEnabled) return;

    // 1. Legacy ChatGPT DOM ([data-message-author-role])
    const legacyMessages = document.querySelectorAll(LEGACY_MESSAGE_SELECTOR);
    legacyMessages.forEach((msg) => {
        if (msg instanceof HTMLElement) {
            injectWorkspaceButtons(msg);
        }
    });

    // 2. Startup-v2 / virtualized-turn ChatGPT DOM (.turn-action-controls)
    const actionBars = document.querySelectorAll(".turn-action-controls");
    actionBars.forEach((bar) => {
        if (!(bar instanceof HTMLElement)) return;
        if (bar.closest(LEGACY_MESSAGE_SELECTOR)) return;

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
        node.classList.contains("cw-command-palette-overlay") ||
        node.classList.contains("cw-fab-trigger") ||
        node.id === STYLE_ID ||
        node.id === "cw-command-palette-styles" ||
        node.id === "chatgpt-workspace-toast-styles"
    );
}

function registerMessageListener() {
    if (typeof chrome === "undefined" || !chrome.runtime?.onMessage) return;

    chrome.runtime.onMessage.addListener(
        (
            message: ExtensionMessage,
            _sender,
            sendResponse: (response: ExtensionResponse) => void
        ) => {
            if (!message || typeof message !== "object") return false;

            if (message.type === "PING") {
                sendResponse({ ok: true });
                return false;
            }

            if (message.type === "INSERT_PROMPT") {
                const inserted = insertTextIntoComposer(message.text);
                if (inserted) {
                    showToast(t("toastPromptInserted"), { type: "success", duration: 1800 });
                    sendResponse({ ok: true });
                } else {
                    sendResponse({ ok: false, error: t("errorComposerNotFound") });
                }
                return false;
            }

            if (message.type === "SAVE_FULL_THREAD") {
                handleSaveFullThread()
                    .then((res) => sendResponse(res))
                    .catch((err) =>
                        sendResponse({
                            ok: false,
                            error: err instanceof Error ? err.message : String(err),
                        })
                    );
                return true; // keep channel open for async response
            }

            if (message.type === "OPEN_PALETTE") {
                void openCommandPalette();
                sendResponse({ ok: true });
                return false;
            }

            if (message.type === "SHOW_TOAST") {
                showToast(message.message, { type: message.toastType || "success", duration: 2500 });
                sendResponse({ ok: true });
                return false;
            }

            return false;
        }
    );
}

function enablePageFeatures() {
    isEnabled = true;
    injectStyles();
    initSavedStateSync();
    initCommandPalette();
    scanAndInject();
}

function disablePageFeatures() {
    isEnabled = false;
    removeInjectedButtons();
    destroyCommandPalette();
}

function init() {
    if (!document.body) return;

    registerMessageListener();

    let scanScheduled = false;
    const scheduleScan = () => {
        if (!isEnabled || scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(() => {
            scanScheduled = false;
            scanAndInject();
        });
    };

    const observer = new MutationObserver((mutations) => {
        if (!isEnabled) return;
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

    void getExtensionEnabled().then((enabled) => {
        if (enabled) {
            enablePageFeatures();
        } else {
            disablePageFeatures();
        }
    });

    onExtensionEnabledChanged((enabled) => {
        if (enabled) {
            enablePageFeatures();
        } else {
            disablePageFeatures();
        }
    });
}

if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
}
