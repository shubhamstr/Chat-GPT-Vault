import { getPrompts, onVaultChanged } from "../services/storage";
import { applyTemplateVariables, extractTemplateVariables } from "../services/templates";
import { insertTextIntoComposer } from "./chatExtractor";
import { handleSaveFullThread } from "./injectButtons";
import { copyText } from "../services/clipboard";
import { showToast } from "../utils/toast";
import { isRtlLocale, t } from "../utils/i18n";
import type { PromptItem } from "../types";

const PALETTE_STYLE_ID = "cw-command-palette-styles";
const OVERLAY_CLASS = "cw-command-palette-overlay";
const FAB_CLASS = "cw-fab-trigger";

function injectPaletteStyles() {
    if (document.getElementById(PALETTE_STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = PALETTE_STYLE_ID;
    style.textContent = `
        .${FAB_CLASS} {
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 999900;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 7px 12px;
            border-radius: 999px;
            background: rgba(23, 24, 28, 0.88);
            color: #f3f4f6;
            border: 1px solid rgba(255, 255, 255, 0.14);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            font-size: 12px;
            font-weight: 600;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            cursor: pointer;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
            transition: all 0.2s ease;
            opacity: 0.82;
        }
        .${FAB_CLASS}:hover {
            opacity: 1;
            transform: translateY(-1px);
            border-color: #10a37f;
        }
        .${FAB_CLASS} kbd {
            font-family: inherit;
            font-size: 10px;
            font-weight: 500;
            padding: 1px 5px;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.12);
            color: #cbd5e1;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .${FAB_CLASS} {
            background: rgba(255, 255, 255, 0.94);
            color: #111827;
            border-color: rgba(0, 0, 0, 0.12);
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .${FAB_CLASS} kbd {
            background: rgba(0, 0, 0, 0.06);
            color: #4b5563;
        }

        .${OVERLAY_CLASS} {
            position: fixed;
            inset: 0;
            z-index: 10000001;
            background: rgba(0, 0, 0, 0.52);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: flex-start;
            justify-content: center;
            padding-top: 12vh;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .cw-palette {
            width: min(560px, calc(100vw - 32px));
            max-height: 70vh;
            display: flex;
            flex-direction: column;
            border-radius: 14px;
            background: #1b1d22;
            color: #f3f4f6;
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
            overflow: hidden;
        }
        .cw-palette-header {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 12px 14px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .cw-palette-search {
            flex: 1;
            background: transparent;
            border: none;
            outline: none;
            color: inherit;
            font-size: 14px;
            font-family: inherit;
        }
        .cw-palette-search::placeholder {
            color: #9ca3af;
        }
        .cw-palette-action-pill {
            background: rgba(16, 163, 127, 0.18);
            color: #34d399;
            border: 1px solid rgba(16, 163, 127, 0.35);
            border-radius: 6px;
            padding: 4px 10px;
            font-size: 11px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
        }
        .cw-palette-action-pill:hover {
            background: rgba(16, 163, 127, 0.3);
        }
        .cw-palette-list {
            overflow-y: auto;
            padding: 8px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            max-height: 44vh;
        }
        .cw-palette-item {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 10px 12px;
            border-radius: 8px;
            border: 1px solid transparent;
            cursor: pointer;
            text-align: left;
            background: transparent;
            color: inherit;
            font-family: inherit;
            width: 100%;
            box-sizing: border-box;
        }
        .cw-palette-item:hover,
        .cw-palette-item.active {
            background: rgba(16, 163, 127, 0.14);
            border-color: rgba(16, 163, 127, 0.35);
        }
        .cw-palette-item-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .cw-palette-item-title {
            font-size: 13px;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .cw-palette-badges {
            display: flex;
            gap: 4px;
            flex-wrap: wrap;
        }
        .cw-palette-badge {
            font-size: 10px;
            padding: 1px 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.09);
            color: #cbd5e1;
        }
        .cw-palette-badge--var {
            background: rgba(245, 158, 11, 0.18);
            color: #fbbf24;
        }
        .cw-palette-item-preview {
            font-size: 12px;
            color: #9ca3af;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .cw-palette-empty {
            padding: 28px 16px;
            text-align: center;
            font-size: 13px;
            color: #9ca3af;
        }
        .cw-palette-vars {
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            overflow-y: auto;
        }
        .cw-palette-vars-title {
            font-size: 13px;
            font-weight: 600;
            margin: 0;
        }
        .cw-palette-var-group {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .cw-palette-var-label {
            font-size: 11px;
            font-weight: 600;
            color: #9ca3af;
        }
        .cw-palette-var-input {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.14);
            border-radius: 6px;
            padding: 7px 10px;
            color: inherit;
            font-size: 13px;
            outline: none;
            font-family: inherit;
        }
        .cw-palette-var-input:focus {
            border-color: #10a37f;
        }
        .cw-palette-var-actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 6px;
        }
        .cw-palette-btn {
            border-radius: 6px;
            padding: 6px 14px;
            font-size: 12px;
            font-weight: 600;
            border: 1px solid rgba(255, 255, 255, 0.14);
            background: rgba(255, 255, 255, 0.08);
            color: inherit;
            cursor: pointer;
        }
        .cw-palette-btn--primary {
            background: #10a37f;
            border-color: #10a37f;
            color: #ffffff;
        }
        .cw-palette-btn--primary:hover {
            background: #0e8f6e;
        }
        .cw-palette-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 14px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            font-size: 11px;
            color: #9ca3af;
        }

        /* Light mode */
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette {
            background: #ffffff;
            color: #111827;
            border-color: rgba(0, 0, 0, 0.12);
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-header,
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-footer {
            border-color: rgba(0, 0, 0, 0.08);
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-badge {
            background: rgba(0, 0, 0, 0.06);
            color: #4b5563;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-badge--var {
            background: rgba(245, 158, 11, 0.14);
            color: #b45309;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-var-input {
            background: #f9fafb;
            border-color: #d1d5db;
            color: #111827;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-btn {
            background: #f3f4f6;
            border-color: #d1d5db;
            color: #111827;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-btn--primary {
            background: #10a37f;
            border-color: #10a37f;
            color: #ffffff;
        }
        html:not(.dark):not([data-theme="dark"]):not([style*="color-scheme: dark"]) .cw-palette-action-pill {
            color: #047857;
            background: rgba(16, 163, 127, 0.1);
            border-color: rgba(16, 163, 127, 0.3);
        }
    `;
    document.head.appendChild(style);
}

let overlayEl: HTMLElement | null = null;
let allPrompts: PromptItem[] = [];
let filteredPrompts: PromptItem[] = [];
let activeIndex = 0;
let initialized = false;
let keydownHandler: ((e: KeyboardEvent) => void) | null = null;
let unsubscribeVault: (() => void) | null = null;

function sortPrompts(prompts: PromptItem[]): PromptItem[] {
    return [...prompts].sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) {
            return a.pinned ? -1 : 1;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

async function applyPromptText(text: string) {
    closeCommandPalette();
    const ok = insertTextIntoComposer(text);
    if (ok) {
        showToast(t("toastPromptInserted"), { type: "success", duration: 1800 });
    } else {
        await copyText(text);
        showToast(t("toastComposerNotFoundCopied"), { type: "info", duration: 2500 });
    }
}

export function closeCommandPalette() {
    if (overlayEl) {
        overlayEl.remove();
        overlayEl = null;
    }
}

function renderVariableStep(palette: HTMLElement, prompt: PromptItem, vars: string[]) {
    palette.innerHTML = "";

    const body = document.createElement("div");
    body.className = "cw-palette-vars";

    const heading = document.createElement("h3");
    heading.className = "cw-palette-vars-title";
    heading.textContent = t("paletteFillVarsTitle", [prompt.title]);
    body.appendChild(heading);

    const inputs = new Map<string, HTMLInputElement>();
    for (const v of vars) {
        const group = document.createElement("div");
        group.className = "cw-palette-var-group";

        const label = document.createElement("label");
        label.className = "cw-palette-var-label";
        label.textContent = `{{${v}}}`;

        const input = document.createElement("input");
        input.type = "text";
        input.className = "cw-palette-var-input";
        input.placeholder = t("paletteVarPlaceholder", [v]);

        inputs.set(v, input);
        group.appendChild(label);
        group.appendChild(input);
        body.appendChild(group);
    }

    const actions = document.createElement("div");
    actions.className = "cw-palette-var-actions";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "cw-palette-btn";
    backBtn.textContent = t("back");
    backBtn.addEventListener("click", () => {
        void openCommandPalette();
    });

    const insertBtn = document.createElement("button");
    insertBtn.type = "button";
    insertBtn.className = "cw-palette-btn cw-palette-btn--primary";
    insertBtn.textContent = t("paletteInsertPrompt");

    const submit = () => {
        const values: Record<string, string> = {};
        inputs.forEach((input, key) => {
            if (input.value) {
                values[key] = input.value;
            }
        });
        const filled = applyTemplateVariables(prompt.content, values);
        void applyPromptText(filled);
    };

    insertBtn.addEventListener("click", submit);
    body.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            submit();
        } else if (e.key === "Escape") {
            closeCommandPalette();
        }
    });

    actions.appendChild(backBtn);
    actions.appendChild(insertBtn);
    body.appendChild(actions);
    palette.appendChild(body);

    const firstInput = inputs.values().next().value;
    if (firstInput) firstInput.focus();
}

function selectPrompt(palette: HTMLElement, prompt: PromptItem) {
    const vars = extractTemplateVariables(prompt.content);
    if (vars.length > 0) {
        renderVariableStep(palette, prompt, vars);
    } else {
        void applyPromptText(prompt.content);
    }
}

export async function openCommandPalette(): Promise<void> {
    injectPaletteStyles();
    closeCommandPalette();

    try {
        allPrompts = sortPrompts(await getPrompts());
    } catch {
        showToast(t("errorExtensionUpdated"), { type: "error" });
        return;
    }

    filteredPrompts = allPrompts;
    activeIndex = 0;

    const overlay = document.createElement("div");
    overlay.className = OVERLAY_CLASS;
    overlay.setAttribute("data-markdown-copy", "exclude");
    if (isRtlLocale()) {
        overlay.setAttribute("dir", "rtl");
    }

    const palette = document.createElement("div");
    palette.className = "cw-palette";
    overlay.appendChild(palette);

    const header = document.createElement("div");
    header.className = "cw-palette-header";

    const icon = document.createElement("span");
    icon.textContent = "⚡";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "cw-palette-search";
    searchInput.placeholder = t("paletteSearchPlaceholder");

    const saveThreadBtn = document.createElement("button");
    saveThreadBtn.type = "button";
    saveThreadBtn.className = "cw-palette-action-pill";
    saveThreadBtn.textContent = t("paletteSaveThread");
    saveThreadBtn.title = t("paletteSaveThreadTitle");
    saveThreadBtn.addEventListener("click", () => {
        closeCommandPalette();
        void handleSaveFullThread();
    });

    header.appendChild(icon);
    header.appendChild(searchInput);
    header.appendChild(saveThreadBtn);
    palette.appendChild(header);

    const listEl = document.createElement("div");
    listEl.className = "cw-palette-list";
    palette.appendChild(listEl);

    const footer = document.createElement("div");
    footer.className = "cw-palette-footer";
    footer.textContent = t("paletteFooterHint");
    palette.appendChild(footer);

    const renderList = () => {
        listEl.innerHTML = "";
        if (filteredPrompts.length === 0) {
            const empty = document.createElement("div");
            empty.className = "cw-palette-empty";
            empty.textContent =
                allPrompts.length === 0
                    ? t("paletteEmptyNoPrompts")
                    : t("paletteEmptyNoMatch");
            listEl.appendChild(empty);
            return;
        }

        filteredPrompts.forEach((prompt, idx) => {
            const itemBtn = document.createElement("button");
            itemBtn.type = "button";
            itemBtn.className = `cw-palette-item ${idx === activeIndex ? "active" : ""}`;

            const top = document.createElement("div");
            top.className = "cw-palette-item-top";

            const title = document.createElement("span");
            title.className = "cw-palette-item-title";
            title.textContent = `${prompt.pinned ? "📌 " : ""}${prompt.title}`;

            const badges = document.createElement("div");
            badges.className = "cw-palette-badges";

            const vars = extractTemplateVariables(prompt.content);
            if (vars.length > 0) {
                const varBadge = document.createElement("span");
                varBadge.className = "cw-palette-badge cw-palette-badge--var";
                varBadge.textContent =
                    vars.length > 1
                        ? t("badgeVarPlural", [String(vars.length)])
                        : t("badgeVarSingular", [String(vars.length)]);
                badges.appendChild(varBadge);
            }

            prompt.tags.slice(0, 2).forEach((tag) => {
                const badge = document.createElement("span");
                badge.className = "cw-palette-badge";
                badge.textContent = tag;
                badges.appendChild(badge);
            });

            top.appendChild(title);
            top.appendChild(badges);

            const preview = document.createElement("div");
            preview.className = "cw-palette-item-preview";
            preview.textContent = prompt.content.replace(/\s+/g, " ").trim();

            itemBtn.appendChild(top);
            itemBtn.appendChild(preview);

            itemBtn.addEventListener("mouseenter", () => {
                activeIndex = idx;
                listEl.querySelectorAll(".cw-palette-item").forEach((el, i) => {
                    el.classList.toggle("active", i === idx);
                });
            });
            itemBtn.addEventListener("click", () => selectPrompt(palette, prompt));

            listEl.appendChild(itemBtn);
        });

        const activeEl = listEl.querySelector(".cw-palette-item.active");
        if (activeEl) {
            activeEl.scrollIntoView({ block: "nearest" });
        }
    };

    searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim().toLowerCase();
        filteredPrompts = q
            ? allPrompts.filter(
                  (p) =>
                      p.title.toLowerCase().includes(q) ||
                      p.content.toLowerCase().includes(q) ||
                      p.tags.some((t) => t.toLowerCase().includes(q))
              )
            : allPrompts;
        activeIndex = 0;
        renderList();
    });

    searchInput.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            if (filteredPrompts.length > 0) {
                activeIndex = (activeIndex + 1) % filteredPrompts.length;
                renderList();
            }
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (filteredPrompts.length > 0) {
                activeIndex = (activeIndex - 1 + filteredPrompts.length) % filteredPrompts.length;
                renderList();
            }
        } else if (e.key === "Enter") {
            e.preventDefault();
            const chosen = filteredPrompts[activeIndex];
            if (chosen) {
                selectPrompt(palette, chosen);
            }
        } else if (e.key === "Escape") {
            e.preventDefault();
            closeCommandPalette();
        }
    });

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
            closeCommandPalette();
        }
    });

    renderList();
    document.body.appendChild(overlay);
    overlayEl = overlay;
    searchInput.focus();
}

function injectFabTrigger() {
    if (document.querySelector(`.${FAB_CLASS}`)) return;

    const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
    const shortcutLabel = isMac ? "⌘⇧K" : "Ctrl+Shift+K";

    const fab = document.createElement("button");
    fab.type = "button";
    fab.className = FAB_CLASS;
    fab.setAttribute("data-markdown-copy", "exclude");
    fab.title = t("fabTitle", [shortcutLabel]);

    const text = document.createElement("span");
    text.textContent = `⚡ ${t("fabLabel")}`;

    const kbd = document.createElement("kbd");
    kbd.textContent = shortcutLabel;

    fab.appendChild(text);
    fab.appendChild(kbd);
    fab.addEventListener("click", () => {
        if (overlayEl) {
            closeCommandPalette();
        } else {
            void openCommandPalette();
        }
    });

    document.body.appendChild(fab);
}

export function initCommandPalette() {
    if (initialized) return;
    initialized = true;

    injectPaletteStyles();
    injectFabTrigger();

    keydownHandler = (e: KeyboardEvent) => {
        const isToggleShortcut =
            (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "k";
        if (isToggleShortcut) {
            e.preventDefault();
            e.stopPropagation();
            if (overlayEl) {
                closeCommandPalette();
            } else {
                void openCommandPalette();
            }
        } else if (e.key === "Escape" && overlayEl) {
            closeCommandPalette();
        }
    };
    document.addEventListener("keydown", keydownHandler);

    unsubscribeVault = onVaultChanged(() => {
        // If palette is currently open, no abrupt rerender; next open refreshes
        void getPrompts()
            .then((prompts) => {
                allPrompts = sortPrompts(prompts);
            })
            .catch(() => {});
    });
}

export function destroyCommandPalette() {
    closeCommandPalette();
    document.querySelectorAll(`.${FAB_CLASS}`).forEach((el) => el.remove());
    if (keydownHandler) {
        document.removeEventListener("keydown", keydownHandler);
        keydownHandler = null;
    }
    if (unsubscribeVault) {
        unsubscribeVault();
        unsubscribeVault = null;
    }
    initialized = false;
}
