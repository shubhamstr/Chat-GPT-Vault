import { saveNote, savePrompt } from "../services/storage";
import { computeContentHash } from "../services/templates";
import type { SavedItem } from "../types";

const MENU_PARENT_ID = "chatgpt-vault-menu";
const MENU_SAVE_NOTE_ID = "chatgpt-vault-save-note";
const MENU_SAVE_PROMPT_ID = "chatgpt-vault-save-prompt";

function setupContextMenus() {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
            id: MENU_PARENT_ID,
            title: "ChatGPT Vault",
            contexts: ["selection"],
        });
        chrome.contextMenus.create({
            id: MENU_SAVE_NOTE_ID,
            parentId: MENU_PARENT_ID,
            title: "Save selection as Note",
            contexts: ["selection"],
        });
        chrome.contextMenus.create({
            id: MENU_SAVE_PROMPT_ID,
            parentId: MENU_PARENT_ID,
            title: "Save selection as Prompt",
            contexts: ["selection"],
        });
    });
}

function getDefaultTitle(text: string): string {
    const clean = text.trim().replace(/\s+/g, " ");
    if (clean.length <= 42) return clean || "Untitled";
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
});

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
                        message: isNote ? "Selection saved as Note!" : "Selection saved as Prompt!",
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
