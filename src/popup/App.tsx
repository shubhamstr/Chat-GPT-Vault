import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import SearchBar from "./SearchBar";
import NotesTab from "./NotesTab";
import PromptsTab from "./PromptsTab";
import VariableModal from "./VariableModal";
import DataModal from "./DataModal";
import {
    getNotes,
    deleteNote,
    saveNote,
    getPrompts,
    deletePrompt,
    savePrompt,
    onVaultChanged,
    getExtensionEnabled,
    setExtensionEnabled,
    onExtensionEnabledChanged,
} from "../services/storage";
import { copyText } from "../services/clipboard";
import { computeContentHash, extractTemplateVariables } from "../services/templates";
import { t } from "../utils/i18n";
import type {
    ExtensionMessage,
    ExtensionResponse,
    NoteItem,
    PromptItem,
    SavedItem,
    SortOption,
} from "../types";
import "./popup.css";

interface PopupNotice {
    text: string;
    kind: "success" | "info" | "error";
}

function getAppVersion(): string {
    try {
        return chrome.runtime.getManifest().version;
    } catch {
        return "dev";
    }
}

async function getActiveChatGptTab(): Promise<chrome.tabs.Tab | null> {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id && tab.url?.startsWith("https://chatgpt.com/")) {
            return tab;
        }
        return null;
    } catch {
        return null;
    }
}

async function sendToTab(tabId: number, message: ExtensionMessage): Promise<ExtensionResponse> {
    return new Promise((resolve) => {
        chrome.tabs.sendMessage(tabId, message, (response: ExtensionResponse | undefined) => {
            if (chrome.runtime.lastError) {
                resolve({ ok: false, error: chrome.runtime.lastError.message });
                return;
            }
            resolve(response ?? { ok: false, error: "No response from page." });
        });
    });
}

function sortItems<T extends SavedItem>(items: T[], sort: SortOption): T[] {
    const copy = [...items];
    copy.sort((a, b) => {
        if (sort === "pinned-newest") {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) {
                return a.pinned ? -1 : 1;
            }
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        if (sort === "newest") {
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        if (sort === "oldest") {
            return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    });
    return copy;
}

export default function App() {
    const [tab, setTab] = useState<"notes" | "prompts">("notes");
    const [notes, setNotes] = useState<NoteItem[]>([]);
    const [prompts, setPrompts] = useState<PromptItem[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedTag, setSelectedTag] = useState<string | null>(null);
    const [sortBy, setSortBy] = useState<SortOption>("pinned-newest");
    const [loading, setLoading] = useState(true);
    const [enabled, setEnabled] = useState(true);
    const [isChatGptTab, setIsChatGptTab] = useState(false);
    const [showDataModal, setShowDataModal] = useState(false);
    const [variablePrompt, setVariablePrompt] = useState<{
        prompt: PromptItem;
        mode: "insert" | "copy";
    } | null>(null);
    const [notice, setNotice] = useState<PopupNotice | null>(null);
    const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const version = useMemo(() => getAppVersion(), []);

    const notify = useCallback((text: string, kind: "success" | "info" | "error" = "success") => {
        setNotice({ text, kind });
        if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => {
            setNotice(null);
        }, 2800);
    }, []);

    const loadData = useCallback(async () => {
        try {
            const [fetchedNotes, fetchedPrompts] = await Promise.all([getNotes(), getPrompts()]);
            setNotes(fetchedNotes);
            setPrompts(fetchedPrompts);
        } catch (err) {
            console.error("Failed to load vault data:", err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        async function initLoad() {
            try {
                const [fetchedNotes, fetchedPrompts] = await Promise.all([
                    getNotes(),
                    getPrompts(),
                ]);
                if (!cancelled) {
                    setNotes(fetchedNotes);
                    setPrompts(fetchedPrompts);
                }
            } catch (err) {
                console.error("Failed to load vault data:", err);
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }
        void initLoad();
        void getExtensionEnabled().then((state) => {
            if (!cancelled) setEnabled(state);
        });
        void getActiveChatGptTab().then((t) => {
            if (!cancelled) setIsChatGptTab(Boolean(t));
        });
        const unsub = onVaultChanged(() => {
            void initLoad();
        });
        const unsubEnabled = onExtensionEnabledChanged((state) => {
            if (!cancelled) setEnabled(state);
        });
        return () => {
            cancelled = true;
            unsub();
            unsubEnabled();
            if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        };
    }, []);

    const handleDeleteNote = async (id: string) => {
        try {
            await deleteNote(id);
            setNotes((prev) => prev.filter((item) => item.id !== id));
            notify(t("popupNoticeNoteDeleted"), "info");
        } catch (err) {
            console.error("Failed to delete note:", err);
            notify(t("popupNoticeDeleteNoteFailed"), "error");
        }
    };

    const handleDeletePrompt = async (id: string) => {
        try {
            await deletePrompt(id);
            setPrompts((prev) => prev.filter((item) => item.id !== id));
            notify(t("popupNoticePromptDeleted"), "info");
        } catch (err) {
            console.error("Failed to delete prompt:", err);
            notify(t("popupNoticeDeletePromptFailed"), "error");
        }
    };

    const handleUpdateNote = async (
        id: string,
        patch: Partial<Pick<SavedItem, "title" | "content" | "tags" | "pinned">>
    ) => {
        try {
            const note = notes.find((item) => item.id === id);
            if (!note) return;
            const nextContent = patch.content ?? note.content;
            const updatedNote: NoteItem = {
                ...note,
                ...patch,
                content: nextContent,
                updatedAt: new Date().toISOString(),
                contentHash: computeContentHash(nextContent),
            };
            await saveNote(updatedNote);
            setNotes((prev) => prev.map((item) => (item.id === id ? updatedNote : item)));
        } catch (err) {
            console.error("Failed to update note:", err);
            notify(t("popupNoticeUpdateNoteFailed"), "error");
        }
    };

    const handleUpdatePrompt = async (
        id: string,
        patch: Partial<Pick<SavedItem, "title" | "content" | "tags" | "pinned">>
    ) => {
        try {
            const promptItem = prompts.find((item) => item.id === id);
            if (!promptItem) return;
            const nextContent = patch.content ?? promptItem.content;
            const updatedPrompt: PromptItem = {
                ...promptItem,
                ...patch,
                content: nextContent,
                updatedAt: new Date().toISOString(),
                contentHash: computeContentHash(nextContent),
            };
            await savePrompt(updatedPrompt);
            setPrompts((prev) => prev.map((item) => (item.id === id ? updatedPrompt : item)));
        } catch (err) {
            console.error("Failed to update prompt:", err);
            notify(t("popupNoticeUpdatePromptFailed"), "error");
        }
    };

    const executeInsertPrompt = async (text: string) => {
        const activeTab = await getActiveChatGptTab();
        if (!activeTab?.id) {
            await copyText(text);
            notify(t("popupNoticeNoActiveTabCopied"), "info");
            return;
        }
        const res = await sendToTab(activeTab.id, { type: "INSERT_PROMPT", text });
        if (res.ok) {
            notify(t("popupNoticeInserted"), "success");
        } else {
            await copyText(text);
            notify(t("popupNoticeCopiedRefreshTab"), "info");
        }
    };

    const handleInsertPromptClick = (item: PromptItem) => {
        if (extractTemplateVariables(item.content).length > 0) {
            setVariablePrompt({ prompt: item, mode: "insert" });
            return;
        }
        void executeInsertPrompt(item.content);
    };

    const handleCopyPromptClick = (item: PromptItem, e: MouseEvent<HTMLButtonElement>) => {
        if (extractTemplateVariables(item.content).length > 0) {
            setVariablePrompt({ prompt: item, mode: "copy" });
            return;
        }
        const btn = e.currentTarget;
        void copyText(item.content)
            .then(() => {
                const originalHTML = btn.innerHTML;
                btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:#10a37f"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
                setTimeout(() => {
                    btn.innerHTML = originalHTML;
                }, 1500);
                notify(t("copiedToClipboard"), "success");
            })
            .catch(() => notify(t("copyFailed"), "error"));
    };

    const handleVariableConfirm = async (filledText: string, mode: "insert" | "copy") => {
        setVariablePrompt(null);
        if (mode === "insert") {
            await executeInsertPrompt(filledText);
        } else {
            try {
                await copyText(filledText);
                notify(t("popupNoticeCopiedFilledPrompt"), "success");
            } catch {
                notify(t("copyFailed"), "error");
            }
        }
    };

    const handleToggleEnabled = async () => {
        const next = !enabled;
        try {
            await setExtensionEnabled(next);
            setEnabled(next);
            notify(
                next ? t("popupNoticeEnabled") : t("popupNoticePaused"),
                next ? "success" : "info"
            );
        } catch (err) {
            console.error("Failed to toggle extension state:", err);
            notify(t("popupNoticeToggleFailed"), "error");
        }
    };

    const handleSaveFullThread = async () => {
        const activeTab = await getActiveChatGptTab();
        if (!activeTab?.id) {
            notify(t("popupNoticeOpenChatFirst"), "info");
            return;
        }
        const res = await sendToTab(activeTab.id, { type: "SAVE_FULL_THREAD" });
        if (res.ok) {
            notify(
                res.count
                    ? t("threadSavedWithCount", [String(res.count)])
                    : t("popupNoticeThreadSaved"),
                "success"
            );
            setTab("notes");
        } else {
            notify(res.error || t("popupNoticeRefreshAndRetry"), "error");
        }
    };

    const currentList = tab === "notes" ? notes : prompts;

    const availableTags = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of currentList) {
            for (const tag of item.tags || []) {
                counts.set(tag, (counts.get(tag) || 0) + 1);
            }
        }
        return Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([tag, count]) => ({ tag, count }));
    }, [currentList]);

    const filterAndSortItems = useCallback(
        <T extends SavedItem>(items: T[]): T[] => {
            const q = searchQuery.trim().toLowerCase();
            const filtered = items.filter((item) => {
                if (selectedTag && !(item.tags || []).includes(selectedTag)) {
                    return false;
                }
                if (!q) return true;
                return (
                    item.title.toLowerCase().includes(q) ||
                    item.content.toLowerCase().includes(q) ||
                    (item.tags || []).some((tag) => tag.toLowerCase().includes(q))
                );
            });
            return sortItems(filtered, sortBy);
        },
        [searchQuery, selectedTag, sortBy]
    );

    const filteredNotes = useMemo(() => filterAndSortItems(notes), [notes, filterAndSortItems]);
    const filteredPrompts = useMemo(
        () => filterAndSortItems(prompts),
        [prompts, filterAndSortItems]
    );
    const hasActiveFilter = Boolean(searchQuery.trim() || selectedTag);

    return (
        <div className="dashboard-container">
            <header className="dashboard-header">
                <div className="brand">
                    <span className={`brand-icon ${enabled ? "" : "brand-icon--disabled"}`}>⚡</span>
                    <h1 className="brand-title">{t("extensionName")}</h1>
                    <span className="version">v{version}</span>
                </div>

                <div className="header-actions">
                    {isChatGptTab && (
                        <button
                            type="button"
                            className="header-btn"
                            onClick={handleSaveFullThread}
                            title={t("headerSaveThreadTitle")}
                        >
                            {t("paletteSaveThread")}
                        </button>
                    )}
                    <button
                        type="button"
                        className="header-btn header-btn--icon"
                        onClick={() => setShowDataModal(true)}
                        title={t("headerExportImportTitle")}
                    >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="17 8 12 3 7 8"></polyline>
                            <line x1="12" y1="3" x2="12" y2="15"></line>
                        </svg>
                    </button>
                    <button
                        type="button"
                        className={`header-btn header-btn--icon ${enabled ? "header-btn--toggle-on" : "header-btn--toggle-off"}`}
                        onClick={() => void handleToggleEnabled()}
                        aria-pressed={enabled}
                        aria-label={enabled ? t("headerDisableAria") : t("headerEnableAria")}
                        title={enabled ? t("headerDisableTitle") : t("headerEnableTitle")}
                    >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path>
                            <line x1="12" y1="2" x2="12" y2="12"></line>
                        </svg>
                    </button>
                </div>
            </header>

            {!enabled && (
                <div className="paused-banner" role="status">
                    <span>{t("pausedBannerText")}</span>
                    <button
                        type="button"
                        className="paused-banner-btn"
                        onClick={() => void handleToggleEnabled()}
                    >
                        {t("pausedBannerEnable")}
                    </button>
                </div>
            )}

            <nav className="tabs">
                <button
                    type="button"
                    className={`tab-btn ${tab === "notes" ? "active" : ""}`}
                    onClick={() => {
                        setTab("notes");
                        setSearchQuery("");
                        setSelectedTag(null);
                    }}
                >
                    <span>📝 {t("tabNotes")}</span>
                    <span className="tab-count">{notes.length}</span>
                </button>
                <button
                    type="button"
                    className={`tab-btn ${tab === "prompts" ? "active" : ""}`}
                    onClick={() => {
                        setTab("prompts");
                        setSearchQuery("");
                        setSelectedTag(null);
                    }}
                >
                    <span>💾 {t("tabPrompts")}</span>
                    <span className="tab-count">{prompts.length}</span>
                </button>
            </nav>

            <div className="controls-panel">
                <div className="search-sort-row">
                    <SearchBar
                        value={searchQuery}
                        onChange={setSearchQuery}
                        placeholder={
                            tab === "notes"
                                ? t("searchNotesPlaceholder")
                                : t("searchPromptsPlaceholder")
                        }
                    />
                    <select
                        className="sort-select"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        title={t("sortTitle")}
                    >
                        <option value="pinned-newest">{t("sortPinnedNewest")}</option>
                        <option value="newest">{t("sortNewest")}</option>
                        <option value="oldest">{t("sortOldest")}</option>
                        <option value="title">{t("sortTitleAZ")}</option>
                    </select>
                </div>

                {availableTags.length > 0 && (
                    <div className="tag-filter-bar">
                        <button
                            type="button"
                            className={`tag-chip ${selectedTag === null ? "active" : ""}`}
                            onClick={() => setSelectedTag(null)}
                        >
                            {t("tagFilterAll")}
                        </button>
                        {availableTags.map(({ tag, count }) => (
                            <button
                                key={tag}
                                type="button"
                                className={`tag-chip ${selectedTag === tag ? "active" : ""}`}
                                onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                            >
                                <span>{tag}</span>
                                <span className="tag-chip-count">{count}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {notice && (
                <div className={`popup-notice popup-notice--${notice.kind}`}>
                    {notice.text}
                </div>
            )}

            {loading ? (
                <div className="empty-state">
                    <p className="empty-text">{t("loadingVault")}</p>
                </div>
            ) : tab === "notes" ? (
                <NotesTab
                    notes={filteredNotes}
                    hasActiveFilter={hasActiveFilter}
                    onDelete={handleDeleteNote}
                    onUpdateItem={handleUpdateNote}
                    onNotify={notify}
                />
            ) : (
                <PromptsTab
                    prompts={filteredPrompts}
                    hasActiveFilter={hasActiveFilter}
                    onDelete={handleDeletePrompt}
                    onUpdateItem={handleUpdatePrompt}
                    onInsertPrompt={handleInsertPromptClick}
                    onCopyPrompt={handleCopyPromptClick}
                    onNotify={notify}
                />
            )}

            {variablePrompt && (
                <VariableModal
                    prompt={variablePrompt.prompt}
                    mode={variablePrompt.mode}
                    onConfirm={handleVariableConfirm}
                    onClose={() => setVariablePrompt(null)}
                />
            )}

            {showDataModal && (
                <DataModal
                    notes={notes}
                    prompts={prompts}
                    onImported={(msg) => {
                        void loadData();
                        notify(msg, "success");
                    }}
                    onClose={() => setShowDataModal(false)}
                />
            )}
        </div>
    );
}
