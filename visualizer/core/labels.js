"use strict";

(function ()
{
    const FIELD = /\{([^{}]+)\}/g;

    function valueAt(owner, fieldPath)
    {
        return fieldPath.split(".").reduce(
            (value, key) => typeof value === "object" && value !== null && Object.hasOwn(value, key)
                            ? value[key]
                            : undefined,
            owner);
    }

    function printable(value)
    {
        return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
    }

    function fieldsOf(text)
    {
        return Array.from(text.matchAll(FIELD), match => match[1]);
    }

    function applies(variant, owner)
    {
        const text = typeof variant === "string" ? variant : variant.text;
        const when = typeof variant === "string" ? {} : variant.when ?? {};

        return fieldsOf(text).every(name => printable(valueAt(owner, name)))
               && Object.keys(when).every(name => valueAt(owner, name) === when[name]);
    }

    // Берём первый шаблон, для которого подошли поля и условия
    function fill(template, owner, bounds)
    {
        const variants = Array.isArray(template) ? template : [template];
        const chosen   = variants.find(variant => applies(variant, owner));
        let   text     = "";

        if (chosen !== undefined)
        {
            const pattern = typeof chosen === "string" ? chosen : chosen.text;

            let shift = 0;
            text = pattern.replace(FIELD, (match, name, offset) =>
            {
                const value = String(valueAt(owner, name));

                if (bounds && (name === "range.from" || name === "range.to"))
                    bounds[name] = { start: offset + shift, end: offset + shift + value.length };
                shift += value.length - match.length;
                return value;
            });
        }
        return text;
    }

    function trimTail(text, chars)
    {
        const tail = Array.from(text);
        let   end  = tail.length;

        while (end > 0 && (tail[end - 1] === " " || chars.includes(tail[end - 1])))
            end--;
        return tail.slice(0, end).join("");
    }

    function blockText(node, kindRule, bounds)
    {
        const text = fill(kindRule.label, node, bounds);

        return typeof kindRule.trimEnd === "string" ? trimTail(text, kindRule.trimEnd) : text;
    }

    function terminatorText(fn, which, rules)
    {
        const rule     = rules.terminators[which];
        const template = Object.hasOwn(rule.byName, fn.name) ? rule.byName[fn.name] : rule.default;

        return fill(template, fn);
    }

    function lastIndex(chars, from, to, test)
    {
        let i = to;

        while (i >= from && !test(chars[i]))
            i--;
        return i;
    }

    // Ищем последнюю подходящую точку переноса
    function breakPosition(chars, limit, breakAfter)
    {
        const space = lastIndex(chars, 1, limit, ch => ch === " ");
        const after = lastIndex(chars, 0, limit - 1, ch => breakAfter.includes(ch));
        let   cut   = { end: limit, next: limit };

        if (space >= 1 && space > after)
            cut = { end: space, next: space + 1 };
        else if (after >= 0)
            cut = { end: after + 1, next: after + 1 };
        return cut;
    }

    function withoutLeadingSpaces(chars)
    {
        let i = 0;

        while (i < chars.length && chars[i] === " ")
            i++;
        return chars.slice(i);
    }

    function withEllipsis(line, limit, ellipsis)
    {
        const room = Math.max(0, limit - Array.from(ellipsis).length);

        return Array.from(line).slice(0, room).join("").trimEnd() + ellipsis;
    }

    // Длинную подпись переносим и сокращаем до maxLines
    function wrap(text, maxChars, textRule, overline)
    {
        const limit = Math.max(1, Math.floor(maxChars));
        const lines = [];
        const starts = [];
        const normalized = text.replace(/[\r\n\t]/g, " ");
        const leading = normalized.length - normalized.trimStart().length;
        let   rest = Array.from(normalized.trim());
        let   start = 0;

        while (rest.length > limit)
        {
            const position = breakPosition(rest, limit, textRule.breakAfter);

            starts.push(start);
            lines.push(rest.slice(0, position.end).join("").trimEnd());
            const next = withoutLeadingSpaces(rest.slice(position.next));

            start += rest.length - next.length;
            rest = next;
        }
        if (rest.length > 0)
        {
            starts.push(start);
            lines.push(rest.join(""));
        }

        const cut   = lines.length > textRule.maxLines;
        const shown = cut ? lines.slice(0, textRule.maxLines) : lines;

        if (cut)
            shown[shown.length - 1] = withEllipsis(shown[shown.length - 1], limit, textRule.ellipsis);
        const result = { lines: shown, cut };

        if (overline)
        {
            const from = Array.from(text.slice(leading, overline.start)).length;
            const to = Array.from(text.slice(leading, overline.end)).length;

            result.overlines = shown.map((line, i) =>
            {
                const shownText = cut && i === shown.length - 1
                                  ? line.slice(0, line.length - textRule.ellipsis.length) : line;
                const left  = Math.max(0, from - starts[i]);
                const right = Math.min(Array.from(shownText).length, to - starts[i]);

                return right > left ? [left, right] : null;
            });
        }
        return result;
    }

    globalThis.FlowLabels = { blockText, terminatorText, wrap };
})();
