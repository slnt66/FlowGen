"use strict";

(function ()
{
    const SECTIONS      = ["nodeKinds", "unknownKind", "terminators", "shapes", "sizes", "text", "edges", "style"];
    const SHAPE_SIZES   = ["width", "minHeight", "textWidth", "textHeightFactor"];
    const SIZE_KEYS     = ["verticalGap", "branchGap", "branchArm", "loopMargin", "loopEntryGap", "loopTail",
                           "edgeLabelSpace", "chartMargin", "junctionRadius"];
    const TEXT_SIZES    = ["fontSize", "charWidth", "lineHeight"];
    const EDGE_ROLES    = ["flow", "branch", "merge", "loopBack", "loopExit"];
    const STYLE_COLORS  = ["background", "stroke", "text", "edgeLabel"];
    const BACK_ENTRIES  = ["aboveHeader", "headerLeft"];
    const YES_SIDES     = ["left", "right"];

    const isObject      = v => typeof v === "object" && v !== null && !Array.isArray(v);
    const isPositive    = v => typeof v === "number" && Number.isFinite(v) && v > 0;
    const isNonNegative = v => typeof v === "number" && Number.isFinite(v) && v >= 0;
    const isText        = v => typeof v === "string" && v.length > 0;
    const isString      = v => typeof v === "string";
    const isFlag        = v => typeof v === "boolean";
    const isColor       = v => typeof v === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);
    const oneOf         = list => v => list.includes(v);

    function shown(value)
    {
        return value === undefined ? "нет поля" : "сейчас " + JSON.stringify(value);
    }

    function field(owner, key, path, test, what, out)
    {
        if (!test(owner[key]))
            out.push(`${path}.${key}: нужно ${what} (${shown(owner[key])})`);
    }

    function checkBraces(path, text, out)
    {
        const rest = text.replace(/\{[^{}]+\}/g, "");

        if (rest.includes("{") || rest.includes("}"))
            out.push(`${path}: непарные фигурные скобки или пустое поле {} в «${text}»`);
    }

    function checkVariant(path, variant, out)
    {
        if (isString(variant))
            checkBraces(path, variant, out);
        else if (isObject(variant) && isString(variant.text))
        {
            checkBraces(path, variant.text, out);
            if ("when" in variant && !(isObject(variant.when) && Object.values(variant.when).every(isString)))
                out.push(`${path}.when: нужен объект «поле: строка»`);
        }
        else
            out.push(`${path}: нужна строка или { when, text } (${shown(variant)})`);
    }

    function checkTemplate(path, template, out)
    {
        if (isString(template))
            checkBraces(path, template, out);
        else if (Array.isArray(template) && template.length > 0)
            template.forEach((variant, i) => checkVariant(`${path}[${i}]`, variant, out));
        else
            out.push(`${path}: нужна строка или непустой список вариантов (${shown(template)})`);
    }

    function checkShapeName(path, name, rules, known, out)
    {
        if (!isText(name))
            out.push(`${path}.shape: нужно имя фигуры (${shown(name)})`);
        else
        {
            if (!(name in known.shapes))
                out.push(`${path}.shape: фигура «${name}» неизвестна программе`);
            if (isObject(rules.shapes) && !(name in rules.shapes))
                out.push(`${path}.shape: фигуры «${name}» нет в разделе shapes`);
        }
    }

    function checkKind(path, rule, rules, known, out)
    {
        if (!isObject(rule))
        {
            out.push(`${path}: нужен объект (${shown(rule)})`);
            return;
        }
        checkShapeName(path, rule.shape, rules, known, out);
        field(rule, "layout", path, oneOf(known.layouts), `одно из: ${known.layouts.join(", ")}`, out);
        checkTemplate(path + ".label", rule.label, out);
        field(rule, "visible", path, isFlag, "true или false", out);
        if ("trimEnd" in rule)
            field(rule, "trimEnd", path, isString, "строка из символов, убираемых с конца подписи", out);

        if (rule.layout === "branch")
        {
            field(rule, "yesBranch", path, isText, "имя поля ветки «да»", out);
            field(rule, "noBranch", path, isText, "имя поля ветки «нет»", out);
        }
        else if (rule.layout === "loop")
        {
            field(rule, "body", path, isText, "имя поля тела цикла", out);
            field(rule, "backEntry", path, oneOf(BACK_ENTRIES), `одно из: ${BACK_ENTRIES.join(", ")}`, out);
            field(rule, "edgeLabels", path, isFlag, "true или false", out);
        }
    }

    function checkNodeKinds(rules, known, out)
    {
        Object.keys(rules.nodeKinds).forEach(name =>
            checkKind("nodeKinds." + name, rules.nodeKinds[name], rules, known, out));
    }

    function checkUnknownKind(rules, known, out)
    {
        checkKind("unknownKind", rules.unknownKind, rules, known, out);
        if (rules.unknownKind.layout !== "simple" && known.layouts.includes(rules.unknownKind.layout))
            out.push(`unknownKind.layout: неизвестный вид показывается только простым блоком (simple)`);
    }

    function checkTerminator(path, rule, out)
    {
        if (!isObject(rule))
            out.push(`${path}: нужен объект { byName, default } (${shown(rule)})`);
        else
        {
            checkTemplate(path + ".default", rule.default, out);
            if (!("byName" in rule))
                out.push(`${path}.byName: нужен объект «имя функции: шаблон» (нет поля)`);
            else if (!isObject(rule.byName))
                out.push(`${path}.byName: нужен объект «имя функции: шаблон» (${shown(rule.byName)})`);
            else
                Object.keys(rule.byName).forEach(name =>
                    checkTemplate(`${path}.byName.${name}`, rule.byName[name], out));
        }
    }

    function checkTerminators(rules, known, out)
    {
        checkShapeName("terminators", rules.terminators.shape, rules, known, out);
        checkTerminator("terminators.start", rules.terminators.start, out);
        checkTerminator("terminators.end", rules.terminators.end, out);
    }

    function checkShape(name, shape, known, out)
    {
        const path = "shapes." + name;

        if (!isObject(shape))
            out.push(`${path}: нужен объект (${shown(shape)})`);
        else
        {
            SHAPE_SIZES.forEach(key => field(shape, key, path, isPositive, "положительное число", out));
            field(shape, "paddingY", path, isNonNegative, "число ≥ 0", out);
            if (name in known.shapes)
                known.shapes[name].forEach(key => field(shape, key, path, isNonNegative, "число ≥ 0", out));
            if (isPositive(shape.width) && isPositive(shape.textWidth) && shape.textWidth > shape.width)
                out.push(`${path}: textWidth (${shape.textWidth}) больше width (${shape.width})`);
        }
    }

    function checkShapes(rules, known, out)
    {
        Object.keys(rules.shapes).forEach(name => checkShape(name, rules.shapes[name], known, out));
    }

    function checkSizes(rules, known, out)
    {
        SIZE_KEYS.forEach(key => field(rules.sizes, key, "sizes", isNonNegative, "число ≥ 0", out));
    }

    function checkText(rules, known, out)
    {
        const text = rules.text;

        field(text, "fontFamily", "text", isText, "непустая строка", out);
        TEXT_SIZES.forEach(key => field(text, key, "text", isPositive, "положительное число", out));
        field(text, "maxLines", "text", v => Number.isInteger(v) && v >= 1, "целое число ≥ 1", out);
        field(text, "ellipsis", "text", isString, "строка", out);
        field(text, "breakAfter", "text", isString, "строка из символов переноса", out);
    }

    function checkEdges(rules, known, out)
    {
        const edges = rules.edges;

        field(edges, "yesLabel", "edges", isString, "строка", out);
        field(edges, "noLabel", "edges", isString, "строка", out);
        field(edges, "yesSide", "edges", oneOf(YES_SIDES), `одно из: ${YES_SIDES.join(", ")}`, out);
        field(edges, "labelFontSize", "edges", isPositive, "положительное число", out);
        field(edges, "labelGap", "edges", isNonNegative, "число ≥ 0", out);
        field(edges, "arrowSize", "edges", isPositive, "положительное число", out);
        field(edges, "showJunction", "edges", isFlag, "true или false", out);
        if (!isObject(edges.arrowAtEnd))
            out.push(`edges.arrowAtEnd: нужен объект «роль линии: true или false» (${shown(edges.arrowAtEnd)})`);
        else
            EDGE_ROLES.forEach(role => field(edges.arrowAtEnd, role, "edges.arrowAtEnd", isFlag, "true или false", out));
    }

    function checkStyle(rules, known, out)
    {
        const style = rules.style;

        STYLE_COLORS.forEach(key => field(style, key, "style", isColor, "цвет вида #rrggbb", out));
        field(style, "strokeWidth", "style", isPositive, "положительное число", out);
        if (!isObject(style.blockFill))
            out.push(`style.blockFill: нужен объект «вид: цвет» (${shown(style.blockFill)})`);
        else
        {
            field(style.blockFill, "default", "style.blockFill", isColor, "цвет вида #rrggbb", out);
            Object.keys(style.blockFill).filter(key => key !== "default").forEach(key =>
                field(style.blockFill, key, "style.blockFill", isColor, "цвет вида #rrggbb", out));
        }
    }

    const SECTION_CHECKS = {
        nodeKinds: checkNodeKinds, unknownKind: checkUnknownKind, terminators: checkTerminators,
        shapes: checkShapes, sizes: checkSizes, text: checkText, edges: checkEdges, style: checkStyle
    };

    function check(rules, known)
    {
        const problems = [];

        if (!isObject(rules))
            return [`правила: нужен объект (${shown(rules)})`];

        SECTIONS.forEach(name =>
        {
            if (isObject(rules[name]))
                SECTION_CHECKS[name](rules, known, problems);
            else
                problems.push(`${name}: нет раздела (${shown(rules[name])})`);
        });
        return problems;
    }

    globalThis.FlowRulesCheck = { check };
})();
