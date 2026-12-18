import { locale } from "./locale.js";

// Based on the user's Atlas OpenType (9 Dec 2026) and the OpenType feature registry.
// Preserve all four bytes, including spaces, for the atlas's private tags.
export const featureGroups = [
  ["spacing", "Интервалы и ширина", "Spacing and widths"],
  ["case", "Регистр и капитель", "Case and small caps"],
  ["ligatures", "Лигатуры", "Ligatures"],
  ["numbers", "Цифры, дроби и индексы", "Figures, fractions and indices"],
  ["alternates", "Альтернативы и украшения", "Alternates and ornaments"],
  ["character-variants", "Варианты знаков", "Character variants"],
  ["stylistic-sets", "Стилистические наборы", "Stylistic sets"],
  ["shaping", "Письменности и локализация", "Shaping and localization"],
  ["cjk", "Восточная Азия и вертикальный набор", "East Asian and vertical text"],
  ["math", "Математический набор", "Mathematics"],
  ["custom", "Авторские теги вне спецификации", "Custom tags outside the registry"],
];
const registered = new Map([
  ["aalt", ["alternates","Все альтернативы знака","Access All Alternates","Показывает доступные варианты выбранного знака.","Offers alternate glyphs for a selected character."]],
  ["abvf", ["shaping","Формы над основной буквой","Above-base Forms","Выбирает форму знака над основной буквой.","Chooses a form drawn above the base letter."]],
  ["abvm", ["shaping","Позиционирование знаков сверху","Above-base Mark Positioning","Размещает надстрочные знаки над буквой.","Positions marks above the base letter."]],
  ["abvs", ["shaping","Подстановки над основной буквой","Above-base Substitutions","Подставляет сочетания знаков над основной буквой.","Substitutes combinations above the base letter."]],
  ["afrc", ["numbers","Альтернативные дроби","Alternative Fractions","Собирает дробь с горизонтальной чертой и цифрами друг над другом.","Builds stacked fractions with a horizontal bar."]],
  ["akhn", ["shaping","Неразрывные сочетания акханд","Akhand","Соединяет согласные в неразделимые сочетания в индийских письменностях.","Forms indivisible consonant combinations in Indic scripts."]],
  ["apkn", ["spacing","Кернинг пропорциональных форм","Proportional kerning","Уточняет интервалы между парами при переходе к пропорциональной ширине.","Adjusts pairs when proportional spacing is applied."]],
  ["blwf", ["shaping","Формы под основной буквой","Below-base Forms","Выбирает форму согласной под основной буквой.","Chooses a consonant form drawn below the base."]],
  ["blwm", ["shaping","Позиционирование знаков снизу","Below-base Mark Positioning","Размещает подстрочные знаки под буквой.","Positions marks below the base letter."]],
  ["blws", ["shaping","Подстановки под основной буквой","Below-base Substitutions","Подставляет сочетания знаков под основной буквой.","Substitutes combinations below the base letter."]],
  ["calt", ["alternates","Контекстные альтернативы","Contextual Alternates","Меняет форму знака в зависимости от соседних букв.","Changes a glyph according to its neighbors."]],
  ["case", ["case","Знаки для набора прописными","Case-sensitive Forms","Поднимает или меняет скобки и другие знаки для набора прописными.","Adjusts punctuation and other marks to suit capitals."]],
  ["ccmp", ["shaping","Композиция и разложение глифов","Glyph Composition / Decomposition","Собирает знак из частей или разбирает его для корректного отображения.","Combines or separates glyph components for correct rendering."]],
  ["cfar", ["shaping","Сочетание после ро","Conjunct after Ro","Меняет форму сочетания после подписной буквы ро в кхмерском письме.","Adapts a Khmer cluster following subscript Ro."]],
  ["chws", ["cjk","Контекстные полуширинные интервалы","Contextual Half-width Spacing","Убирает лишние интервалы у соседних восточноазиатских знаков пунктуации.","Tightens adjacent East Asian punctuation where appropriate."]],
  ["cjct", ["shaping","Составные формы согласных","Conjunct Forms","Объединяет согласные в составную форму.","Joins consonants into a combined form."]],
  ["clig", ["ligatures","Контекстные лигатуры","Contextual Ligatures","Собирает лигатуру только при подходящем окружении.","Forms a ligature only in a matching context."]],
  ["cpct", ["cjk","Центрирование CJK-пунктуации","Centered CJK Punctuation","Ставит восточноазиатскую пунктуацию в центр площадки знака.","Centers East Asian punctuation in its cell."]],
  ["cpsp", ["spacing","Интервалы между прописными","Capital Spacing","Увеличивает интервалы при наборе прописными.","Adds spacing to text set in capitals."]],
  ["cswh", ["alternates","Контекстные росчерки","Contextual Swash","Выбирает росчерки с учётом соседних букв.","Selects swashes according to surrounding letters."]],
  ["curs", ["shaping","Курсивные соединения","Cursive Positioning","Стыкует выходной штрих одной буквы со входным штрихом следующей.","Aligns the exit and entry strokes of joining letters."]],
  ["c2pc", ["case","Малая капитель из прописных","Petite Capitals From Capitals","Заменяет прописные особо мелкой капителью.","Converts uppercase letters to petite capitals."]],
  ["c2sc", ["case","Капитель из прописных","Small Capitals From Capitals","Заменяет прописные капителью.","Converts uppercase letters to small capitals."]],
  ["dist", ["spacing","Обязательные расстояния","Distances","Уточняет расстояния между знаками, необходимые для правильного набора.","Applies spacing adjustments required by the script."]],
  ["dlig", ["ligatures","Дополнительные лигатуры","Discretionary Ligatures","Объединяет буквы в дополнительные лигатуры по выбору наборщика.","Enables optional ligatures for selected letter sequences."]],
  ["dnom", ["numbers","Цифры знаменателя","Denominators","Подставляет цифры знаменателя дроби.","Selects denominator digits for fractions."]],
  ["dtls", ["math","Бесточечные математические формы","Dotless Forms","Убирает точку у букв под математическим акцентом.","Uses dotless letters under mathematical accents."]],
  ["expt", ["cjk","Экспертные японские формы","Expert Forms","Выбирает специальные варианты японских иероглифов.","Selects alternative Japanese ideograph forms for specialist typography."]],
  ["falt", ["alternates","Варианты в конце строки","Line-ending alternates","Меняет последнюю букву строки для выравнивания её края.","Changes the last glyph on a line to improve alignment."]],
  ["fin2", ["shaping","Конечная форма сирийского алафа № 2","Terminal Forms #2","Выбирает вторую конечную форму буквы в сирийском письме.","Selects a second ending form in Syriac."]],
  ["fin3", ["shaping","Конечная форма сирийского алафа № 3","Terminal Forms #3","Выбирает третью конечную форму буквы в сирийском письме.","Selects a third ending form in Syriac."]],
  ["fina", ["shaping","Конечные формы","Terminal Forms","Подставляет форму буквы в конце соединения.","Uses the ending form of a joined letter."]],
  ["flac", ["math","Уплощённые математические акценты","Flattened Accent Forms","Уменьшает высоту акцента над высоким математическим символом.","Flattens accents above tall mathematical symbols."]],
  ["frac", ["numbers","Обычные дроби","Fractions","Преобразует запись вроде 1/2 в типографскую дробь.","Turns a sequence such as 1/2 into a typeset fraction."]],
  ["fwid", ["cjk","Полная ширина","Full Widths","Подставляет знаки шириной в полную кегельную площадку.","Uses forms that occupy a full em."]],
  ["half", ["shaping","Полуформы согласных","Half Forms","Выбирает сокращённую форму согласной в сочетании.","Uses the half form of a consonant in a cluster."]],
  ["haln", ["shaping","Формы с видимой вирамой","Halant Forms","Показывает согласную с видимым знаком подавления гласной.","Uses the consonant form with a visible halant."]],
  ["halt", ["cjk","Альтернативные полуширинные интервалы","Alternate Half Widths","Сужает площадку полноширинного знака вдвое без замены рисунка.","Halves the advance of a full-width glyph without changing its drawing."]],
  ["hist", ["alternates","Исторические формы","Historical Forms","Возвращает исторические формы отдельных букв.","Selects historical letterforms."]],
  ["hkna", ["cjk","Кана для горизонтального набора","Horizontal Kana Alternates","Выбирает рисунок японской каны для горизонтального набора.","Selects kana forms designed for horizontal text."]],
  ["hlig", ["ligatures","Исторические лигатуры","Historical Ligatures","Включает лигатуры, характерные для исторического набора.","Enables ligatures used in historical typography."]],
  ["hngl", ["cjk","Запись хангылем","Hangul","Подставляет корейскую запись хангылем вместо иероглифов.","Replaces Hanja with corresponding Hangul forms."]],
  ["hojo", ["cjk","Иероглифы Hojo Kanji","Hojo Kanji Forms (JIS X 0212-1990 Kanji Forms)","Выбирает формы японских иероглифов по JIS X 0212-1990.","Selects Japanese forms from JIS X 0212-1990."]],
  ["hwid", ["cjk","Половинная ширина","Half Widths","Подставляет знаки шириной в половину кегельной площадки.","Substitutes half-em glyphs."]],
  ["init", ["shaping","Начальные формы","Initial Forms","Подставляет форму буквы в начале соединения.","Uses the initial form of a joined letter."]],
  ["isol", ["shaping","Изолированные формы","Isolated Forms","Выбирает форму буквы без соединений с соседними буквами.","Uses the form of a letter that joins neither neighbor."]],
  ["ital", ["alternates","Встроенные курсивные формы","Italics","Подставляет курсивные варианты из этого же шрифта.","Selects italic forms within the same font."]],
  ["jalt", ["spacing","Альтернативы для выключки строки","Justification Alternates","Подбирает варианты знаков по ширине для выключки строки.","Chooses wider or narrower forms to justify a line."]],
  ["kern", ["spacing","Кернинг","Kerning","Корректирует расстояние между конкретными парами знаков.","Adjusts the spacing of individual glyph pairs."]],
  ["lfbd", ["spacing","Левая граница","Left bounds","Уточняет положение левого края знака для оптического выравнивания.","Adjusts the visual left edge of a glyph for alignment."]],
  ["liga", ["ligatures","Стандартные лигатуры","Standard Ligatures","Соединяет обычные сочетания букв в лигатуры, например fi.","Joins common sequences such as fi into ligatures."]],
  ["ljmo", ["shaping","Начальные элементы хангыля","Leading Jamo Forms","Выбирает форму начальной согласной корейского слога.","Selects the initial consonant form in a Korean syllable."]],
  ["lnum", ["numbers","Маюскульные цифры","Lining Figures","Подставляет цифры одинаковой высоты, стоящие на базовой линии.","Uses full-height figures aligned to the baseline."]],
  ["locl", ["shaping","Локализованные формы","Localized Forms","Меняет рисунок букв в соответствии с языком текста.","Adapts letterforms to the selected language."]],
  ["ltra", ["shaping","Варианты для письма слева направо","Left-to-right alternates","Подставляет варианты знаков для письма слева направо.","Selects alternate forms for left-to-right text."]],
  ["ltrm", ["shaping","Зеркальные формы для направления слева направо","Left-to-right Mirrored Forms","Зеркально меняет отдельные знаки при письме слева направо.","Mirrors selected glyphs in left-to-right text."]],
  ["mark", ["shaping","Привязка диакритики","Mark Positioning","Размещает диакритический знак относительно основной буквы или лигатуры.","Positions a combining mark on a base letter or ligature."]],
  ["med2", ["shaping","Срединная форма сирийского алафа № 2","Medial Forms #2","Выбирает вторую срединную форму в сирийском письме.","Selects an alternate medial form in Syriac."]],
  ["medi", ["shaping","Срединные формы","Medial Forms","Подставляет форму буквы, соединённой с обеих сторон.","Uses the form of a letter joined on both sides."]],
  ["mgrk", ["math","Математические формы греческих букв","Mathematical Greek","Выбирает греческие буквы для математических выражений.","Selects Greek forms for mathematical expressions."]],
  ["mkmk", ["shaping","Привязка диакритики к диакритике","Mark to Mark Positioning","Размещает один диакритический знак относительно другого.","Positions one combining mark relative to another."]],
  ["mset", ["shaping","Подстановка диакритики","Mark substitution","Подбирает вариант диакритического знака по форме основной буквы.","Substitutes a mark variant to match the base glyph."]],
  ["nalt", ["cjk","Аннотационные варианты","Alternate Annotation Forms","Подставляет варианты для пометок, например цифры в кружках.","Selects annotation forms such as circled figures."]],
  ["nlck", ["cjk","Японские формы NLC","NLC Kanji Forms","Выбирает варианты японских иероглифов по рекомендациям NLC.","Selects Japanese ideographs following NLC recommendations."]],
  ["nukt", ["shaping","Формы с нуктой","Nukta Forms","Собирает букву со знаком нукта в индийских письменностях.","Combines an Indic letter with a nukta mark."]],
  ["numr", ["numbers","Цифры числителя","Numerators","Подставляет цифры числителя дроби.","Selects numerator digits for fractions."]],
  ["onum", ["numbers","Минускульные цифры","Oldstyle Figures","Подставляет минускульные цифры разной высоты с выносными элементами.","Uses oldstyle figures with ascenders and descenders."]],
  ["opbd", ["spacing","Оптические границы","Optical bounds","Корректирует края знаков для оптического выравнивания текста.","Adjusts both visual edges of glyphs for alignment."]],
  ["ordn", ["numbers","Порядковые обозначения","Ordinals","Подставляет надстрочные окончания порядковых числительных.","Raises letter endings used with ordinal numbers."]],
  ["ornm", ["alternates","Орнаменты","Ornaments","Открывает набор декоративных знаков и орнаментов.","Provides access to decorative symbols and ornaments."]],
  ["palt", ["cjk","Пропорциональные горизонтальные интервалы","Proportional Alternate Widths","Меняет интервалы полноширинных знаков для пропорционального набора.","Adjusts the advances of full-width glyphs for proportional text."]],
  ["pcap", ["case","Малая капитель из строчных","Petite Capitals","Заменяет строчные особо мелкой капителью.","Converts lowercase letters to petite capitals."]],
  ["pkna", ["cjk","Пропорциональная кана","Proportional Kana","Подбирает пропорциональные варианты знаков японской каны.","Selects proportionally spaced kana forms."]],
  ["pnum", ["numbers","Пропорциональные цифры","Proportional Figures","Даёт каждой цифре ширину, соответствующую её рисунку.","Uses a different advance for each figure according to its shape."]],
  ["pref", ["shaping","Предбазовые формы согласных","Pre-base Forms","Выбирает форму знака, стоящего перед основной буквой.","Chooses the form placed before the base letter."]],
  ["pres", ["shaping","Предбазовые подстановки","Pre-base Substitutions","Подставляет сочетания знаков перед основной буквой.","Substitutes combinations before the base letter."]],
  ["pstf", ["shaping","Постбазовые формы согласных","Post-base Forms","Выбирает форму знака, стоящего после основной буквы.","Chooses the form placed after the base letter."]],
  ["psts", ["shaping","Постбазовые подстановки","Post-base Substitutions","Подставляет сочетания знаков после основной буквы.","Substitutes combinations after the base letter."]],
  ["pwid", ["cjk","Пропорциональные формы","Proportional Widths","Заменяет равноширинные знаки пропорциональными вариантами.","Replaces fixed-width glyphs with proportional forms."]],
  ["qwid", ["cjk","Четвертная ширина","Quarter Widths","Подставляет знаки шириной в четверть кегельной площадки.","Selects quarter-em glyphs."]],
  ["rand", ["alternates","Случайные варианты","Random alternates","Чередует варианты одного знака для разнообразия повторяющихся букв.","Varies repeated characters by selecting alternate forms at random."]],
  ["rclt", ["shaping","Обязательные контекстные альтернативы","Required Contextual Alternates","Меняет знак по контексту, когда это необходимо для правильного письма.","Applies contextual changes required for correct shaping."]],
  ["rkrf", ["shaping","Формы ракара","Rakar Forms","Подставляет присоединённую форму ра после согласной.","Selects the attached Rakar form of Ra after a consonant."]],
  ["rlig", ["ligatures","Обязательные лигатуры","Required Ligatures","Объединяет буквы в обязательные для письма лигатуры.","Forms the ligatures required for correct shaping."]],
  ["rphf", ["shaping","Форма репха","Reph Form","Подставляет надстрочную форму ра перед согласной в индийском слоге.","Uses the reph form of initial Ra in an Indic cluster."]],
  ["rtbd", ["spacing","Правая граница","Right bounds","Уточняет положение правого края знака для оптического выравнивания.","Adjusts the visual right edge of a glyph for alignment."]],
  ["rtla", ["shaping","Альтернативы для направления справа налево","Right-to-left Alternates","Подставляет варианты знаков для письма справа налево.","Selects alternate forms for right-to-left text."]],
  ["rtlm", ["shaping","Зеркальные формы для направления справа налево","Right-to-left Mirrored Forms","Зеркально меняет отдельные знаки при письме справа налево.","Mirrors selected glyphs in right-to-left text."]],
  ["ruby", ["cjk","Формы для руби","Ruby Notation Forms","Подбирает формы для мелких пояснений над восточноазиатским текстом.","Selects forms for small pronunciation guides alongside East Asian text."]],
  ["rvrn", ["alternates","Обязательные альтернативы вариативного шрифта","Required Variation Alternates","Меняет форму знака в зависимости от положения на осях вариативного шрифта.","Switches forms according to the variable font’s axis settings."]],
  ["salt", ["alternates","Стилистические альтернативы","Stylistic Alternates","Предлагает другой рисунок отдельных знаков.","Offers stylistic alternatives to individual glyphs."]],
  ["sinf", ["numbers","Научные нижние индексы","Scientific Inferiors","Подставляет нижние индексы для научного набора.","Selects lowered forms for scientific notation."]],
  ["size", ["alternates","Сведения об оптическом размере","Optical size","Указывает диапазон кеглей, для которых разработан рисунок шрифта.","Identifies the range of text sizes the design was made for."]],
  ["smcp", ["case","Капитель из строчных","Small Capitals","Заменяет строчные капителью.","Converts lowercase letters to small capitals."]],
  ["smpl", ["cjk","Упрощённые иероглифические формы","Simplified Forms","Подставляет упрощённые формы китайских иероглифов.","Selects simplified Chinese ideographs."]],
  ["ssty", ["math","Формы математических индексов","Math Script-style Alternates","Подбирает рисунок для мелких индексов в формулах.","Adapts glyphs for small nested indices in formulas."]],
  ["stch", ["shaping","Разложение растягиваемых знаков","Stretching Glyph Decomposition","Разбирает растягиваемый знак на части для подгонки по ширине.","Splits a stretchable glyph into parts to fit a required width."]],
  ["subs", ["numbers","Нижние индексы","Subscript","Подставляет уменьшенные знаки нижнего индекса.","Uses smaller, lowered subscript forms."]],
  ["sups", ["numbers","Верхние индексы","Superscript","Подставляет уменьшенные знаки верхнего индекса.","Uses smaller, raised superscript forms."]],
  ["swsh", ["alternates","Росчерки","Swash","Подставляет варианты букв с росчерками.","Selects letters with decorative swashes."]],
  ["titl", ["case","Титульные формы","Titling","Выбирает рисунок букв для крупного заголовочного набора.","Selects letterforms designed for titles."]],
  ["tjmo", ["shaping","Конечные элементы хангыля","Trailing Jamo Forms","Выбирает форму конечной согласной корейского слога.","Selects the final consonant form in a Korean syllable."]],
  ["tnam", ["cjk","Традиционное написание имён","Traditional name forms","Подставляет традиционные иероглифы для записи имён.","Selects traditional ideographs for personal names."]],
  ["tnum", ["numbers","Табличные цифры","Tabular Figures","Даёт всем цифрам одинаковую ширину для выравнивания в столбцах.","Gives figures equal advances so columns of numbers align."]],
  ["trad", ["cjk","Традиционные иероглифические формы","Traditional Forms","Подставляет традиционные формы китайских иероглифов.","Selects traditional Chinese ideographs."]],
  ["twid", ["cjk","Третья ширина","Third Widths","Подставляет знаки шириной в треть кегельной площадки.","Selects glyphs one third of an em wide."]],
  ["unic", ["case","Единый регистр","Unicase","Сочетает формы прописных и строчных в одном регистре.","Combines upper- and lowercase designs into a single alphabet."]],
  ["valt", ["cjk","Вертикальные метрики","Vertical metrics","Корректирует вертикальное положение знака без замены рисунка.","Adjusts vertical positioning without replacing the glyph."]],
  ["vapk", ["cjk","Кернинг по вертикали","Proportional vertical kerning","Уточняет кернинг в пропорциональном вертикальном наборе.","Adjusts pairs in proportionally spaced vertical text."]],
  ["vatu", ["shaping","Соединения с нижней формой ватту","Vattu Variants","Подставляет присоединённые варианты ра в индийских письменностях.","Selects attached Vattu variants of Ra in Indic scripts."]],
  ["vchw", ["cjk","Контекстные интервалы по вертикали","Vertical Contextual Half-width Spacing","Убирает лишние вертикальные интервалы между соседними знаками пунктуации.","Tightens adjacent punctuation in vertical East Asian text."]],
  ["vert", ["cjk","Вертикальные альтернативы","Vertical Alternates","Выбирает специальные формы знаков для вертикального набора.","Selects glyph forms designed for vertical text."]],
  ["vhal", ["cjk","Половинный вертикальный шаг","Alternate Vertical Half Metrics","Уменьшает вертикальный шаг полноразмерных знаков вдвое.","Halves the vertical advance of full-size glyphs."]],
  ["vjmo", ["shaping","Гласные элементы хангыля","Vowel Jamo Forms","Выбирает форму гласной в корейском слоге.","Selects the vowel form in a Korean syllable."]],
  ["vkna", ["cjk","Кана для вертикального набора","Vertical Kana Alternates","Выбирает рисунок японской каны для вертикального набора.","Selects kana forms designed for vertical text."]],
  ["vkrn", ["cjk","Вертикальный кернинг","Vertical Kerning","Корректирует промежутки между парами знаков в вертикальном наборе.","Adjusts the distance between glyph pairs in vertical text."]],
  ["vpal", ["cjk","Пропорциональный вертикальный шаг","Proportional Alternate Vertical Metrics","Задаёт пропорциональные интервалы в вертикальном наборе.","Applies proportional spacing to vertical text."]],
  ["vrt2", ["cjk","Вертикальные формы и поворот","Vertical Alternates and Rotation","Подставляет вертикальные формы и поворачивает остальные знаки для вертикального набора.","Selects vertical forms and rotated glyphs for vertical lines."]],
  ["vrtr", ["cjk","Формы для поворота","Forms for rotation","Выбирает формы, рассчитанные на последующий поворот в вертикальной строке.","Selects forms that will be rotated in a vertical line."]],
  ["zero", ["numbers","Перечёркнутый ноль","Slashed Zero","Заменяет ноль перечёркнутым, чтобы отличать его от буквы O.","Uses a slashed zero to distinguish it from the letter O."]],
]);

// Expand only the ranges listed at https://learn.microsoft.com/en-us/typography/opentype/spec/featurelist
for (let n = 1; n <= 99; n++) {
  const suffix = String(n).padStart(2, "0");
  if (n <= 20) registered.set("ss" + suffix, ["stylistic-sets", "Стилистический набор " + n, "Stylistic set " + n,
    "Меняет рисунок группы знаков в едином стиле.", "Changes a group of glyphs together."]);
  registered.set("cv" + suffix, ["character-variants", "Вариант знака " + n, "Character variant " + n,
    "Меняет рисунок отдельных символов.", "Offers alternate forms for specific characters."]);
}
for (const year of ["1978", "1983", "1990", "2004"]) {
  registered.set("jp" + year.slice(-2), ["cjk", "JIS " + year, "JIS " + year,
    "Выбирает японские формы из этой редакции стандарта JIS.", "Uses Japanese forms specified in this edition of JIS."]);
}

export const registeredTags = Object.freeze([...registered.keys()].sort());

// Links follow the five chapters and the two range anchors in the registry.
export function registryLink(tag) {
  if (!registered.has(tag)) return null;
  const first = tag[0];
  const chapter = first < "f" ? "ae" : first < "k" ? "fj" : first < "p" ? "ko" : first < "u" ? "pt" : "uz";
  const anchor = /^ss\d\d$/.test(tag) ? "ssxx" : /^cv\d\d$/.test(tag) ? "cv01-cv99" : tag;
  return "https://learn.microsoft.com/en-us/typography/opentype/spec/features_" + chapter + "#" + anchor;
}

// Unregistered tags have no portable meaning. Only report operations
// demonstrated by direct substitutions in this file, never another font.
export function featureInfo(value, language = locale) {
  const tag = typeof value === "string" ? value : value.tag;
  const en = language === "en";
  const record = registered.get(tag);
  if (record) return { group: record[0], title: record[en ? 2 : 1], description: record[en ? 4 : 3] };
  const actions = [];
  if (value.ligatures?.length) actions.push((en ? "Forms ligatures from " : "Собирает лигатуры из сочетаний ") +
    value.ligatures.map(chars => en ? "“" + chars + "”" : "«" + chars + "»").join(", ") + ".");
  if (value.examples?.length) actions.push((en ? "Substitutes glyphs for " : "Заменяет глифы для знаков ") + value.examples.join(", ") + ".");
  return { group: "custom", title: actions.length ? (en ? "Examples in this font" : "Примеры в этом шрифте") : "", description: actions.join(" ") };
}

export const displayTag = tag => tag.replaceAll(" ", "␣");

export function featureNotes(entry, language = locale) {
  if (featureInfo(entry.tag).group === "custom") return "";
  const en = language === "en";
  const parts = [];
  if (entry.label) parts.push(entry.label);
  if (entry.examples.length) parts.push((en ? "Examples in this font · " : "В этом шрифте · ") + entry.examples.join(" "));
  if (entry.sharedWith.length) parts.push((en ? "Shared rules · " : "Общие правила · ") + entry.sharedWith.map(displayTag).join(", "));
  return parts.join("   /   ");
}
