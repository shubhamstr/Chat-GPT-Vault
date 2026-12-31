import type { ImportMode, NoteItem, PromptItem, SavedItem, VaultExportData, VaultKind } from "../types";
import { computeContentHash } from "./templates";

function isStorageAvailable(): boolean {
    return (
        typeof chrome !== "undefined" &&
        typeof chrome.storage !== "undefined" &&
        typeof chrome.storage.local !== "undefined"
    );
}

function normalizeItem(item: SavedItem): SavedItem {
    const content = typeof item.content === "string" ? item.content : "";
    return {
        ...item,
        title: typeof item.title === "string" && item.title.trim() ? item.title : "Untitled",
        content,
        createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        chatUrl: typeof item.chatUrl === "string" ? item.chatUrl : "",
        tags: Array.isArray(item.tags)
            ? item.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
            : [],
        pinned: Boolean(item.pinned),
        format: item.format === "markdown" || item.format === "text" ? item.format : undefined,
        sourcePrompt: typeof item.sourcePrompt === "string" ? item.sourcePrompt : undefined,
        contentHash: item.contentHash || computeContentHash(content),
    };
}

function assertStorage() {
    if (!isStorageAvailable()) {
        throw new Error("Extension storage is unavailable. Please refresh the page.");
    }
}

export async function getNotes(): Promise<NoteItem[]> {
    assertStorage();
    const result = await chrome.storage.local.get("notes");
    const notes = (result.notes as NoteItem[]) || [];
    return notes.map(normalizeItem);
}

export async function saveNote(note: NoteItem): Promise<void> {
    assertStorage();
    const notes = await getNotes();
    const normalized = normalizeItem(note);
    const index = notes.findIndex((item) => item.id === normalized.id);
    if (index >= 0) {
        notes[index] = normalized;
    } else {
        notes.push(normalized);
    }
    await chrome.storage.local.set({ notes });
}

export async function deleteNote(id: string): Promise<void> {
    assertStorage();
    const notes = await getNotes();
    const filtered = notes.filter((item) => item.id !== id);
    await chrome.storage.local.set({ notes: filtered });
}

export async function getPrompts(): Promise<PromptItem[]> {
    assertStorage();
    const result = await chrome.storage.local.get("prompts");
    const prompts = (result.prompts as PromptItem[]) || [];
    return prompts.map(normalizeItem);
}

export async function savePrompt(prompt: PromptItem): Promise<void> {
    assertStorage();
    const prompts = await getPrompts();
    const normalized = normalizeItem(prompt);
    const index = prompts.findIndex((item) => item.id === normalized.id);
    if (index >= 0) {
        prompts[index] = normalized;
    } else {
        prompts.push(normalized);
    }
    await chrome.storage.local.set({ prompts });
}

export async function deletePrompt(id: string): Promise<void> {
    assertStorage();
    const prompts = await getPrompts();
    const filtered = prompts.filter((item) => item.id !== id);
    await chrome.storage.local.set({ prompts: filtered });
}

export async function findDuplicateItem(
    kind: VaultKind,
    content: string
): Promise<SavedItem | undefined> {
    const hash = computeContentHash(content);
    const items = kind === "note" ? await getNotes() : await getPrompts();
    return items.find((item) => item.contentHash === hash);
}

export async function getSavedHashes(): Promise<{
    notes: Map<string, NoteItem>;
    prompts: Map<string, PromptItem>;
}> {
    assertStorage();
    const [notes, prompts] = await Promise.all([getNotes(), getPrompts()]);
    const noteMap = new Map<string, NoteItem>();
    const promptMap = new Map<string, PromptItem>();
    for (const note of notes) {
        if (note.contentHash) noteMap.set(note.contentHash, note);
    }
    for (const prompt of prompts) {
        if (prompt.contentHash) promptMap.set(prompt.contentHash, prompt);
    }
    return { notes: noteMap, prompts: promptMap };
}

export async function exportVaultData(): Promise<VaultExportData> {
    const [notes, prompts] = await Promise.all([getNotes(), getPrompts()]);
    let appVersion: string | undefined;
    try {
        appVersion = chrome.runtime.getManifest().version;
    } catch {
        appVersion = undefined;
    }
    return {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        appVersion,
        notes,
        prompts,
    };
}

function isValidItemLike(value: unknown): value is SavedItem {
    if (!value || typeof value !== "object") return false;
    const obj = value as Record<string, unknown>;
    return typeof obj.content === "string" && obj.content.trim().length > 0;
}

export async function importVaultData(
    raw: unknown,
    mode: ImportMode
): Promise<{ notesCount: number; promptsCount: number }> {
    assertStorage();
    if (!raw || typeof raw !== "object") {
        throw new Error("Invalid backup file: expected a JSON object.");
    }
    const data = raw as Partial<VaultExportData>;
    const incomingNotes = Array.isArray(data.notes)
        ? data.notes.filter(isValidItemLike).map((n) =>
              normalizeItem({
                  ...n,
                  id: typeof n.id === "string" && n.id ? n.id : crypto.randomUUID(),
              })
          )
        : [];
    const incomingPrompts = Array.isArray(data.prompts)
        ? data.prompts.filter(isValidItemLike).map((p) =>
              normalizeItem({
                  ...p,
                  id: typeof p.id === "string" && p.id ? p.id : crypto.randomUUID(),
              })
          )
        : [];

    if (incomingNotes.length === 0 && incomingPrompts.length === 0) {
        throw new Error("Backup file contains no valid notes or prompts.");
    }

    if (mode === "replace") {
        await chrome.storage.local.set({
            notes: incomingNotes,
            prompts: incomingPrompts,
        });
        return { notesCount: incomingNotes.length, promptsCount: incomingPrompts.length };
    }

    // Merge mode: dedupe by id or contentHash, preserving newer edits
    const [existingNotes, existingPrompts] = await Promise.all([getNotes(), getPrompts()]);

    const mergeList = (existing: SavedItem[], incoming: SavedItem[]): SavedItem[] => {
        const result = [...existing];
        for (const item of incoming) {
            const byId = result.findIndex((x) => x.id === item.id);
            if (byId >= 0) {
                result[byId] = item;
                continue;
            }
            const byHash = result.findIndex(
                (x) => item.contentHash && x.contentHash === item.contentHash
            );
            if (byHash < 0) {
                result.push(item);
            }
        }
        return result;
    };

    const mergedNotes = mergeList(existingNotes, incomingNotes);
    const mergedPrompts = mergeList(existingPrompts, incomingPrompts);

    await chrome.storage.local.set({
        notes: mergedNotes,
        prompts: mergedPrompts,
    });

    return {
        notesCount: mergedNotes.length,
        promptsCount: mergedPrompts.length,
    };
}

export const EXTENSION_ENABLED_KEY = "extensionEnabled";

export async function getExtensionEnabled(): Promise<boolean> {
    if (!isStorageAvailable()) return true;
    const result = await chrome.storage.local.get(EXTENSION_ENABLED_KEY);
    return result[EXTENSION_ENABLED_KEY] !== false;
}

export async function setExtensionEnabled(enabled: boolean): Promise<void> {
    assertStorage();
    await chrome.storage.local.set({ [EXTENSION_ENABLED_KEY]: enabled });
}

export function onExtensionEnabledChanged(callback: (enabled: boolean) => void): () => void {
    if (
        typeof chrome === "undefined" ||
        typeof chrome.storage === "undefined" ||
        typeof chrome.storage.onChanged === "undefined"
    ) {
        return () => {};
    }
    const listener = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string
    ) => {
        if (areaName === "local" && EXTENSION_ENABLED_KEY in changes) {
            callback(changes[EXTENSION_ENABLED_KEY].newValue !== false);
        }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
}

export function onVaultChanged(callback: () => void): () => void {
    if (
        typeof chrome === "undefined" ||
        typeof chrome.storage === "undefined" ||
        typeof chrome.storage.onChanged === "undefined"
    ) {
        return () => {};
    }
    const listener = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string
    ) => {
        if (areaName === "local" && (changes.notes || changes.prompts)) {
            callback();
        }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
}
