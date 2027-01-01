import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getUILocale, isRtlLocale, t } from "../utils/i18n";

const uiLocale = getUILocale();
if (uiLocale) {
    document.documentElement.lang = uiLocale;
}
document.documentElement.dir = isRtlLocale() ? "rtl" : "ltr";
document.title = t("extensionName");

const root =
    document.getElementById("root");

if (root) {
    ReactDOM.createRoot(root).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>
    );
}