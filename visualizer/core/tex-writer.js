"use strict";

(function ()
{
    const PT_PER_PX = 0.75;

    const SPECIAL = {
        "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "#": "\\#",
        "%": "\\%", "_": "\\_", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}"
    };

    const COMMANDS = { "≠": "$\\neq$", "≤": "$\\leq$", "≥": "$\\geq$", "…": "\\ldots{}" };

    // Пустая группа мешает TeX склеить соседние знаки
    const NO_LIGATURE = "<>-,'`!?\"";

    const GENERIC_FONTS = ["monospace", "sans-serif", "serif"];
    const FALLBACK_FONT = "DejaVu Sans Mono";

    function num(value)
    {
        return String(Math.round(value * 100) / 100);
    }

    function pt(px)
    {
        return `${num(px * PT_PER_PX)}pt`;
    }

    function typesettable(ch)
    {
        const code = ch.codePointAt(0);

        return (code >= 0x20 && code < 0x7F) || (code >= 0x0400 && code <= 0x045F) || "«»—–№".includes(ch);
    }

    function escapeChar(ch)
    {
        let text = ch;

        if (Object.hasOwn(SPECIAL, ch))
            text = SPECIAL[ch];
        else if (Object.hasOwn(COMMANDS, ch))
            text = COMMANDS[ch];
        else if (!typesettable(ch))
            text = "?";
        else if (NO_LIGATURE.includes(ch))
            text = ch + "{}";
        else if (ch === " ")
            text = "\\ ";
        return text;
    }

    function escapeText(text)
    {
        return Array.from(text).map(escapeChar).join("");
    }

    function colorName(colors, value)
    {
        const hex = value.length === 4
                    ? Array.from(value.slice(1), d => d + d).join("").toUpperCase()
                    : value.slice(1).toUpperCase();

        if (!colors.has(hex))
            colors.set(hex, `flow${colors.size}`);
        return colors.get(hex);
    }

    function pointList(points)
    {
        return points.map(([x, y]) => `(${num(x)},${num(y)})`).join(" -- ");
    }

    function primitivePath(item)
    {
        let path = "";

        if (item.type === "rect")
        {
            // Чуть уменьшаем радиус, чтобы TikZ не сломал скругление
            const corners = item.rx > 0 ? `[rounded corners=${pt(Math.max(0, item.rx - 0.01))}] ` : "";

            path = `${corners}(${num(item.x)},${num(item.y)}) rectangle (${num(item.x + item.width)},${num(item.y + item.height)})`;
        }
        else if (item.type === "line")
            path = pointList([item.from, item.to]);
        else
            path = `${pointList(item.points)} -- cycle`;
        return path;
    }

    function blockCommands(block, rules, colors)
    {
        const fill  = colorName(colors, rules.style.blockFill[block.kind] ?? rules.style.blockFill.default);
        const line  = colorName(colors, rules.style.stroke);
        const text  = colorName(colors, rules.style.text);
        const parts = FlowShapes.outline(block.shape, block, rules.shapes[block.shape]).concat(FlowShapes.labelLines(block));
        const cmds  = parts.map(item => item.type === "line"
                                        ? `  \\draw[draw=${line}] ${primitivePath(item)};`
                                        : `  \\filldraw[fill=${fill}, draw=${line}] ${primitivePath(item)};`);

        block.lines.forEach(l =>
            cmds.push(`  \\node[flowcode, text=${text}] at (${num(l.x)},${num(l.y)}) {${escapeText(l.text)}};`));
        return cmds;
    }

    const LABEL_ANCHORS = { start: "base west", end: "base east", middle: "base" };

    function pictureFor(chart, rules, colors)
    {
        const drawing = chart.drawing;
        const line    = colorName(colors, rules.style.stroke);
        const label   = colorName(colors, rules.style.edgeLabel);
        const back    = colorName(colors, rules.style.background);
        const cmds    = [`% ${chart.name.replace(/[\r\n]+/g, " ")}`, "\\begin{tikzpicture}[flow]",
                         `  \\fill[${back}] (0,0) rectangle (${num(drawing.width)},${num(drawing.height)});`];

        drawing.edges.forEach(edge =>
        {
            const points = edge.points;

            cmds.push(`  \\draw[draw=${line}] ${pointList(points)};`);
            if (edge.arrow)
            {
                const tip = FlowShapes.arrowhead(points[points.length - 2], points[points.length - 1],
                                                 rules.edges.arrowSize);

                cmds.push(`  \\filldraw[fill=${line}, draw=${line}] ${primitivePath(tip)};`);
            }
        });
        drawing.blocks.forEach(block => cmds.push(...blockCommands(block, rules, colors)));
        drawing.dots.forEach(dot =>
            cmds.push(`  \\fill[${line}] (${num(dot.x)},${num(dot.y)}) circle[radius=${pt(rules.sizes.junctionRadius)}];`));
        drawing.labels.forEach(l =>
            cmds.push(`  \\node[flowlabel, text=${label}, anchor=${LABEL_ANCHORS[l.anchor]}] `
                      + `at (${num(l.x)},${num(l.y)}) {${escapeText(l.text)}};`));
        cmds.push("\\end{tikzpicture}");
        return cmds.join("\n");
    }

    function monoFontChoice(fontFamily)
    {
        const names = fontFamily.split(",")
                                .map(name => name.trim().replace(/^['"]|['"]$/g, ""))
                                .filter(name => name.length > 0 && !GENERIC_FONTS.includes(name));
        const chain = [...names, FALLBACK_FONT].filter((name, i, all) => all.indexOf(name) === i);

        return chain.reduceRight((rest, name) => `\\IfFontExistsTF{${name}}{\\setmonofont{${name}}}{${rest}}`, "");
    }

    function fontSize(px)
    {
        return `\\fontsize{${num(px * PT_PER_PX)}}{${num(px * PT_PER_PX * 1.2)}}\\selectfont`;
    }

    function document(charts, rules)
    {
        const colors   = new Map();
        const pictures = charts.map(chart => pictureFor(chart, rules, colors));
        const defs     = Array.from(colors, ([hex, name]) => `\\definecolor{${name}}{HTML}{${hex}}`);

        return [
            "% Блок-схемы flowgen. Сборка: pdflatex, xelatex или lualatex; каждая схема — отдельная страница.",
            "\\documentclass[tikz, border=0pt]{standalone}",
            "\\usepackage{iftex}",
            "\\ifPDFTeX",
            "  \\usepackage[T2A]{fontenc}",
            "  \\usepackage[utf8]{inputenc}",
            "\\else",
            "  \\usepackage{fontspec}",
            `  ${monoFontChoice(rules.text.fontFamily)}`,
            "\\fi",
            "\\usepackage{upquote}",
            ...defs,
            "\\tikzset{",
            `  flow/.style={x=${PT_PER_PX}pt, y=-${PT_PER_PX}pt, line width=${pt(rules.style.strokeWidth)}, line join=miter},`,
            `  flowcode/.style={font=\\ttfamily${fontSize(rules.text.fontSize)}, inner sep=0pt, anchor=mid},`,
            `  flowlabel/.style={font=\\ttfamily${fontSize(rules.edges.labelFontSize)}, inner sep=0pt}`,
            "}",
            "\\begin{document}",
            pictures.join("\n\n"),
            "\\end{document}",
            ""
        ].join("\n");
    }

    globalThis.FlowTex = { document, escapeText };
})();
