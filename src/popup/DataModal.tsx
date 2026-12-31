import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { exportVaultData, importVaultData } from "../services/storage";
import { vaultToMarkdown } from "../services/markdown";
import type { ImportMode, NoteItem, PromptItem } from "../types";

interface DataModalProps {
    notes: NoteItem[];
    prompts: PromptItem[];
    onImported: (message: string) => void;
    onClose: () => void;
}

function downloadFile(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export default function DataModal({ notes, prompts, onImported, onClose }: DataModalProps) {
    const [importMode, setImportMode] = useState<ImportMode>("merge");
    const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const dateStamp = new Date().toISOString().slice(0, 10);

    const handleExportJson = async () => {
        setBusy(true);
        setStatus(null);
        try {
            const data = await exportVaultData();
            downloadFile(
                JSON.stringify(data, null, 2),
                `chatgpt-vault-backup-${dateStamp}.json`,
                "application/json"
            );
            setStatus({
                kind: "success",
                text: `Exported ${data.notes.length} notes & ${data.prompts.length} prompts as JSON.`,
            });
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : "Failed to export JSON.",
            });
        } finally {
            setBusy(false);
        }
    };

    const handleExportMarkdown = () => {
        setStatus(null);
        try {
            const md = vaultToMarkdown(notes, prompts);
            downloadFile(md, `chatgpt-vault-${dateStamp}.md`, "text/markdown;charset=utf-8");
            setStatus({
                kind: "success",
                text: `Exported ${notes.length} notes & ${prompts.length} prompts as Markdown.`,
            });
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : "Failed to export Markdown.",
            });
        }
    };

    const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setBusy(true);
        setStatus(null);
        try {
            const text = await file.text();
            const parsed: unknown = JSON.parse(text);
            const result = await importVaultData(parsed, importMode);
            const message =
                importMode === "merge"
                    ? `Merged! Vault now has ${result.notesCount} notes & ${result.promptsCount} prompts.`
                    : `Replaced! Imported ${result.notesCount} notes & ${result.promptsCount} prompts.`;
            setStatus({ kind: "success", text: message });
            onImported(message);
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : "Failed to import backup file.",
            });
        } finally {
            setBusy(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h3 className="modal-title">Export / Import Vault</h3>
                    <button type="button" className="modal-close" onClick={onClose} title="Close">
                        &times;
                    </button>
                </div>

                <div className="modal-body">
                    <div className="data-section">
                        <span className="var-label">Export ({notes.length} notes, {prompts.length} prompts)</span>
                        <div className="data-btn-row">
                            <button
                                type="button"
                                className="btn-secondary data-btn"
                                disabled={busy}
                                onClick={handleExportJson}
                            >
                                Export JSON Backup
                            </button>
                            <button
                                type="button"
                                className="btn-secondary data-btn"
                                disabled={busy}
                                onClick={handleExportMarkdown}
                            >
                                Export All (.md)
                            </button>
                        </div>
                    </div>

                    <div className="data-divider" />

                    <div className="data-section">
                        <span className="var-label">Import JSON Backup</span>
                        <div className="import-mode-row">
                            <label className="radio-pill">
                                <input
                                    type="radio"
                                    name="importMode"
                                    checked={importMode === "merge"}
                                    onChange={() => setImportMode("merge")}
                                />
                                <span>Merge (keep existing)</span>
                            </label>
                            <label className="radio-pill">
                                <input
                                    type="radio"
                                    name="importMode"
                                    checked={importMode === "replace"}
                                    onChange={() => setImportMode("replace")}
                                />
                                <span>Replace all</span>
                            </label>
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".json,application/json"
                            className="hidden-file-input"
                            onChange={handleFileChange}
                        />
                        <button
                            type="button"
                            className="btn-primary data-btn"
                            disabled={busy}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            Choose JSON File...
                        </button>
                    </div>

                    {status && (
                        <div className={`data-status data-status--${status.kind}`}>
                            {status.text}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
