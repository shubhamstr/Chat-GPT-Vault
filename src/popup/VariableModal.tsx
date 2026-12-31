import { useMemo, useState } from "react";
import type { PromptItem } from "../types";
import { applyTemplateVariables, extractTemplateVariables } from "../services/templates";

interface VariableModalProps {
    prompt: PromptItem;
    mode: "insert" | "copy";
    onConfirm: (filledText: string, mode: "insert" | "copy") => void;
    onClose: () => void;
}

export default function VariableModal({ prompt, mode, onConfirm, onClose }: VariableModalProps) {
    const variables = useMemo(() => extractTemplateVariables(prompt.content), [prompt.content]);
    const [values, setValues] = useState<Record<string, string>>({});

    const preview = useMemo(
        () => applyTemplateVariables(prompt.content, values),
        [prompt.content, values]
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onConfirm(preview, mode);
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h3 className="modal-title">Fill Template Variables</h3>
                    <button type="button" className="modal-close" onClick={onClose} title="Close">
                        &times;
                    </button>
                </div>

                <form className="modal-body" onSubmit={handleSubmit}>
                    <p className="modal-subtitle">{prompt.title}</p>

                    <div className="var-fields">
                        {variables.map((variable, index) => (
                            <label key={variable} className="var-field">
                                <span className="var-label">{`{{${variable}}}`}</span>
                                <input
                                    type="text"
                                    className="var-input"
                                    autoFocus={index === 0}
                                    placeholder={`Enter ${variable}...`}
                                    value={values[variable] || ""}
                                    onChange={(e) =>
                                        setValues((prev) => ({
                                            ...prev,
                                            [variable]: e.target.value,
                                        }))
                                    }
                                />
                            </label>
                        ))}
                    </div>

                    <div className="var-preview-wrap">
                        <span className="var-label">Preview</span>
                        <pre className="var-preview">{preview}</pre>
                    </div>

                    <div className="modal-actions">
                        <button type="button" className="btn-secondary" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-primary">
                            {mode === "insert" ? "Insert into ChatGPT" : "Copy Filled Prompt"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
