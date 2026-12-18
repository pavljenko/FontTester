const paths = {
  upload: "M4 15v5h16v-5M12 16V4m-5 5 5-5 5 5",
  download: "M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5",
  plus: "M5 12h14M12 5v14",
  book: "M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  back: "m14 6-6 6 6 6",
  next: "m10 6 6 6-6 6",
  external: "M5 19 19 5M6 5h13v13",
  down: "m6 9 6 6 6-6",
  close: "m6 6 12 12M6 18 18 6",
  trash: "M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-3 0v5",
  overview: "M3 3h18v18H3zM3 9h18M10 9v12",
  checks: "m3 6 2 2 4-5M12 6h9M3 13l2 2 4-5m3 3h9M3 20l2 2 4-5m3 3h9",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  features: "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z",
  globe: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM2.5 12h19M12 2.5c-5.5 5-5.5 14 0 19 5.5-5 5.5-14 0-19Z",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  tick: "m4 12 5 5L20 6",
  restart: "M4 10a8 8 0 1 1 1.5 7M4 4v6h6",
};

export function icon(doc, name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("class", "ft-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

export function button(doc, text, className, action, symbol) {
  const node = doc.createElement("button");
  node.type = "button";
  node.className = className;
  if (symbol) node.append(icon(doc, symbol));
  if (text) node.append(text);
  node.addEventListener("click", action);
  return node;
}

let nextPicker = 0;

// One select-only combobox for profiles, language settings and the glyph gallery.
// The trigger holds focus. Arrow keys move the highlight, Enter confirms the value.
export function picker(doc, label, options, value, id = `ft-choice-${++nextPicker}`, repeat = false) {
  const root = doc.createElement("span");
  root.className = "ft-picker";
  const current = doc.createElement("span");
  const list = doc.createElement("span");
  const trigger = button(doc, "", "ft-picker-trigger", event => {
    event.preventDefault();
    toggle();
  });
  trigger.id = id;
  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-label", label);
  trigger.setAttribute("aria-expanded", "false");
  trigger.append(current, icon(doc, "down"));
  list.id = id + "-list";
  list.className = "ft-picker-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", label);
  list.popover = "auto";
  // Keep the trigger inside the popover's light-dismiss boundary.
  trigger.popoverTargetElement = list;
  trigger.setAttribute("aria-controls", list.id);
  root.append(trigger, list);
  let group;
  let parent = list;
  const items = options.map(([, text, category], index) => {
    if (category !== group) {
      group = category;
      const title = doc.createElement("span");
      title.className = "ft-picker-heading";
      title.id = `${list.id}-group-${index}`;
      title.textContent = category;
      parent = doc.createElement("span");
      parent.setAttribute("role", "group");
      parent.setAttribute("aria-labelledby", title.id);
      parent.append(title);
      list.append(parent);
    }
    const option = doc.createElement("span");
    option.className = "ft-picker-option";
    option.id = `${list.id}-${index}`;
    option.setAttribute("role", "option");
    option.append(text, icon(doc, "tick"));
    option.addEventListener("pointerdown", event => event.preventDefault());
    option.addEventListener("click", () => choose(index));
    option.addEventListener("pointermove", () => highlight(index, false));
    parent.append(option);
    return option;
  });
  let selected = Math.max(0, options.findIndex(([key]) => key === value));
  let focused = selected;
  let search = "";
  let typedAt = 0;

  function display() {
    current.textContent = options[selected][1];
    trigger.value = options[selected][0];
    items.forEach((item, index) => item.setAttribute("aria-selected", String(index === selected)));
  }

  function highlight(index, scroll = true) {
    items[focused].classList.remove("is-focused");
    focused = Math.min(Math.max(0, index), items.length - 1);
    const item = items[focused];
    item.classList.add("is-focused");
    trigger.setAttribute("aria-activedescendant", item.id);
    if (scroll) item.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function choose(index) {
    list.hidePopover();
    trigger.focus({ preventScroll: true });
    if (selected === index && !repeat) return;
    selected = index;
    display();
    root.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const win = doc.defaultView;
  function position() {
    const rect = trigger.getBoundingClientRect();
    const margin = 10;
    const below = win.innerHeight - rect.bottom;
    const above = rect.top;
    if (below > win.innerHeight || above > win.innerHeight) return list.hidePopover();
    const up = below < Math.min(list.scrollHeight + margin, 320) && above > below;
    list.style.minWidth = Math.min(rect.width, win.innerWidth - 2 * margin) + "px";
    list.style.maxHeight = Math.max(0, (up ? above : below) - margin * 2) + "px";
    list.style.left = Math.max(margin, Math.min(rect.left, win.innerWidth - list.offsetWidth - margin)) + "px";
    list.style.top = (up ? rect.top - list.offsetHeight - 4 : rect.bottom + 4) + "px";
  }

  function toggle() {
    if (list.matches(":popover-open")) return list.hidePopover();
    list.showPopover();
    position();
    trigger.setAttribute("aria-expanded", "true");
    highlight(selected);
    win.addEventListener("resize", position);
    win.addEventListener("scroll", position);
  }

  list.addEventListener("beforetoggle", event => {
    if (event.newState !== "closed") return;
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-activedescendant");
    win.removeEventListener("resize", position);
    win.removeEventListener("scroll", position);
    search = "";
  });
  trigger.addEventListener("keydown", event => {
    const open = list.matches(":popover-open");
    const { key } = event;
    if (key === "Tab" || key === "Escape") {
      if (open) list.hidePopover();
      return;
    }
    if (event.metaKey || event.ctrlKey) return;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (open) choose(focused);
      else toggle();
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      event.preventDefault();
      if (!open) toggle();
      if (key === "Home" || key === "End") highlight(key === "Home" ? 0 : items.length - 1);
      else if (open) highlight(focused + (key === "ArrowDown" ? 1 : -1));
    } else if (key.length === 1) {
      event.preventDefault();
      if (!open) toggle();
      const now = Date.now();
      search = (now - typedAt < 800 ? search : "") + key.toLocaleLowerCase();
      typedAt = now;
      const index = options.findIndex(([, name]) => name.toLocaleLowerCase().startsWith(search));
      if (index >= 0) highlight(index);
    }
  });
  display();
  return { root, trigger, get value() { return trigger.value; } };
}
