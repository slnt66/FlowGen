/*
 * Раскладка дерева блок-схемы в координаты. Ничего не рисует: результат —
 * списки фигур, линий и подписей, которые отрисовывает render.js.
 *
 * Каждая конструкция занимает прямоугольную область с одним входом сверху
 * и одним выходом снизу и описывается объектом
 *     { leftWidth, rightWidth, height, draw(axisX, top, drawing) }
 * leftWidth и rightWidth — ширина области слева и справа от вертикальной оси,
 * через которую проходят вход и выход.
 */
(function ()
{
    "use strict";

    const BLOCK_HEIGHT    = 40;
    const DECISION_HEIGHT = 56;    // ромб и шестиугольник
    const GAP             = 28;    // вертикальный промежуток между блоками
    const LOOP_MARGIN     = 24;    // отступ линий цикла от тела
    const LOOP_ENTRY      = 14;    // место над заголовком цикла, куда входит возвратная линия
    const CHART_MARGIN    = 20;
    const CHAR_WIDTH      = 7.2;   // моноширинный шрифт 12px
    const TEXT_PADDING    = 28;
    const MIN_WIDTH       = 120;
    const MAX_WIDTH       = 340;
    const IO_SLANT        = 14;    // скос параллелограмма; render.js рисует его той же величины
    const LABEL_SPACE     = 28;    // место за вершиной ромба под подпись «да» / «нет»

    const SIMPLE_SHAPES = new Map([
        ["process", "rect"],
        ["decl",    "rect"],
        ["call",    "call"],
        ["io",      "io"]
    ]);

    function textWidth(text)
    {
        return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, text.length * CHAR_WIDTH + TEXT_PADDING));
    }

    function layoutSimple(shape, kind, text)
    {
        const width = textWidth(text) + (shape === "io" ? 2 * IO_SLANT : 0);   // скосы съедают место у текста

        return {
            leftWidth:  width / 2,
            rightWidth: width / 2,
            height:     BLOCK_HEIGHT,

            draw(axisX, top, drawing)
            {
                drawing.shapes.push({
                    shape, kind, text,
                    x: axisX - width / 2, y: top, width, height: BLOCK_HEIGHT
                });
            }
        };
    }

    // Блоки друг под другом на общей оси, соединённые вертикальными линиями
    function layoutSequence(items)
    {
        const gaps   = GAP * Math.max(0, items.length - 1);
        const height = items.reduce((sum, item) => sum + item.height, 0) + gaps;

        return {
            leftWidth:  Math.max(0, ...items.map(item => item.leftWidth)),
            rightWidth: Math.max(0, ...items.map(item => item.rightWidth)),
            height,

            draw(axisX, top, drawing)
            {
                let y = top;

                items.forEach((item, index) =>
                {
                    if (index > 0)
                    {
                        drawing.lines.push({ points: [[axisX, y], [axisX, y + GAP]] });
                        y += GAP;
                    }
                    item.draw(axisX, y, drawing);
                    y += item.height;
                });
            }
        };
    }

    function layoutNodes(nodes)
    {
        return layoutSequence((nodes || []).map(layoutNode));
    }

    // Ветка if: от вершины ромба вбок, вниз через тело ветки и к оси в точке слияния
    function drawBranch(drawing, branch, route)
    {
        const { axisX, branchX, vertexX, vertexY, top, mergeY, label } = route;
        const labelX = branchX > axisX ? vertexX + 6 : vertexX - 24;

        drawing.lines.push({ points: [[vertexX, vertexY], [branchX, vertexY], [branchX, top]] });
        drawing.labels.push({ x: labelX, y: vertexY - 6, text: label });
        branch.draw(branchX, top, drawing);
        drawing.lines.push({ points: [[branchX, top + branch.height], [branchX, mergeY], [axisX, mergeY]] });
    }

    // «Да» — справа, «нет» — слева; ветки сходятся в точке под ромбом
    function layoutIf(node)
    {
        const width     = Math.min(textWidth(node.cond) + 60, 420);
        const yes       = layoutNodes(node.then);
        const no        = layoutNodes(node.else);
        const yesOffset = Math.max(width / 2, yes.leftWidth + 16);   // расстояние от оси ромба до оси ветки
        const noOffset  = Math.max(width / 2, no.rightWidth + 16);
        const height    = DECISION_HEIGHT + GAP + Math.max(yes.height, no.height) + GAP;

        return {
            leftWidth:  Math.max(width / 2 + LABEL_SPACE, noOffset + no.leftWidth),
            rightWidth: Math.max(width / 2 + LABEL_SPACE, yesOffset + yes.rightWidth),
            height,

            draw(axisX, top, drawing)
            {
                const common = {
                    axisX,
                    vertexY: top + DECISION_HEIGHT / 2,
                    top:     top + DECISION_HEIGHT + GAP,
                    mergeY:  top + height
                };

                drawing.shapes.push({
                    shape: "diamond", kind: "if", text: node.cond,
                    x: axisX - width / 2, y: top, width, height: DECISION_HEIGHT
                });
                drawBranch(drawing, yes, { ...common, branchX: axisX + yesOffset,
                                           vertexX: axisX + width / 2, label: "да" });
                drawBranch(drawing, no,  { ...common, branchX: axisX - noOffset,
                                           vertexX: axisX - width / 2, label: "нет" });
                drawing.shapes.push({ shape: "merge", x: axisX, y: common.mergeY });
            }
        };
    }

    /*
     * while — ромб, for — шестиугольник с подписью «init; cond; step».
     * Тело под заголовком; возвратная линия идёт слева вверх, выход — справа вниз.
     * Обе линии идут против обычного направления (вверх, влево), поэтому со стрелками.
     */
    function layoutLoop(node, kind)
    {
        const isFor  = kind === "for";
        const text   = isFor ? `${node.init}; ${node.cond}; ${node.step}` : node.cond;
        const width  = Math.min(textWidth(text) + (isFor ? 40 : 60), 440);
        const body   = layoutNodes(node.body);
        const left   = Math.max(width / 2, body.leftWidth)  + LOOP_MARGIN;
        const right  = Math.max(width / 2, body.rightWidth) + LOOP_MARGIN;
        const tail   = GAP * 0.6;   // высота горизонтальных участков возврата и выхода
        const height = LOOP_ENTRY + DECISION_HEIGHT + GAP + body.height + 2 * tail;

        return {
            leftWidth:  left,
            rightWidth: right + LABEL_SPACE,
            height,

            draw(axisX, top, drawing)
            {
                const headerTop  = top + LOOP_ENTRY;
                const headerMidY = headerTop + DECISION_HEIGHT / 2;
                const bodyTop    = headerTop + DECISION_HEIGHT + GAP;
                const returnY    = bodyTop + body.height + tail;
                const exitY      = returnY + tail;

                // Возврат в while — в линию над ромбом, в for — в левую вершину шестиугольника
                const returnEnd = isFor
                                  ? [[axisX - left, headerMidY], [axisX - width / 2, headerMidY]]
                                  : [[axisX - left, top + LOOP_ENTRY / 2], [axisX, top + LOOP_ENTRY / 2]];

                drawing.lines.push({ points: [[axisX, top], [axisX, headerTop]] });
                drawing.shapes.push({
                    shape: isFor ? "hexagon" : "diamond", kind, text,
                    x: axisX - width / 2, y: headerTop, width, height: DECISION_HEIGHT
                });

                drawing.lines.push({ points: [[axisX, headerTop + DECISION_HEIGHT], [axisX, bodyTop]] });
                body.draw(axisX, bodyTop, drawing);

                drawing.lines.push({
                    points: [[axisX, bodyTop + body.height], [axisX, returnY], [axisX - left, returnY],
                             ...returnEnd],
                    arrow: true
                });
                drawing.lines.push({
                    points: [[axisX + width / 2, headerMidY], [axisX + right, headerMidY],
                             [axisX + right, exitY], [axisX, exitY]],
                    arrow: true
                });

                if (!isFor)
                {
                    drawing.labels.push({ x: axisX + 6, y: headerTop + DECISION_HEIGHT + 14, text: "да" });
                    drawing.labels.push({ x: axisX + width / 2 + 6, y: headerMidY - 6, text: "нет" });
                }
            }
        };
    }

    function layoutNode(node)
    {
        let layout;

        if (SIMPLE_SHAPES.has(node.kind))
            layout = layoutSimple(SIMPLE_SHAPES.get(node.kind), node.kind, node.text);
        else if (node.kind === "if")
            layout = layoutIf(node);
        else if (node.kind === "while" || node.kind === "for")
            layout = layoutLoop(node, node.kind);
        else   // вид из более новой версии формата: простой блок вместо аварии
            layout = layoutSimple("rect", "unknown",
                                  node.text != null ? String(node.text) : `[${node.kind}]`);

        return layout;
    }

    // Схема функции: начальный терминатор, тело, конечный терминатор
    function layoutFunction(fn)
    {
        const body    = layoutNodes(fn.body);
        const endText = fn.return != null ? `Возврат ${fn.return}` : "Конец";
        const parts   = [layoutSimple("term", "term", fn.signature)];

        if (body.height > 0) parts.push(body);
        parts.push(layoutSimple("term", "term", endText));

        const chart   = layoutSequence(parts);
        const drawing = {
            shapes: [],
            lines:  [],
            labels: [],
            width:  chart.leftWidth + chart.rightWidth + 2 * CHART_MARGIN,
            height: chart.height + 2 * CHART_MARGIN
        };

        chart.draw(CHART_MARGIN + chart.leftWidth, CHART_MARGIN, drawing);
        return drawing;
    }

    window.FlowLayout = { layoutFunction, CHAR_WIDTH, TEXT_PADDING, IO_SLANT };
})();
