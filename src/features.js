import { tr, locale, english as en } from "./locale.js";
import { button, icon, picker } from "./controls.js";
import { displayTag, featureGroups, featureInfo, featureNotes, registeredTags, registryLink } from "./feature-labels.js";

let grouping = "group";

// Iterate the registry, never the font's own list. Only presence and table
// names depend on the file, so an unregistered tag cannot enter the catalogue.
export function catalogEntries({ entries, incomplete }) {
  const byTag = new Map(entries.map(entry => [entry.tag, entry]));
  return registeredTags.map(tag => {
    const tables = byTag.get(tag)?.tables;
    return { tag, tables: tables || [], presence: tables ? "present" : incomplete ? "unknown" : "absent" };
  });
}

export function renderFeatures(pane, model) {
  pane.replaceChildren();
  if (!model) return;
  const doc = pane.ownerDocument;
  const font = doc.createElement("div");
  const catalog = doc.createElement("div");
  catalog.hidden = true;
  pane.append(font, catalog);
  const back = () => {
    catalog.hidden = true;
    font.hidden = false;
    openButton.focus({ preventScroll: true });
  };
  let backButton;
  const openButton = renderFeatureList(font, model.features, false, () => {
    if (!backButton) backButton = renderFeatureList(catalog, model.features, true, back);
    font.hidden = true;
    catalog.hidden = false;
    backButton.focus({ preventScroll: true });
  });
}

function renderFeatureList(pane, features, catalog, switchView) {
  const { incomplete } = features;
  const entries = catalog ? catalogEntries(features) : features.entries;
  const doc = pane.ownerDocument;
  function node(tag, name, text) {
    const el = doc.createElement(tag);
    if (name) el.className = name;
    if (text) el.textContent = text;
    return el;
  }
  const head = node("div", "ft-feature-head");
  const catalogTitle = tr("Каталог функций", "Feature catalog");
  const title = node("h2", "", catalog ? catalogTitle : tr("Функции OpenType", "OpenType features"));
  const count = node("span", "ft-count");
  count.setAttribute("role", "status");
  title.append(count);
  const toggle = button(doc, catalog ? tr("К функциям шрифта", "Back to font features") : catalogTitle,
    "ft-btn ft-plain", switchView, catalog ? "back" : "book");
  head.append(title, toggle);
  pane.append(head);
  if (incomplete) pane.append(node("p", "ft-audit-notice", tr("Часть данных OpenType не удалось прочитать.", "Some OpenType data could not be read.")));
  if (!entries.length) {
    count.textContent = incomplete ? "—" : "0";
    if (!incomplete) pane.append(node("p", "ft-muted", tr("В GSUB и GPOS нет функций OpenType.", "No OpenType features in GSUB or GPOS.")));
    return toggle;
  }
  const toolbar = node("div", "ft-feature-tools");
  const search = node("label", "ft-search");
  const input = node("input");
  input.type = "search";
  input.placeholder = catalog ? tr("Поиск по каталогу функций", "Search the feature catalog") :
    tr("Тег, название или действие", "Tag, name or action");
  input.setAttribute("aria-label", input.placeholder);
  const clear = button(doc, "", "ft-icon-btn", () => { input.value = ""; draw(); input.focus(); }, "close");
  clear.setAttribute("aria-label", tr("Очистить поиск", "Clear search"));
  search.append(icon(doc, "search"), input, clear);
  const indexed = entries.map(entry => {
    const ru = featureInfo(entry, "ru"), en = featureInfo(entry, "en");
    const kind = ru.group === "custom" ? "private" : /^(character-variants|stylistic-sets)$/.test(ru.group) ? "numbered" : "standard";
    const terms = [entry.tag, displayTag(entry.tag), ...entry.tables, entry.label, ru.title, en.title, ru.description, en.description];
    if (catalog) terms.push(...featureGroups.find(([id]) => id === ru.group).slice(1));
    return {entry, ru, en, kind, terms: terms.join(" ").toLowerCase()};
  });
  const filters = catalog ? [
    ["all", tr("Все функции", "All features")], ["present", tr("Есть в шрифте", "In this font")],
    ["absent", tr("Нет в шрифте", "Not in this font")],
  ] : [
    ["all", tr("Все теги", "All tags")], ["standard", tr("Стандартные", "Standard")],
    ["numbered", tr("Нумерованные", "Numbered")], ["private", tr("Авторские", "Custom")],
    ["shared", tr("Общие правила", "Shared rules")],
  ];
  const matches = (item, key) => key === "all" || item.entry.presence === key || item.kind === key || (key === "standard" && item.kind === "numbered") ||
    (key === "shared" && item.kind !== "private" && item.entry.sharedWith.length);
  const choices = filters.filter(([key]) => key === "all" || (indexed.some(item => matches(item, key)) && !indexed.every(item => matches(item, key))));
  const scope = picker(doc, catalog ? tr("Наличие в шрифте", "Availability in font") : tr("Тип функций", "Feature type"), choices, "all");
  const sort = picker(doc, tr("Порядок функций", "Feature order"), [
    ["group", tr("По назначению", "By purpose")], ["tag", tr("По тегу", "By tag")],
  ], catalog ? "group" : grouping);
  toolbar.append(search);
  if (choices.length > 1) toolbar.append(scope.root);
  toolbar.append(sort.root);
  const hint = node("p", "ft-muted");
  const list = node("div", catalog ? "ft-feature-list ft-feature-catalog" : "ft-feature-list");
  pane.append(toolbar, hint, list);
  if (catalog) {
    const present = entries.filter(entry => entry.presence === "present").length;
    hint.textContent = tr("OpenType 1.9.1 · В шрифте найдено ", "OpenType 1.9.1 · Found in this font ") +
      present + tr(" из ", " of ") + entries.length + tr(". Плитка открывает спецификацию на английском.", ". Select a card to open the specification.");
  }
  function card(entry, info) {
    const link = node("a", "ft-lang-card ft-feature-card");
    link.href = registryLink(entry.tag);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = tr("Открыть спецификацию OpenType", "Open the OpenType specification");
    const top = node("span", "ft-lang-card-heading");
    const present = entry.presence === "present";
    const status = present ? tr("В шрифте", "In font") + " · " + entry.tables.join(" / ") :
      entry.presence === "unknown" ? tr("Нет данных", "Unknown") : tr("Нет в шрифте", "Not in font");
    const tag = node("code", "", entry.tag);
    tag.append(icon(doc, "external"));
    top.append(tag, node("span", present ? "ft-lang-badge is-supported" : "ft-lang-card-script", status));
    link.append(top, node("strong", "ft-lang-card-name", info.title), node("span", "ft-lang-secondary", info.description));
    return link;
  }
  function draw() {
    const query = input.value.toLowerCase().trim();
    clear.hidden = !query;
    const items = indexed.filter(item => matches(item, scope.value) && item.terms.includes(query));
    count.textContent = items.length === entries.length ? String(entries.length) : items.length + " / " + entries.length;
    if (!catalog) hint.textContent = en ? "GSUB replaces glyphs. GPOS adjusts their positions." : "GSUB заменяет глифы. GPOS меняет их положение.";
    if (items.some(item => item.kind === "private")) hint.textContent += en ?
      " Custom tags show only substitutions found in this font." : " Для авторских тегов показаны только найденные в файле замены.";
    if (items.some(item => item.entry.tag.includes(" "))) hint.textContent += en ? " ␣ denotes a space." : " Знак ␣ обозначает пробел.";
    if (scope.value === "shared") hint.textContent += en ?
      " A shared rule does not make two tags interchangeable." : " Общее правило не означает, что теги взаимозаменяемы.";
    list.replaceChildren();
    if (!items.length) list.append(node("p", "ft-muted", en ? "No matching features." : "Ничего не найдено."));
    const groups = sort.value === "group" ? featureGroups :
      [["standard", "По спецификации OpenType", "Registered OpenType features"], featureGroups.find(([id]) => id === "custom")];
    for (const [id, ru, english] of groups) {
      const rows = items.filter(item => id === "standard" ? item.kind !== "private" : item.ru.group === id);
      if (!rows.length) continue;
      const group = node("details", "ft-feature-group");
      const heading = node("summary", "", en ? english : ru);
      heading.append(node("span", "ft-count", String(rows.length)), icon(doc, "down"));
      group.open = !catalog || Boolean(query) || scope.value !== "all" || !list.childElementCount;
      group.append(heading);
      if (catalog) {
        const grid = node("div", "ft-feature-grid");
        for (const item of rows) grid.append(card(item.entry, item[locale]));
        group.append(grid);
        list.append(group);
        continue;
      }
      let tagGrid;
      for (const item of rows) {
        const { entry } = item;
        const info = item[locale];
        const tag = node("code", "", displayTag(entry.tag));
        if (!info.title) {
          if (!tagGrid) {
            tagGrid = node("div", "ft-feature-tags");
            group.append(tagGrid);
          }
          tagGrid.append(tag);
          continue;
        }
        tagGrid = null;
        const row = node("div", "ft-feature-row");
        const title = node("strong", "", info.title);
        const body = node("div", "", info.description);
        const notes = featureNotes(entry);
        if (notes) body.append(node("p", "ft-muted", notes));
        row.append(tag, title, body, node("span", "ft-muted", entry.tables.join(" · ")));
        group.append(row);
      }
      list.append(group);
    }
  }
  input.addEventListener("input", draw);
  scope.root.addEventListener("change", draw);
  sort.root.addEventListener("change", () => { if (!catalog) grouping = sort.value; draw(); });
  draw();
  return toggle;
}
