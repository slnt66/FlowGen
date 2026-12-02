"use strict";

(function ()
{
    // ----- Ручные сдвиги блоков -----

    function offsetTable(blocks, offsets)
    {
        const table = new Map();

        blocks.forEach(b =>
        {
            const offset = Object.hasOwn(offsets, b.id) ? offsets[b.id] : {};
            const dx     = Number.isFinite(offset.dx) ? offset.dx : 0;
            const dy     = Number.isFinite(offset.dy) ? offset.dy : 0;

            if (dx !== 0 || dy !== 0)
                table.set(b.id, [dx, dy]);
        });
        return table;
    }

    function shiftOf(table, id)
    {
        return id !== null && table.has(id) ? table.get(id) : [0, 0];
    }

    function samePoint(p, q)
    {
        return p[0] === q[0] && p[1] === q[1];
    }

    // После сдвига превращаем наклонный отрезок в ступеньку
    function straighten(a, b, wasVertical)
    {
        let points = [b];

        if (wasVertical && a[0] !== b[0])
        {
            const midY = (a[1] + b[1]) / 2;

            points = [[a[0], midY], [b[0], midY], b];
        }
        else if (!wasVertical && a[1] !== b[1])
        {
            const midX = (a[0] + b[0]) / 2;

            points = [[midX, a[1]], [midX, b[1]], b];
        }
        return points;
    }

    function moveEdge(edge, table)
    {
        const [fx, fy] = shiftOf(table, edge.from);
        const [tx, ty] = shiftOf(table, edge.to);
        const original = edge.points;
        const last     = original.length - 1;
        let   result   = edge;

        if (fx !== 0 || fy !== 0 || tx !== 0 || ty !== 0)
        {
            const moved = original.map((p, i) =>
            {
                let point = p;

                if (i === 0)
                    point = [p[0] + fx, p[1] + fy];
                else if (i === last)
                    point = [p[0] + tx, p[1] + ty];
                return point;
            });
            const points = [moved[0]];

            for (let i = 0; i < last; i++)
                points.push(...straighten(moved[i], moved[i + 1], original[i][0] === original[i + 1][0]));
            result = { ...edge, points: points.filter((p, i) => i === 0 || !samePoint(p, points[i - 1])) };
        }
        return result;
    }

    function moveBlock(block, table)
    {
        const [dx, dy] = shiftOf(table, block.id);
        let   result   = block;

        if (dx !== 0 || dy !== 0)
        {
            result = { ...block, x: block.x + dx, y: block.y + dy, edited: true,
                       lines: block.lines.map(l => ({ ...l, x: l.x + dx, y: l.y + dy })) };
        }
        return result;
    }

    function bounds(drawing, rules)
    {
        const size = rules.edges.labelFontSize;
        const xs = [];
        const ys = [];

        drawing.blocks.forEach(b =>
        {
            xs.push(b.x, b.x + b.width);
            ys.push(b.y, b.y + b.height);
        });
        drawing.edges.forEach(e => e.points.forEach(([x, y]) =>
        {
            xs.push(x);
            ys.push(y);
        }));
        drawing.labels.forEach(l =>
        {
            const width = Array.from(l.text).length * size * rules.text.charWidth;
            let   left  = l.x;

            if (l.anchor === "end")
                left = l.x - width;
            else if (l.anchor === "middle")
                left = l.x - width / 2;
            xs.push(left, left + width);
            ys.push(l.y - size, l.y);
        });
        return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }

    function translate(drawing, dx, dy, width, height)
    {
        return {
            width,
            height,
            blocks: drawing.blocks.map(b => ({ ...b, x: b.x + dx, y: b.y + dy,
                                               lines: b.lines.map(l => ({ ...l, x: l.x + dx, y: l.y + dy })) })),
            edges:  drawing.edges.map(e => ({ ...e, points: e.points.map(([x, y]) => [x + dx, y + dy]) })),
            labels: drawing.labels.map(l => ({ ...l, x: l.x + dx, y: l.y + dy })),
            dots:   drawing.dots.map(d => ({ x: d.x + dx, y: d.y + dy }))
        };
    }

    // После сдвигов пересчитываем границы всей схемы
    function applyOffsets(drawing, offsets, rules)
    {
        const table  = offsetTable(drawing.blocks, offsets ?? {});
        let   result = drawing;

        if (table.size > 0)
        {
            const margin = rules.sizes.chartMargin;
            const moved  = {
                blocks: drawing.blocks.map(b => moveBlock(b, table)),
                edges:  drawing.edges.map(e => moveEdge(e, table)),
                labels: drawing.labels.map(l =>
                {
                    const [dx, dy] = shiftOf(table, l.block);

                    return { ...l, x: l.x + dx, y: l.y + dy };
                }),
                dots:   drawing.dots
            };
            const box    = bounds(moved, rules);
            const shiftX = Math.max(0, margin - box.minX);
            const shiftY = Math.max(0, margin - box.minY);
            const width  = Math.max(drawing.width + shiftX, box.maxX + shiftX + margin);
            const height = Math.max(drawing.height + shiftY, box.maxY + shiftY + margin);

            result = translate(moved, shiftX, shiftY, width, height);
        }
        return result;
    }

    globalThis.FlowAdjust = { applyOffsets };
})();
