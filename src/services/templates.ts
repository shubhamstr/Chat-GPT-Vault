const VARIABLE_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

/**
 * Extracts unique `{{variable}}` placeholder names from a prompt template in order of appearance.
 */
export function extractTemplateVariables(content: string): string[] {
    const seen = new Set<string>();
    const vars: string[] = [];
    for (const match of content.matchAll(VARIABLE_REGEX)) {
        const name = match[1].trim();
        if (name && !seen.has(name)) {
            seen.add(name);
            vars.push(name);
        }
    }
    return vars;
}

/**
 * Replaces `{{variable}}` placeholders with provided values.
 * Leaves placeholders untouched when no value is supplied.
 */
export function applyTemplateVariables(
    content: string,
    values: Record<string, string>
): string {
    return content.replace(VARIABLE_REGEX, (fullMatch, rawName: string) => {
        const key = rawName.trim();
        if (Object.prototype.hasOwnProperty.call(values, key)) {
            return values[key];
        }
        return fullMatch;
    });
}

/**
 * Normalizes message content so whitespace differences don't break duplicate detection.
 */
export function normalizeContent(content: string): string {
    return content.replace(/\s+/g, " ").trim();
}

/**
 * Computes a fast deterministic 32-bit FNV-1a hex hash of normalized content.
 */
export function computeContentHash(content: string): string {
    const normalized = normalizeContent(content);
    let hash = 0x811c9dc5;
    for (let i = 0; i < normalized.length; i++) {
        hash ^= normalized.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return `${normalized.length}:${(hash >>> 0).toString(16)}`;
}
