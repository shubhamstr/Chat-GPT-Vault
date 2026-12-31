export interface SavedItem {
    id: string;
    title: string;
    content: string;
    createdAt: string;
    updatedAt?: string;
    chatUrl: string;
    tags: string[];
    pinned?: boolean;
    format?: "text" | "markdown";
    sourcePrompt?: string;
    contentHash?: string;
}

export type PromptItem = SavedItem;
export type NoteItem = SavedItem;

export type VaultKind = "note" | "prompt";
export type SortOption = "pinned-newest" | "newest" | "oldest" | "title";
export type ImportMode = "merge" | "replace";

export interface ChatMessage {
    role: "user" | "assistant";
    content: string;
}

export interface VaultExportData {
    schemaVersion: number;
    exportedAt: string;
    appVersion?: string;
    notes: NoteItem[];
    prompts: PromptItem[];
}

export type ExtensionMessage =
    | { type: "INSERT_PROMPT"; text: string }
    | { type: "SAVE_FULL_THREAD" }
    | { type: "OPEN_PALETTE" }
    | { type: "SHOW_TOAST"; message: string; toastType?: "success" | "error" | "info" }
    | { type: "PING" };

export interface ExtensionResponse {
    ok: boolean;
    error?: string;
    count?: number;
    title?: string;
}
