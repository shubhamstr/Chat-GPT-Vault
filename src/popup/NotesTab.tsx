import type { NoteItem, SavedItem } from "../types";
import ItemList from "./ItemList";

interface NotesTabProps {
    notes: NoteItem[];
    hasActiveFilter: boolean;
    onDelete: (id: string) => void;
    onUpdateItem: (id: string, patch: Partial<Pick<SavedItem, "title" | "content" | "tags" | "pinned">>) => void;
    onNotify: (message: string, kind?: "success" | "info" | "error") => void;
}

export default function NotesTab({
    notes,
    hasActiveFilter,
    onDelete,
    onUpdateItem,
    onNotify,
}: NotesTabProps) {
    return (
        <ItemList
            kind="note"
            items={notes}
            hasActiveFilter={hasActiveFilter}
            onDelete={onDelete}
            onUpdateItem={onUpdateItem}
            onNotify={onNotify}
        />
    );
}
