"use strict";

(function ()
{
    // ----- Блок и его подпись -----

    function kindRuleOf(node, rules)
    {
        return Object.hasOwn(rules.nodeKinds, node.kind) ? rules.nodeKinds[node.kind] : rules.unknownKind;
    }

    // Ручной текст сохраняет переносы и показывается целиком
    function textLines(text, maxChars, textRule, edited, overline)
    {
        if (!edited)
            return FlowLabels.wrap(text, maxChars, textRule, overline);

        const unlimited = { ...textRule, maxLines: Infinity };

        const lines = text.split("\n").flatMap(part =>
        {
            const lines = FlowLabels.wrap(part, maxChars, unlimited).lines;

            return lines.length > 0 ? lines : [""];
        });
        return { lines };
    }

    // Центр верхнего края блока находится в начале координат
    function makeBlock(spec, rules, edits)
    {
        const shape   = rules.shapes[spec.shape];
        const font    = rules.text;
        const edit    = Object.hasOwn(edits, spec.id) ? edits[spec.id] : {};
        const hasText = typeof edit.text === "string";
        const text    = hasText ? edit.text : spec.text;
        const charPx  = font.fontSize * font.charWidth;
        const sidePad = shape.width - shape.textWidth;
        const width   = Number.isFinite(edit.width) ? Math.max(edit.width, sidePad + charPx) : shape.width;
        const { lines, overlines } = textLines(text, (width - sidePad) / charPx, font, hasText, spec.overline);
        const lineH   = font.fontSize * font.lineHeight;
        const textH   = lines.length * lineH;
        const fitH    = textH * shape.textHeightFactor + 2 * shape.paddingY;
        const height  = Number.isFinite(edit.height) ? Math.max(edit.height, fitH) : Math.max(shape.minHeight, fitH);
        const firstY  = (height - textH + lineH) / 2;

        return {
            id:      spec.id,
            kind:    spec.kind,
            shape:   spec.shape,
            x:       -width / 2,
            y:       0,
            width,
            height,
            lines:   lines.map((text, i) =>
            {
                const line = { x: 0, y: firstY + i * lineH, text };
                const span = overlines?.[i];

                if (span)
                {
                    const center = Array.from(text).length / 2;

                    line.overline = { left: (span[0] - center) * charPx, right: (span[1] - center) * charPx,
                                      dy: -0.65 * font.fontSize };
                }
                return line;
            }),
            title:   text,
            line:    spec.line,
            endLine: spec.endLine,
            edited:  hasText || Number.isFinite(edit.width) || Number.isFinite(edit.height)
        };
    }

    function headerBlock(node, id, kindRule, rules, edits)
    {
        const bounds = node.kind === "for" ? {} : undefined;
        const text = FlowLabels.blockText(node, kindRule, bounds);
        const from = bounds?.["range.from"];
        const to = bounds?.["range.to"];
        const overline = from && to ? { start: Math.min(from.start, to.start),
                                        end: Math.max(from.end, to.end) } : undefined;

        return makeBlock({
            id,
            kind:    node.kind,
            shape:   kindRule.shape,
            text,
            overline,
            line:    node.line,
            endLine: node.end_line ?? node.line
        }, rules, edits);
    }

    // ----- области -----

    // entry и exit хранят блоки на концах области
    // null означает соединение с линией вместо блока
    function emptyRegion()
    {
        return { left: 0, right: 0, height: 0, blocks: [], edges: [], labels: [], dots: [], entry: null, exit: null };
    }

    function blockRegion(block)
    {
        const region = emptyRegion();

        region.left   = block.width / 2;
        region.right  = block.width / 2;
        region.height = block.height;
        region.entry  = block.id;
        region.exit   = block.id;
        region.blocks.push(block);
        return region;
    }

    // from и to указывают на блоки по концам линии
    function makeEdge(role, points, rules, from, to)
    {
        const clean = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);

        return { role, points: clean, arrow: rules.edges.arrowAtEnd[role] === true, from, to };
    }

    function placeRegion(target, region, dx, dy)
    {
        region.blocks.forEach(b => target.blocks.push({
            ...b, x: b.x + dx, y: b.y + dy, lines: b.lines.map(l => ({ ...l, x: l.x + dx, y: l.y + dy }))
        }));
        region.edges.forEach(e => target.edges.push({ ...e, points: e.points.map(([x, y]) => [x + dx, y + dy]) }));
        region.labels.forEach(l => target.labels.push({ ...l, x: l.x + dx, y: l.y + dy }));
        region.dots.forEach(d => target.dots.push({ x: d.x + dx, y: d.y + dy }));
    }

    function stackRegions(regions, rules)
    {
        const result = emptyRegion();
        let   y      = 0;

        regions.forEach((region, i) =>
        {
            if (i > 0)
            {
                result.edges.push(makeEdge("flow", [[0, y], [0, y + rules.sizes.verticalGap]], rules,
                                           regions[i - 1].exit, region.entry));
                y += rules.sizes.verticalGap;
            }
            placeRegion(result, region, 0, y);
            result.left  = Math.max(result.left, region.left);
            result.right = Math.max(result.right, region.right);
            y += region.height;
        });
        result.height = y;
        if (regions.length > 0)
        {
            result.entry = regions[0].entry;
            result.exit  = regions[regions.length - 1].exit;
        }
        return result;
    }

    // ----- диспетчер -----

    function layoutNode(node, id, rules, edits)
    {
        const kindRule = kindRuleOf(node, rules);

        if (!Object.hasOwn(LAYOUTS, kindRule.layout))
            throw new Error(`вид «${node.kind}»: неизвестный способ раскладки «${kindRule.layout}»`);
        return LAYOUTS[kindRule.layout](node, id, kindRule, rules, edits);
    }

    // Номер берём из исходного списка даже при скрытых блоках
    function layoutNodes(nodes, basePath, rules, edits)
    {
        return nodes.map((node, i) => ({ node, id: `${basePath}/${i}` }))
                    .filter(item => kindRuleOf(item.node, rules).visible && edits[item.id]?.removed !== true)
                    .map(item => layoutNode(item.node, item.id, rules, edits));
    }

    function layoutSequence(nodes, basePath, rules, edits)
    {
        return stackRegions(layoutNodes(nodes, basePath, rules, edits), rules);
    }

    // ----- способы раскладки -----

    function layoutSimple(node, id, kindRule, rules, edits)
    {
        return blockRegion(headerBlock(node, id, kindRule, rules, edits));
    }

    // Пустая ветка идёт от ромба сразу к месту слияния
    function addBranch(target, part, route, rules)
    {
        const vertexX = route.side * route.half;
        const axisX   = route.side * route.axis;
        const gap     = rules.edges.labelGap;

        if (part.height === 0)
        {
            target.edges.push(makeEdge("branch", [[vertexX, route.midY], [axisX, route.midY], [axisX, route.mergeY],
                                                  [0, route.mergeY]], rules, route.header, null));
        }
        else
        {
            target.edges.push(makeEdge("branch", [[vertexX, route.midY], [axisX, route.midY], [axisX, route.top]],
                                       rules, route.header, part.entry));
            placeRegion(target, part, axisX, route.top);
            target.edges.push(makeEdge("merge", [[axisX, route.top + part.height], [axisX, route.mergeY],
                                                 [0, route.mergeY]], rules, part.exit, null));
        }
        target.labels.push({ x: vertexX + route.side * gap, y: route.midY - gap, text: route.label,
                             anchor: route.side > 0 ? "start" : "end", block: route.header });
    }

    // Обе ветки равноудалены от оси ромба
    // Расстояние выбираем по более широкой ветке
    function layoutBranch(node, id, kindRule, rules, edits)
    {
        const sizes    = rules.sizes;
        const header   = headerBlock(node, id, kindRule, rules, edits);
        const half     = header.width / 2;
        const yes      = layoutSequence(node[kindRule.yesBranch], `${id}/${kindRule.yesBranch}`, rules, edits);
        const no       = layoutSequence(node[kindRule.noBranch], `${id}/${kindRule.noBranch}`, rules, edits);
        const yesRight = rules.edges.yesSide === "right";
        const right    = yesRight ? yes : no;
        const left     = yesRight ? no : yes;
        const axis     = Math.max(half + sizes.branchArm, right.left + sizes.branchGap / 2,
                                  left.right + sizes.branchGap / 2);
        const top      = header.height + sizes.verticalGap;
        const mergeY   = top + Math.max(yes.height, no.height) + sizes.verticalGap;
        const route    = { half, axis, midY: header.height / 2, top, mergeY, header: header.id };
        const result   = emptyRegion();

        result.blocks.push(header);
        addBranch(result, right, { ...route, side: 1, label: yesRight ? rules.edges.yesLabel : rules.edges.noLabel },
                  rules);
        addBranch(result, left, { ...route, side: -1, label: yesRight ? rules.edges.noLabel : rules.edges.yesLabel },
                  rules);
        if (rules.edges.showJunction)
            result.dots.push({ x: 0, y: mergeY });

        result.left   = Math.max(half + sizes.edgeLabelSpace, axis + left.left);
        result.right  = Math.max(half + sizes.edgeLabelSpace, axis + right.right);
        result.height = mergeY;
        result.entry  = header.id;
        return result;
    }

    // Возврат идёт слева, выход из цикла справа
    // Ширина тела уже включает линии вложенных циклов
    function layoutLoop(node, id, kindRule, rules, edits)
    {
        const sizes      = rules.sizes;
        const gap        = rules.edges.labelGap;
        const header     = headerBlock(node, id, kindRule, rules, edits);
        const half       = header.width / 2;
        const above      = kindRule.backEntry === "aboveHeader";
        const headerTop  = above ? sizes.loopEntryGap : 0;
        const headerMidY = headerTop + header.height / 2;
        const headerBot  = headerTop + header.height;
        const bodyTop    = headerBot + sizes.verticalGap;
        const body       = layoutSequence(node[kindRule.body], `${id}/${kindRule.body}`, rules, edits);
        const backY      = bodyTop + body.height + sizes.loopTail;
        const exitY      = backY + sizes.loopTail;
        const labelSpace = kindRule.edgeLabels ? sizes.edgeLabelSpace : 0;
        const reach      = Math.max(half + labelSpace, body.left, body.right) + sizes.loopMargin;
        const backX      = -reach;
        const exitX      = reach;
        const backEnd    = above ? [[backX, headerTop / 2], [0, headerTop / 2]] : [[backX, headerMidY], [-half, headerMidY]];
        const result     = emptyRegion();

        if (above)
            result.edges.push(makeEdge("flow", [[0, 0], [0, headerTop]], rules, null, header.id));
        placeRegion(result, blockRegion(header), 0, headerTop);
        result.edges.push(makeEdge("flow", [[0, headerBot], [0, bodyTop]], rules, header.id, body.entry));
        placeRegion(result, body, 0, bodyTop);
        result.edges.push(makeEdge("loopBack", [[0, bodyTop + body.height], [0, backY], [backX, backY], ...backEnd],
                                   rules, body.exit, above ? null : header.id));
        result.edges.push(makeEdge("loopExit", [[half, headerMidY], [exitX, headerMidY], [exitX, exitY], [0, exitY]],
                                   rules, header.id, null));

        if (kindRule.edgeLabels)
        {
            result.labels.push({ x: gap, y: headerBot + gap + rules.edges.labelFontSize, text: rules.edges.yesLabel,
                                 anchor: "start", block: header.id });
            result.labels.push({ x: half + gap, y: headerMidY - gap, text: rules.edges.noLabel,
                                 anchor: "start", block: header.id });
        }

        result.left   = -backX;
        result.right  = exitX;
        result.height = exitY;
        result.entry  = above ? null : header.id;
        return result;
    }

    const LAYOUTS = {
        simple: layoutSimple,
        branch: layoutBranch,
        loop:   layoutLoop
    };

    // ----- функция целиком -----

    function terminatorRegion(id, fn, line, endLine, rules, edits)
    {
        return blockRegion(makeBlock({
            id, kind: "terminator", shape: rules.terminators.shape,
            text: FlowLabels.terminatorText(fn, id, rules), line, endLine
        }, rules, edits));
    }

    function layoutFunction(fn, rules, edits)
    {
        const used    = edits ?? {};
        const endLine = fn.return_line ?? fn.end_line ?? null;
        const start   = terminatorRegion("start", fn, fn.line, fn.line, rules, used);
        const end     = terminatorRegion("end", fn, endLine, fn.end_line ?? endLine, rules, used);
        const chart   = stackRegions([start, ...layoutNodes(fn.body, "body", rules, used), end], rules);
        const margin  = rules.sizes.chartMargin;
        const drawing = emptyRegion();

        placeRegion(drawing, chart, margin + chart.left, margin);
        return {
            width:  chart.left + chart.right + 2 * margin,
            height: chart.height + 2 * margin,
            blocks: drawing.blocks,
            edges:  drawing.edges,
            labels: drawing.labels,
            dots:   drawing.dots
        };
    }

    globalThis.FlowLayout = { layoutFunction, layoutNames: Object.keys(LAYOUTS) };
})();
