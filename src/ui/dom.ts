/** Minimal DOM helpers. Panels rebuild only when their structure changes, so sliders survive dragging. */
type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value as EventListener);
    else if (key === "class") element.className = String(value);
    else element.setAttribute(key, value === true ? "" : String(value));
  }
  element.append(...children.filter((c): c is Node | string => Boolean(c)));
  return element;
}

/** Registers a function that writes current state into an existing control. */
export type Bind = (update: () => void) => void;

/** Writes a value without disturbing what the user is typing. */
export function syncValue(input: HTMLInputElement | HTMLSelectElement, value: string | number): void {
  const typing = document.activeElement === input && (input.type === "text" || input.type === "number");
  if (!typing && input.value !== String(value)) input.value = String(value);
}

/**
 * `key` describes which controls exist. While it is unchanged, only bound values are refreshed.
 * After a rebuild, focus returns to the element with the same `data-k`.
 */
export function panel(root: HTMLElement, key: () => string, build: (bind: Bind) => Child[]): () => void {
  let previous: string | null = null;
  let updaters: (() => void)[] = [];
  return () => {
    const next = key();
    if (next !== previous) {
      previous = next;
      const focused = root.contains(document.activeElement) ? document.activeElement?.getAttribute("data-k") : null;
      updaters = [];
      root.replaceChildren(...build((update) => updaters.push(update)).filter((c): c is Node | string => Boolean(c)));
      if (focused) root.querySelector<HTMLElement>(`[data-k="${CSS.escape(focused)}"]`)?.focus();
    }
    for (const update of updaters) update();
  };
}

export function button(label: string, onclick: () => void, props: Props = {}): HTMLButtonElement {
  return h("button", { type: "button", onclick, ...props }, label);
}

export function field(label: string, control: HTMLElement): HTMLLabelElement {
  return h("label", { class: "field" }, h("span", {}, label), control);
}

export function select(
  k: string,
  options: [value: string, label: string][],
  onchange: (value: string) => void,
): HTMLSelectElement {
  const element = h("select", { "data-k": k }, ...options.map(([value, label]) => h("option", { value }, label)));
  element.addEventListener("change", () => onchange(element.value));
  return element;
}
