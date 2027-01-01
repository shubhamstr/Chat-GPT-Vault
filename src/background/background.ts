import {
    getExtensionEnabled,
    onExtensionEnabledChanged,
    saveNote,
    savePrompt,
} from "../services/storage";
import { computeContentHash } from "../services/templates";
import { t } from "../utils/i18n";
import type { SavedItem } from "../types";

const MENU_PARENT_ID = "chatgpt-vault-menu";
const MENU_SAVE_NOTE_ID = "chatgpt-vault-save-note";
const MENU_SAVE_PROMPT_ID = "chatgpt-vault-save-prompt";

const ENABLED_ICON_PATHS: chrome.action.TabIconDetails["path"] = {
    "16": "/icon.png",
    "32": "/icon.png",
    "48": "/icon.png",
    "128": "/icon.png",
};

const DISABLED_ICON_PATHS: chrome.action.TabIconDetails["path"] = {
    "16": "/icon-disabled.png",
    "32": "/icon-disabled.png",
    "48": "/icon-disabled.png",
    "128": "/icon-disabled.png",
};

function isChatGptUrl(url?: string): boolean {
    return Boolean(url?.startsWith("https://chatgpt.com/"));
}

async function applyTabIcon(tabId: number, url: string | undefined, enabled: boolean) {
    const isActive = enabled && isChatGptUrl(url);
    const title = !enabled
        ? t("actionTitleDisabled")
        : isActive
          ? t("extensionName")
          : t("actionTitleInactive");

    try {
        await Promise.all([
            chrome.action.setIcon({
                tabId,
                path: isActive ? ENABLED_ICON_PATHS : DISABLED_ICON_PATHS,
            }),
            chrome.action.setTitle({ tabId, title }),
        ]);
    } catch {
        // Ignore errors for closed or restricted tabs
    }
}

async function updateTabIcon(tabId: number, knownUrl?: string) {
    try {
        const enabled = await getExtensionEnabled();
        let url = knownUrl;
        if (url === undefined) {
            const tab = await chrome.tabs.get(tabId);
            url = tab.url;
        }
        await applyTabIcon(tabId, url, enabled);
    } catch {
        // Ignore errors for closed or restricted tabs
    }
}

async function refreshAllTabIcons() {
    try {
        const enabled = await getExtensionEnabled();
        const defaultTitle = enabled
            ? t("actionTitleInactive")
            : t("actionTitleDisabled");

        await Promise.all([
            chrome.action.setIcon({ path: DISABLED_ICON_PATHS }),
            chrome.action.setTitle({ title: defaultTitle }),
        ]);

        const tabs = await chrome.tabs.query({});
        await Promise.all(
            tabs
                .filter((tab): tab is chrome.tabs.Tab & { id: number } => typeof tab.id === "number")
                .map((tab) => applyTabIcon(tab.id, tab.url, enabled))
        );
    } catch {
        // Ignore icon refresh errors
    }
}

function setupContextMenus() {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
            id: MENU_PARENT_ID,
            title: t("extensionName"),
            contexts: ["selection"],
        });
        chrome.contextMenus.create({
            id: MENU_SAVE_NOTE_ID,
            parentId: MENU_PARENT_ID,
            title: t("menuSaveNote"),
            contexts: ["selection"],
        });
        chrome.contextMenus.create({
            id: MENU_SAVE_PROMPT_ID,
            parentId: MENU_PARENT_ID,
            title: t("menuSavePrompt"),
            contexts: ["selection"],
        });
    });
}

function getDefaultTitle(text: string): string {
    const clean = text.trim().replace(/\s+/g, " ");
    if (clean.length <= 42) return clean || t("untitled");
    return clean.slice(0, 39) + "...";
}

async function flashBadge(text: string, color: string) {
    try {
        await chrome.action.setBadgeBackgroundColor({ color });
        await chrome.action.setBadgeText({ text });
        setTimeout(() => {
            void chrome.action.setBadgeText({ text: "" });
        }, 2000);
    } catch {
        // Ignore badge errors
    }
}

chrome.runtime.onInstalled.addListener(() => {
    setupContextMenus();
    void refreshAllTabIcons();
});

chrome.runtime.onStartup.addListener(() => {
    setupContextMenus();
    void refreshAllTabIcons();
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
    void updateTabIcon(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url !== undefined || changeInfo.status === "complete") {
        void updateTabIcon(tabId, changeInfo.url ?? tab.url);
    }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return;
    chrome.tabs
        .query({ active: true, windowId })
        .then(([tab]) => {
            if (tab?.id !== undefined) {
                void updateTabIcon(tab.id, tab.url);
            }
        })
        .catch(() => {});
});

onExtensionEnabledChanged(() => {
    void refreshAllTabIcons();
});

void refreshAllTabIcons();

chrome.contextMenus.onClicked.addListener((info, tab) => {
    const selection = info.selectionText?.trim();
    if (!selection) return;

    const isNote = info.menuItemId === MENU_SAVE_NOTE_ID;
    const isPrompt = info.menuItemId === MENU_SAVE_PROMPT_ID;
    if (!isNote && !isPrompt) return;

    const item: SavedItem = {
        id: crypto.randomUUID(),
        title: getDefaultTitle(selection),
        content: selection,
        createdAt: new Date().toISOString(),
        chatUrl: info.pageUrl || tab?.url || "",
        tags: [],
        format: "text",
        contentHash: computeContentHash(selection),
    };

    const action = isNote ? saveNote(item) : savePrompt(item);
    action
        .then(async () => {
            await flashBadge("✓", "#10a37f");
            if (tab?.id && tab.url?.startsWith("https://chatgpt.com/")) {
                chrome.tabs
                    .sendMessage(tab.id, {
                        type: "SHOW_TOAST",
                        message: isNote ? t("toastSelectionSavedNote") : t("toastSelectionSavedPrompt"),
                        toastType: "success",
                    })
                    .catch(() => {});
            }
        })
        .catch(async (err) => {
            console.error("Failed to save selection:", err);
            await flashBadge("!", "#ef4444");
        });
});
