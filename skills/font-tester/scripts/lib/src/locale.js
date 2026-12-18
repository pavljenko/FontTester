export const english = process.env.FONT_TESTER_LANG === "en";
export const locale = english ? "en" : "ru";
export const tr = (ru, en) => english ? en : ru;
