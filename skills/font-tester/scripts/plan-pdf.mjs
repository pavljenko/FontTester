export function drawPlan(flow, plan, tr, muted) {
  flow.heading(tr("Языковое покрытие", "Language coverage"), 48);
  if (plan.status !== "ready") {
    flow.paragraph(tr("Недостаточно данных cmap для расчёта.", "Insufficient cmap data."));
    return;
  }
  flow.paragraph(tr("Языков", "Languages") + "  " + plan.languages + "    /    " +
    tr("Наборов языка и письменности", "Language and script pairs") + "  " + plan.orthographies.SUPPORTED);
  flow.paragraph(tr("Прогноз по Unicode. Рисунок и позиционирование знаков требуют отдельной проверки.",
    "Unicode forecast. Check glyph design and positioning separately."), {fill: muted});
  for (const step of plan.greedyPlan) {
    flow.paragraph(step.add.map(a=>a.code).join(" + ") + "    +" + step.gain + "    /    " +
      tr("Всего языков", "Total languages") + "  " + step.totalLanguages);
  }
}
