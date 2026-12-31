import type { MouseEvent } from "react";
import type { PromptItem, SavedItem } from "../types";
import ItemList from "./ItemList";

interface PromptsTabProps {
    prompts: PromptItem[];
    hasActiveFilter: boolean;
    onDelete: (id: string) => void;
    onUpdateItem: (id: string, patch: Partial<Pick<SavedItem, "title" | "content" | "tags" | "pinned">>) => void;
    onInsertPrompt: (item: PromptItem) => void;
    onCopyPrompt: (item: PromptItem, e: MouseEvent<HTMLButtonElement>) => void;
    onNotify: (message: string, kind?: "success" | "info" | "error") => void;
}

export default function PromptsTab({
    prompts,
    hasActiveFilter,
    onDelete,
    onUpdateItem,
    onInsertPrompt,
    onCopyPrompt,
    onNotify,
}: PromptsTabProps) {
    return (
        <ItemList
            kind="prompt"
            items={prompts}
            hasActiveFilter={hasActiveFilter}
            onDelete={onDelete}
            onUpdateItem={onUpdateItem}
            onInsertPrompt={onInsertPrompt}
            onCopyPrompt={onCopyPrompt}
            onNotify={onNotify}
        />
    );
}
