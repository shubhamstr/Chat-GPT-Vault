import type { ChatMessage, NoteItem, PromptItem, SavedItem, VaultKind } from "../types";

export function generateMarkdown(content: string): string {
    return `# ChatGPT Response\n\n${content}`;
}

export function htmlToMarkdown(element: HTMLElement): string {
    return convertNodeToMarkdown(element)
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function convertTableToMarkdown(table: HTMLElement): string {
    const rows = Array.from(table.querySelectorAll("tr"));
    if (rows.length === 0) return "";

    const matrix = rows.map((row) =>
        Array.from(row.querySelectorAll("th, td")).map((cell) => {
            const raw = Array.from(cell.childNodes)
                .map(convertNodeToMarkdown)
                .join("")
                .replace(/\n+/g, " ")
                .replace(/\|/g, "\\|")
                .trim();
            return raw;
        })
    );

    const colCount = Math.max(...matrix.map((r) => r.length), 0);
    if (colCount === 0) return "";

    const padRow = (row: string[]) => {
        const padded = [...row];
        while (padded.length < colCount) padded.push("");
        return `| ${padded.join(" | ")} |`;
    };

    const header = padRow(matrix[0]);
    const separator = `| ${Array(colCount).fill("---").join(" | ")} |`;
    const body = matrix.slice(1).map(padRow);

    return `\n\n${[header, separator, ...body].join("\n")}\n\n`;
}

function convertNodeToMarkdown(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent || "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
        return "";
    }

    const element = node as HTMLElement;
    const tagName = element.tagName.toUpperCase();

    // Skip injected action buttons and ChatGPT UI chrome / screen-reader headers
    if (
        element.classList.contains("chatgpt-workspace-btn-container") ||
        element.classList.contains("turn-action-controls") ||
        element.classList.contains("sr-only") ||
        element.classList.contains("cw-command-palette-overlay") ||
        element.classList.contains("cw-fab-trigger") ||
        element.getAttribute("data-markdown-copy") === "exclude" ||
        element.hasAttribute("data-conversation-role")
    ) {
        return "";
    }

    if (tagName === "TABLE") {
        return convertTableToMarkdown(element);
    }

    if (tagName === "HR") {
        return "\n\n---\n\n";
    }

    if (tagName === "IMG") {
        const alt = element.getAttribute("alt") || "image";
        const src = element.getAttribute("src") || "";
        return src ? `![${alt}](${src})` : "";
    }

    // Handle pre blocks directly so child code tags aren't double-processed
    if (tagName === "PRE") {
        const codeEl = element.querySelector("code");
        const codeText = codeEl ? codeEl.textContent || "" : element.textContent || "";
        let lang = "";
        const classList = Array.from(codeEl?.classList || []);
        for (const cls of classList) {
            if (cls.startsWith("language-")) {
                lang = cls.replace("language-", "");
                break;
            }
        }
        return `\`\`\`${lang}\n${codeText.replace(/\n$/, "")}\n\`\`\`\n\n`;
    }

    // Process children recursively
    const childMarkdown = Array.from(element.childNodes)
        .map(convertNodeToMarkdown)
        .join("");

    switch (tagName) {
        case "P":
            return `${childMarkdown}\n\n`;
        case "H1":
            return `# ${childMarkdown}\n\n`;
        case "H2":
            return `## ${childMarkdown}\n\n`;
        case "H3":
            return `### ${childMarkdown}\n\n`;
        case "H4":
            return `#### ${childMarkdown}\n\n`;
        case "H5":
            return `##### ${childMarkdown}\n\n`;
        case "H6":
            return `###### ${childMarkdown}\n\n`;
        case "STRONG":
        case "B":
            return childMarkdown.trim() ? `**${childMarkdown}**` : childMarkdown;
        case "EM":
        case "I":
            return childMarkdown.trim() ? `*${childMarkdown}*` : childMarkdown;
        case "DEL":
        case "S":
            return childMarkdown.trim() ? `~~${childMarkdown}~~` : childMarkdown;
        case "CODE":
            return `\`${childMarkdown}\``;
        case "UL":
        case "OL":
            return `${childMarkdown}\n`;
        case "LI": {
            const parent = element.parentElement;
            const isOrdered = parent?.tagName.toUpperCase() === "OL";
            const cleaned = childMarkdown.trim();
            if (isOrdered && parent) {
                const index = Array.from(parent.children).indexOf(element) + 1;
                return `${index}. ${cleaned}\n`;
            }
            return `- ${cleaned}\n`;
        }
        case "BLOCKQUOTE":
            return `> ${childMarkdown.trim().replace(/\n/g, "\n> ")}\n\n`;
        case "A": {
            const href = element.getAttribute("href") || "";
            return href ? `[${childMarkdown}](${href})` : childMarkdown;
        }
        case "BR":
            return "\n";
        case "DIV":
            return `${childMarkdown}${element.classList.contains("markdown") ? "\n\n" : ""}`;
        default:
            return childMarkdown;
    }
}

export function slugifyFilename(title: string, fallback = "vault-item"): string {
    const cleaned = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
    return cleaned || fallback;
}

export function itemToMarkdown(item: SavedItem, kind: VaultKind): string {
    const lines: string[] = [
        "---",
        `title: "${item.title.replace(/"/g, '\\"')}"`,
        `type: ${kind}`,
        `created: ${item.createdAt}`,
    ];
    if (item.updatedAt) {
        lines.push(`updated: ${item.updatedAt}`);
    }
    if (item.pinned) {
        lines.push("pinned: true");
    }
    if (item.tags?.length) {
        lines.push(`tags: [${item.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(", ")}]`);
    }
    if (item.chatUrl) {
        lines.push(`source: ${item.chatUrl}`);
    }
    lines.push("---", "", `# ${item.title}`, "");

    if (item.sourcePrompt) {
        lines.push("> **Prompt:**", `> ${item.sourcePrompt.replace(/\n/g, "\n> ")}`, "");
    }

    lines.push(item.content.trim(), "");
    return lines.join("\n");
}

export function vaultToMarkdown(notes: NoteItem[], prompts: PromptItem[]): string {
    const sections: string[] = [
        "# ChatGPT Vault Export",
        "",
        `Exported on ${new Date().toISOString()}`,
        "",
    ];

    sections.push(`## Notes (${notes.length})`, "");
    if (notes.length === 0) {
        sections.push("_No notes saved._", "");
    } else {
        for (const note of notes) {
            sections.push(`### ${note.pinned ? "📌 " : ""}${note.title}`);
            const meta: string[] = [];
            if (note.tags.length) meta.push(`Tags: ${note.tags.map((t) => `\`${t}\``).join(", ")}`);
            if (note.chatUrl) meta.push(`[Source Chat](${note.chatUrl})`);
            meta.push(`Saved: ${note.createdAt}`);
            sections.push(`_${meta.join(" · ")}_`, "");
            if (note.sourcePrompt) {
                sections.push(`> **Prompt:** ${note.sourcePrompt.replace(/\n/g, "\n> ")}`, "");
            }
            sections.push(note.content.trim(), "", "---", "");
        }
    }

    sections.push(`## Prompts (${prompts.length})`, "");
    if (prompts.length === 0) {
        sections.push("_No prompts saved._", "");
    } else {
        for (const prompt of prompts) {
            sections.push(`### ${prompt.pinned ? "📌 " : ""}${prompt.title}`);
            const meta: string[] = [];
            if (prompt.tags.length) meta.push(`Tags: ${prompt.tags.map((t) => `\`${t}\``).join(", ")}`);
            if (prompt.chatUrl) meta.push(`[Source Chat](${prompt.chatUrl})`);
            meta.push(`Saved: ${prompt.createdAt}`);
            sections.push(`_${meta.join(" · ")}_`, "");
            sections.push(prompt.content.trim(), "", "---", "");
        }
    }

    return sections.join("\n");
}

export function conversationToMarkdown(
    title: string,
    url: string,
    messages: ChatMessage[]
): string {
    const lines: string[] = [`# ${title}`, ""];
    if (url) {
        lines.push(`Source: ${url}`, "");
    }
    lines.push("---", "");

    for (const msg of messages) {
        const heading = msg.role === "user" ? "## User" : "## Assistant";
        lines.push(heading, "", msg.content.trim(), "", "---", "");
    }

    return lines.join("\n").trim() + "\n";
}
