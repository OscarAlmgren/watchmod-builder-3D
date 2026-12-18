import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/oswald/600.css";
import "@fontsource/playfair-display/600.css";
import "./ui/style.css";
import { catalog, templates } from "./data";
import { fromTemplate } from "./model/build";
import { fromJSON, toJSON } from "./model/serialise";
import { createStore } from "./model/store";
import { createViewer } from "./render/viewer";
import { mountApp } from "./ui/app";
import { FONTS } from "./ui/customisePanel";
import { setLang } from "./ui/i18n";

const SAVE_KEY = "watchmod.build";

async function start() {
  // Canvas text must not be drawn before its font has loaded.
  await Promise.all(FONTS.map((family) => document.fonts.load(`600 32px "${family}"`))).catch(() => undefined);

  setLang(localStorage.getItem("watchmod.lang") === "en" ? "en" : "sv");
  const saved = localStorage.getItem(SAVE_KEY);
  const restored = saved ? fromJSON(saved, catalog) : null;
  const initial = restored?.ok ? restored.build : fromTemplate(templates[0]!);

  const store = createStore(catalog, initial);
  const root = document.querySelector<HTMLElement>("#app")!;
  const viewHost = document.createElement("div");
  viewHost.className = "view";
  const viewer = createViewer(viewHost, store, catalog, templates);
  // On unless the visitor has turned it off.
  viewer.setStudio(localStorage.getItem("watchmod.studio") !== "0");
  mountApp(root, { store, catalog, templates, viewer }, viewHost);

  // Builds never leave the browser.
  store.subscribe((state, previous) => {
    if (state.history.present !== previous.history.present) localStorage.setItem(SAVE_KEY, toJSON(state.history.present));
  });
  store.animate({ type: "REPLAY" });
}

void start();
