// Настройки внешнего вида схем FlowGen
//
// Если нужно поменять цвет, текст или расстояние, найди нужное поле ниже
// Меняй значение после двоеточия и оставляй кавычки вокруг текста
// Не удаляй названия полей и запятые между настройками
//
// В браузере обнови страницу и снова открой схему
// Для экспорта из терминала запусти команду ещё раз
// Для приложения пересобери его из проекта, чтобы настройки попали в поставку
"use strict";

globalThis.FlowRules = {

    // ----- Вид и текст блоков -----
    //
    // Здесь process означает обычный оператор, decl объявление, call вызов, io ввод или вывод
    // Для смены фигуры укажи в shape имя из раздела shapes
    // Поставь visible: false, чтобы скрыть этот вид блоков
    // trimEnd убирает перечисленные символы с конца подписи
    //
    // label задаёт текст блока. Поля в фигурных скобках берутся из JSON
    // Например, ["{label}", "{text}"] сначала берёт готовую подпись, а при её отсутствии исходный код
    // Если шаблонов несколько, берётся первый, у которого есть все поля и выполнено условие when
    // У for первые два шаблона задают запись диапазона, а остальные работают без диапазона
    // В первом шаблоне шага 1 нет в подписи. Если нужен и этот шаг, добавь {range.step} в его текст
    //
    // Поля layout, yesBranch, noBranch и body связывают правило со структурой данных
    // У while и for параметр backEntry задаёт место возврата: aboveHeader над блоком, headerLeft слева
    // edgeLabels включает подписи линий цикла. Текст подписей задаётся ниже в edges
    nodeKinds: {
        process: { shape: "process",     layout: "simple", label: ["{label}", "{text}"], visible: true, trimEnd: ";" },
        decl:    { shape: "process",     layout: "simple", label: ["{label}", "{text}"], visible: true, trimEnd: ";" },
        call:    { shape: "predefined",  layout: "simple", label: ["{label}", "{text}"], visible: true, trimEnd: ";" },
        io:      { shape: "data",        layout: "simple", label: ["{label}", "{text}"], visible: true, trimEnd: ";" },
        if:      { shape: "decision",    layout: "branch", label: ["{label}", "{cond}"], visible: true,
                   yesBranch: "then", noBranch: "else" },
        while:   { shape: "decision",    layout: "loop",   label: ["{label}", "{cond}"], visible: true,
                   body: "body", backEntry: "aboveHeader", edgeLabels: true },
        for:     { shape: "preparation", layout: "loop",   visible: true,
           label: [
               { when: { "range.step": "1" }, text: "{range.var} := {range.from}, {range.to}" },
               "{range.var} := {range.from}, {range.to}, {range.step}",
               "{label}",
               "{init}; {cond}; {step}"
           ],
           body: "body", backEntry: "headerLeft", edgeLabels: false }
    },

    // Запасное оформление для узлов, которых нет в nodeKinds
    unknownKind: { shape: "process", layout: "simple", label: ["{label}", "{text}", "[{kind}]"], visible: true,
                   trimEnd: ";" },

    // ----- Начало и конец функции -----
    //
    // В start.byName.main и end.byName.main можно поменять надписи «Начало» и «Конец» у main
    // Для остальных функций берутся шаблоны default
    // {start_label} подставляет короткий заголовок функции, а {signature} полную сигнатуру
    // {return_label} подставляет готовую подпись возврата, а {return} исходное выражение
    terminators: {
        shape: "terminator",
        start: { byName: { main: "Начало" }, default: ["{start_label}", "{signature}"] },
        end:   { byName: { main: "Конец" },  default: ["Возврат {return_label}", "Возврат {return}", "Конец"] }
    },

    // ----- Размеры и форма блоков -----
    //
    // width задаёт ширину, minHeight минимальную высоту, textWidth ширину места для текста
    // Если подпись не помещается, увеличь textWidth, но не больше width
    // paddingY задаёт поля сверху и снизу. Высокие подписи увеличивают высоту блока
    // У ромба textHeightFactor оставляет место над и под текстом, чтобы он не попал на наклонные стороны
    // stripe задаёт отступ внутренних линий блока вызова
    // slant задаёт наклон сторон параллелограмма, bevel размер скосов шестиугольника
    shapes: {
        terminator:  { width: 200, minHeight: 36, textWidth: 172, textHeightFactor: 1, paddingY: 8 },
        process:     { width: 200, minHeight: 40, textWidth: 184, textHeightFactor: 1, paddingY: 8 },
        predefined:  { width: 200, minHeight: 40, textWidth: 164, textHeightFactor: 1, paddingY: 8, stripe: 10 },
        data:        { width: 200, minHeight: 40, textWidth: 160, textHeightFactor: 1, paddingY: 8, slant: 14 },
        decision:    { width: 240, minHeight: 56, textWidth: 124, textHeightFactor: 2, paddingY: 4 },
        preparation: { width: 240, minHeight: 44, textWidth: 192, textHeightFactor: 1, paddingY: 8, bevel: 18 }
    },

    // ----- Расстояния на схеме -----
    //
    // verticalGap меняет расстояние между блоками сверху вниз
    // branchGap разделяет две ветки if, а branchArm задаёт минимальную длину плеча от ромба
    // loopMargin отодвигает боковые линии цикла от его тела
    // loopEntryGap задаёт место над заголовком для возврата, loopTail место под телом цикла
    // edgeLabelSpace оставляет место сбоку для подписи линии
    // chartMargin добавляет поля вокруг схемы
    // junctionRadius задаёт размер точки слияния, если она включена в edges
    sizes: {
        verticalGap: 26,
        branchGap: 30,
        branchArm: 20,
        loopMargin: 22,
        loopEntryGap: 18,
        loopTail: 16,
        edgeLabelSpace: 34,
        chartMargin: 20,
        junctionRadius: 3
    },

    // ----- Шрифт и перенос текста -----
    //
    // fontFamily задаёт список шрифтов по порядку, fontSize их размер
    // charWidth помогает оценить, сколько символов влезет в строку
    // lineHeight задаёт расстояние между строками как долю от размера шрифта
    // maxLines ограничивает количество строк автоматической подписи, ellipsis задаёт знак сокращения
    // Текст переносится на пробелах и после знаков из breakAfter
    text: {
        fontFamily: "'IBM Plex Mono', Consolas, 'Courier New', monospace",
        fontSize: 13,
        charWidth: 0.6,
        lineHeight: 1.3,
        maxLines: 4,
        ellipsis: "…",
        breakAfter: ",("
    },

    // ----- Подписи линий, стрелки и точки -----
    //
    // yesLabel и noLabel задают подписи для «да» и «нет»
    // Пустая строка "" оставляет линию без видимой подписи
    // yesSide: "left" переносит ветку «да» у if налево
    // labelFontSize задаёт размер подписи, labelGap расстояние до линии
    // arrowSize меняет размер наконечников, showJunction: true ставит точки слияния веток
    //
    // В arrowAtEnd значение true добавляет стрелку к нужному виду линии
    // flow между блоками, branch от ромба в ветку, merge от ветки к слиянию
    // loopBack возвращает к циклу, loopExit ведёт из него
    edges: {
        yesLabel: "+",
        noLabel: "",
        yesSide: "right",
        labelFontSize: 11,
        labelGap: 8,
        arrowSize: 8,
        showJunction: false,
        arrowAtEnd: { flow: false, branch: false, merge: false, loopBack: true, loopExit: false }
    },

    // ----- Цвета и толщина линий -----
    //
    // background задаёт фон схемы в экспортированном файле
    // stroke меняет цвет линий и контуров, strokeWidth их толщину
    // text задаёт цвет подписи блока, edgeLabel цвет подписи линии
    // В blockFill значение default задаёт обычную заливку всех блоков
    // Чтобы выделить блоки if, допиши отдельный цвет: { default: "#ffffff", if: "#fff2cc" }
    // Цвета записываются в кавычках, например #3a3a36
    // Тему интерфейса и сетку настраивают отдельно в окне приложения
    style: {
        background: "#ffffff",
        stroke: "#3a3a36",
        strokeWidth: 1.4,
        text: "#1d1d1b",
        edgeLabel: "#6b6b66",
        blockFill: { default: "#ffffff" }
    }
};
