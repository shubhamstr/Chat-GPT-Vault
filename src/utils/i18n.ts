export function t(key: string, substitutions?: string | string[]): string {
    try {
        if (typeof chrome !== "undefined" && chrome.i18n?.getMessage) {
            const msg = chrome.i18n.getMessage(key, substitutions);
            if (msg) return msg;
        }
    } catch {
        // Ignore when extension context is invalidated
    }
    return key;
}

export function getUILocale(): string | undefined {
    try {
        if (typeof chrome !== "undefined" && chrome.i18n?.getUILanguage) {
            return chrome.i18n.getUILanguage();
        }
    } catch {
        // Ignore when extension context is invalidated
    }
    return undefined;
}

export function isRtlLocale(): boolean {
    try {
        if (typeof chrome !== "undefined" && chrome.i18n?.getMessage) {
            return chrome.i18n.getMessage("@@bidi_dir") === "rtl";
        }
    } catch {
        // Ignore when extension context is invalidated
    }
    return false;
}
