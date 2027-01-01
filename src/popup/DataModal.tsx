import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { exportVaultData, importVaultData } from "../services/storage";
import { vaultToMarkdown } from "../services/markdown";
import { t } from "../utils/i18n";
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
                text: t("dataModalExportedJsonStatus", [
                    String(data.notes.length),
                    String(data.prompts.length),
                ]),
            });
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : t("dataModalExportJsonFailed"),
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
                text: t("dataModalExportedMdStatus", [
                    String(notes.length),
                    String(prompts.length),
                ]),
            });
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : t("dataModalExportMdFailed"),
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
                    ? t("dataModalMergedStatus", [
                          String(result.notesCount),
                          String(result.promptsCount),
                      ])
                    : t("dataModalReplacedStatus", [
                          String(result.notesCount),
                          String(result.promptsCount),
                      ]);
            setStatus({ kind: "success", text: message });
            onImported(message);
        } catch (err) {
            setStatus({
                kind: "error",
                text: err instanceof Error ? err.message : t("dataModalImportFailed"),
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
                    <h3 className="modal-title">{t("dataModalTitle")}</h3>
                    <button type="button" className="modal-close" onClick={onClose} title={t("close")}>
                        &times;
                    </button>
                </div>

                <div className="modal-body">
                    <div className="data-section">
                        <span className="var-label">
                            {t("dataModalExportLabel", [String(notes.length), String(prompts.length)])}
                        </span>
                        <div className="data-btn-row">
                            <button
                                type="button"
                                className="btn-secondary data-btn"
                                disabled={busy}
                                onClick={handleExportJson}
                            >
                                {t("dataModalExportJsonBtn")}
                            </button>
                            <button
                                type="button"
                                className="btn-secondary data-btn"
                                disabled={busy}
                                onClick={handleExportMarkdown}
                            >
                                {t("dataModalExportMdBtn")}
                            </button>
                        </div>
                    </div>

                    <div className="data-divider" />

                    <div className="data-section">
                        <span className="var-label">{t("dataModalImportLabel")}</span>
                        <div className="import-mode-row">
                            <label className="radio-pill">
                                <input
                                    type="radio"
                                    name="importMode"
                                    checked={importMode === "merge"}
                                    onChange={() => setImportMode("merge")}
                                />
                                <span>{t("dataModalImportMerge")}</span>
                            </label>
                            <label className="radio-pill">
                                <input
                                    type="radio"
                                    name="importMode"
                                    checked={importMode === "replace"}
                                    onChange={() => setImportMode("replace")}
                                />
                                <span>{t("dataModalImportReplace")}</span>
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
                            {t("dataModalChooseFileBtn")}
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
