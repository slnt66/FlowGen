"use strict";

(function ()
{
    const ARROW_HALF_WIDTH = 0.4;

    const OUTLINES = {
        terminator:  (b) => [rect(b, b.height / 2)],
        process:     (b) => [rect(b, 0)],
        predefined:  (b, rule) => [
            rect(b, 0),
            { type: "line", from: [b.x + rule.stripe, b.y], to: [b.x + rule.stripe, b.y + b.height] },
            { type: "line", from: [b.x + b.width - rule.stripe, b.y], to: [b.x + b.width - rule.stripe, b.y + b.height] }
        ],
        data:        (b, rule) => [polygon([
            [b.x + rule.slant, b.y], [b.x + b.width, b.y],
            [b.x + b.width - rule.slant, b.y + b.height], [b.x, b.y + b.height]
        ])],
        decision:    (b) => [polygon([
            [b.x + b.width / 2, b.y], [b.x + b.width, b.y + b.height / 2],
            [b.x + b.width / 2, b.y + b.height], [b.x, b.y + b.height / 2]
        ])],
        preparation: (b, rule) => [polygon([
            [b.x + rule.bevel, b.y], [b.x + b.width - rule.bevel, b.y], [b.x + b.width, b.y + b.height / 2],
            [b.x + b.width - rule.bevel, b.y + b.height], [b.x + rule.bevel, b.y + b.height], [b.x, b.y + b.height / 2]
        ])]
    };

    const SHAPE_FIELDS = {
        terminator: [], process: [], predefined: ["stripe"], data: ["slant"], decision: [], preparation: ["bevel"]
    };

    function rect(b, rx)
    {
        return { type: "rect", x: b.x, y: b.y, width: b.width, height: b.height, rx };
    }

    function polygon(points)
    {
        return { type: "polygon", points };
    }

    function labelLines(block)
    {
        return block.lines.filter(line => line.overline).map(({ x, y, overline }) =>
        {
            const top = y + overline.dy;

            return { type: "line", from: [x + overline.left, top], to: [x + overline.right, top] };
        });
    }

    function outline(shape, block, shapeRule)
    {
        if (!Object.hasOwn(OUTLINES, shape))
            throw new Error(`неизвестная фигура «${shape}»`);
        return OUTLINES[shape](block, shapeRule);
    }

    function arrowhead(from, to, size)
    {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const ux     = (to[0] - from[0]) / length;
        const uy     = (to[1] - from[1]) / length;
        const baseX  = to[0] - ux * size;
        const baseY  = to[1] - uy * size;
        const half   = size * ARROW_HALF_WIDTH;

        return polygon([to, [baseX - uy * half, baseY + ux * half], [baseX + uy * half, baseY - ux * half]]);
    }

    globalThis.FlowShapes = { outline, labelLines, arrowhead, knownShapes: SHAPE_FIELDS };
})();
