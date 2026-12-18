import { tr } from "./locale.js";
const source = "https://github.com/fonttools/fontspector/blob/main/";
const generalFocus = ["structure", "metrics", "layout"];

export const checkProfiles = {
  universal: {
    label: "Universal",
    category: tr("Общие и отраслевые стандарты", "General and industry standards"),
    purpose: tr("Общая техническая проверка перед выпуском. Дополняет OpenType проверками метрик, глифов, набора и вариативных шрифтов.", "General pre-release checks. Extends OpenType with checks for metrics, glyphs, shaping and variable fonts."),
    url: `${source}profile-universal/src/lib.rs`,
    focus: generalFocus,
  },
  opentype: {
    label: "OpenType",
    category: tr("Общие и отраслевые стандарты", "General and industry standards"),
    purpose: tr("Проверка требований формата OpenType. Подходит для диагностики таблиц, полей, связи начертаний и совместимости файла.", "Checks OpenType format requirements, including tables, fields, style linking and compatibility."),
    url: "https://learn.microsoft.com/en-us/typography/opentype/spec/",
    focus: ["structure", "layout", "variations"],
  },
  googlefonts: {
    label: "Google Fonts",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Проверка файлов для каталога Google Fonts. Добавляет требования к языковому покрытию, набору, осям и метрикам. Полная проверка также требует материалов публикации.", "Tests files for the Google Fonts catalog. Includes language coverage, shaping, axes and metrics. A complete audit also requires the release materials."),
    url: "https://googlefonts.github.io/gf-guide/qa.html",
    focus: ["coverage", "layout", "variations", "metrics", "licenses"],
    secondary: ["outlines"],
  },
  adobefonts: {
    label: "Adobe Fonts",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Подготовка к поставке Adobe Fonts. Проверяет английское имя семейства, единый масштаб в семействе и допустимые таблицы. Для ряда общих правил меняет серьёзность.", "Prepares fonts for Adobe Fonts. Checks the English family name, consistent units per em and supported tables. Changes the severity of several shared checks."),
    url: `${source}profile-adobe/src/lib.rs`,
    focus: ["names", "structure", "variations"],
  },
  microsoft: {
    label: "Microsoft",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Проверка по требованиям Microsoft. Включает группировку начертаний в Office, метаданные и встраивание, вертикальные метрики и согласованность STAT с fvar.", "Checks Microsoft requirements for Office style linking, metadata, embedding, vertical metrics and consistency between STAT and fvar."),
    url: `${source}profile-microsoft/src/lib.rs`,
    focus: ["names", "metrics", "variations", "licenses"],
  },
  fontbureau: {
    label: "Font Bureau",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Universal с проверкой значений оси YTLC, которая меняет высоту строчных. Дополнительная проверка применима к вариативным шрифтам с этой осью.", "Universal plus a check for the YTLC axis, which controls lowercase height. This extra check applies to variable fonts with that axis."),
    url: `${source}profiles/fontbureau.toml`,
    focus: generalFocus,
  },
  fontwerk: {
    label: "Fontwerk",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Контроль поставки по требованиям Fontwerk. Адаптирует набор Google Fonts и добавляет свои правила имён, покрытия символов, веса и встраивания.", "Checks Fontwerk delivery requirements. Adapts the Google Fonts profile with rules for naming, coverage, weight and embedding."),
    url: `${source}profile-fontwerk/src/lib.rs`,
    focus: ["names", "coverage", "licenses"],
  },
  iso15008: {
    label: "ISO 15008",
    category: tr("Общие и отраслевые стандарты", "General and industry standards"),
    purpose: tr("Пять измерений шрифта для автомобильных дисплеев. Проверяет интервалы между символами, словами и строками, пропорции H и толщину штриха. Сертификация требует проверки самого дисплея.", "Five measurements for in-vehicle displays. Checks character, word and line spacing, the proportions of H and stem width. Certification requires testing the display itself."),
    url: "https://www.iso.org/standard/62784.html",
    focus: ["legibility"],
  },
  monotype: {
    label: "Monotype",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Контроль файлов для Monotype. Проверяет состав символов и cmap, таблицы и подпись, именование, метрики, функции OpenType и данные вариативности.", "Checks Monotype requirements for the character set and cmap, tables, signatures, naming, metrics, OpenType features and variations."),
    url: `${source}profile-monotype/src/lib.rs`,
    focus: ["structure", "coverage", "names", "layout"],
  },
  typenetwork: {
    label: "Type Network",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Подготовка к поставке Type Network. Включает проверку контуров, диакритики, общности покрытия в семействе и порядка осей STAT. Часть правил Universal заменена или исключена.", "Prepares fonts for Type Network. Checks outlines, diacritics, family coverage and STAT axis order. Replaces or omits some Universal rules."),
    url: `${source}profiles/typenetwork.toml`,
    focus: ["outlines", "coverage", "layout"],
  },
  workspace: {
    label: "Google Workspace",
    category: tr("Требования площадок и студий", "Platform and foundry requirements"),
    purpose: tr("Вариант правил Google Fonts для Google Workspace. Отключает ряд требований к контурам и подготовке к публикации, а некоторые проверки покрытия и регистра смягчает.", "Google Fonts rules adapted for Google Workspace. Omits certain outline and publishing checks and relaxes some coverage and case requirements."),
    url: `${source}profiles/workspace.toml`,
    focus: ["layout", "metrics", "variations", "names"],
    secondary: ["coverage", "outlines"],
  },
};

const defaultProfile = {
  category: tr("Другие профили", "Other profiles"),
  purpose: tr("Профиль из текущей версии Fontspector. Для него действуют стандартные веса проверок.", "A profile supplied by the current version of Fontspector. Standard scoring weights apply."),
  focus: [],
};

export function getCheckProfile(id) {
  return Object.hasOwn(checkProfiles, id) ? checkProfiles[id] : defaultProfile;
}
