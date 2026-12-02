"use strict";

(function ()
{
    // Округляем координаты до сотых
    function num(value)
    {
        return String(Math.round(value * 100) / 100);
    }

    function escape(text)
    {
        return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                           .replace(/"/g, "&quot;");
    }

    function attrs(pairs)
    {
        return pairs.map(([name, value]) => ` ${name}="${typeof value === "number" ? num(value) : escape(value)}"`)
                    .join("");
    }

    function pointList(points)
    {
        return points.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
    }

    function primitive(item)
    {
        let text = "";

        if (item.type === "rect")
        {
            text = `<rect${attrs([["x", item.x], ["y", item.y], ["width", item.width], ["height", item.height],
                                  ["rx", item.rx]])}/>`;
        }
        else if (item.type === "line")
        {
            text = `<line${attrs([["x1", item.from[0]], ["y1", item.from[1]], ["x2", item.to[0]], ["y2", item.to[1]]])}/>`;
        }
        else
            text = `<polygon points="${pointList(item.points)}"/>`;
        return text;
    }

    function tooltip(block)
    {
        let where = "";

        if (block.line !== null && block.endLine !== null && block.endLine !== block.line)
            where = ` — строки ${block.line}–${block.endLine}`;
        else if (block.line !== null)
            where = ` — строка ${block.line}`;
        return block.title + where;
    }

    function blockElement(block, rules)
    {
        const fill  = rules.style.blockFill[block.kind] ?? rules.style.blockFill.default;
        const parts = FlowShapes.outline(block.shape, block, rules.shapes[block.shape]).map(primitive);
        const bars  = FlowShapes.labelLines(block).map(primitive);
        const lines = block.lines.map(line =>
            `<text${attrs([["x", line.x], ["y", line.y]])}>${escape(line.text)}</text>`);

        return `<g class="flow-block"${attrs([["data-id", block.id], ["data-kind", block.kind]])}>`
               + `<title>${escape(tooltip(block))}</title>`
               + `<g class="flow-shape"${attrs([["fill", fill], ["stroke", rules.style.stroke],
                                                ["stroke-width", rules.style.strokeWidth]])}>${parts.join("")}</g>`
               + (bars.length > 0
                  ? `<g class="flow-overline"${attrs([["stroke", rules.style.stroke],
                    ["stroke-width", rules.style.strokeWidth]])}>${bars.join("")}</g>`
                  : "")
               + `${lines.join("")}</g>`;
    }

    function edgeElements(edge, rules)
    {
        const line   = `<polyline points="${pointList(edge.points)}"/>`;
        const points = edge.points;
        let   head   = "";

        if (edge.arrow)
        {
            const tip = FlowShapes.arrowhead(points[points.length - 2], points[points.length - 1], rules.edges.arrowSize);

            head = `<polygon class="flow-arrow" points="${pointList(tip.points)}" fill="${escape(rules.style.stroke)}"/>`;
        }
        return line + head;
    }

    function write(drawing, rules)
    {
        const style = rules.style;
        const text  = rules.text;
        const head  = `<svg xmlns="http://www.w3.org/2000/svg"${attrs([
            ["width", drawing.width], ["height", drawing.height],
            ["viewBox", `0 0 ${num(drawing.width)} ${num(drawing.height)}`],
            ["font-family", text.fontFamily], ["font-size", text.fontSize]
        ])}>`;

        return [
            head,
            `<rect class="flow-background"${attrs([["width", drawing.width], ["height", drawing.height],
                                                   ["fill", style.background]])}/>`,
            `<g class="flow-edges"${attrs([["fill", "none"], ["stroke", style.stroke], ["stroke-width", style.strokeWidth]])}>`,
            ...drawing.edges.map(edge => edgeElements(edge, rules)),
            "</g>",
            `<g class="flow-blocks"${attrs([["fill", style.text], ["text-anchor", "middle"],
                                            ["dominant-baseline", "central"]])}>`,
            ...drawing.blocks.map(block => blockElement(block, rules)),
            "</g>",
            `<g class="flow-labels"${attrs([["fill", style.edgeLabel], ["font-size", rules.edges.labelFontSize]])}>`,
            ...drawing.labels.map(label => `<text${attrs([["x", label.x], ["y", label.y],
                                                          ["text-anchor", label.anchor]])}>${escape(label.text)}</text>`),
            "</g>",
            `<g class="flow-dots"${attrs([["fill", style.stroke]])}>`,
            ...drawing.dots.map(dot => `<circle${attrs([["cx", dot.x], ["cy", dot.y], ["r", rules.sizes.junctionRadius]])}/>`),
            "</g>",
            "</svg>",
            ""
        ].join("\n");
    }

    globalThis.FlowSvg = { write };
})();
