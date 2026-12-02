"use strict";

(function ()
{
    const FORMAT_NAME     = "flowchart-ir";
    const VERSION_MAX     = 2;

    const TYPES = {
        string:       { test: v => typeof v === "string", what: "строкой" },
        stringOrNull: { test: v => typeof v === "string" || v === null, what: "строкой или null" },
        line:         { test: v => Number.isInteger(v) && v >= 1, what: "номером строки (целым числом ≥ 1)" },
        status:       { test: v => v === "ok" || v === "error", what: "\"ok\" или \"error\"" },
        nodes:        { test: Array.isArray, what: "массивом" },
        range:        { test: isRange, what: "объектом { var, from, to, step } из строк" },
        error:        { test: isErrorInfo, what: "объектом { line, message }" }
    };

    const NODE_FIELDS = {
        process: { text: "string" },
        decl:    { text: "string" },
        call:    { text: "string" },
        io:      { text: "string" },
        if:      { cond: "string", then: "nodes", else: "nodes" },
        while:   { cond: "string", body: "nodes" },
        for:     { init: "string", cond: "string", step: "string", body: "nodes" }
    };

    const NODE_OPTIONAL     = { end_line: "line", label: "string" };
    const FOR_OPTIONAL      = { ...NODE_OPTIONAL, range: "range" };
    const FUNCTION_FIELDS   = { name: "string", signature: "string", line: "line", status: "status" };
    const OK_FIELDS         = { return: "stringOrNull", body: "nodes" };
    const OK_OPTIONAL       = { end_line: "line", return_line: "line", start_label: "string",
                                return_label: "string" };
    const ERROR_FIELDS      = { error: "error" };

    function isObject(value)
    {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    function isRange(value)
    {
        return isObject(value) && ["var", "from", "to", "step"].every(key => typeof value[key] === "string");
    }

    function isErrorInfo(value)
    {
        return isObject(value) && Number.isInteger(value.line) && value.line >= 0
               && typeof value.message === "string";
    }

    function firstProblem(items, check)
    {
        let problem = null;
        let i       = 0;

        while (i < items.length && problem === null)
        {
            problem = check(items[i], i);
            i++;
        }
        return problem;
    }

    function fieldsProblem(owner, fields, required)
    {
        return firstProblem(Object.keys(fields), key =>
        {
            const type    = TYPES[fields[key]];
            let   problem = null;

            if (!(key in owner))
            {
                if (required) problem = `нет поля ${key}`;
            }
            else if (!type.test(owner[key]))
                problem = `поле ${key} должно быть ${type.what}`;
            return problem;
        });
    }

    function childrenProblem(owner, fields)
    {
        const lists = Object.keys(fields).filter(key => fields[key] === "nodes");

        return firstProblem(lists, key => firstProblem(owner[key], nodeProblem));
    }

    function describeNode(node)
    {
        const kind = typeof node.kind === "string" ? `узел «${node.kind}»` : "узел";
        const line = TYPES.line.test(node.line) ? ` в строке ${node.line}` : "";

        return kind + line;
    }

    // У неизвестного узла проверяем только вид и строку
    function nodeProblem(node)
    {
        if (!isObject(node))
            return `элемент тела должен быть объектом (сейчас ${JSON.stringify(node)})`;

        const known    = typeof node.kind === "string" && Object.hasOwn(NODE_FIELDS, node.kind);
        const required = known ? NODE_FIELDS[node.kind] : {};
        let   optional = {};

        if (known)
            optional = node.kind === "for" ? FOR_OPTIONAL : NODE_OPTIONAL;

        const own      = fieldsProblem(node, { kind: "string", line: "line" }, true)
                         ?? fieldsProblem(node, required, true)
                         ?? fieldsProblem(node, optional, false);

        return own !== null ? `${describeNode(node)}: ${own}` : childrenProblem(node, required);
    }

    function functionProblem(fn)
    {
        if (!isObject(fn))
            return `описание функции должно быть объектом (сейчас ${JSON.stringify(fn)})`;

        let problem = fieldsProblem(fn, FUNCTION_FIELDS, true);

        if (problem === null && fn.status === "ok")
        {
            problem = fieldsProblem(fn, OK_FIELDS, true)
                      ?? fieldsProblem(fn, OK_OPTIONAL, false)
                      ?? childrenProblem(fn, OK_FIELDS);
        }
        else if (problem === null)
            problem = fieldsProblem(fn, ERROR_FIELDS, true);
        return problem;
    }

    function functionEntry(fn, index)
    {
        const problem = functionProblem(fn);
        const named   = isObject(fn) && typeof fn.name === "string" && fn.name.length > 0;

        return {
            index,
            name:    named ? fn.name : `функция №${index + 1}`,
            line:    isObject(fn) && TYPES.line.test(fn.line) ? fn.line : null,
            state:   problem !== null ? "broken" : fn.status,
            fn:      problem !== null ? null : fn,
            problem
        };
    }

    const FILE_CHECKS = [
        data => isObject(data) ? null : "файл не описывает схемы: ожидается объект JSON",
        data => data.format === FORMAT_NAME ? null : `это не файл flowgen: поле format должно быть "${FORMAT_NAME}"`,
        data => Number.isInteger(data.version) && data.version >= 1 ? null
                : `неизвестная версия формата: ${JSON.stringify(data.version)}`,
        data => data.version <= VERSION_MAX ? null
                : `файл создан более новой версией flowgen (формат ${data.version}), обновите программу`,
        data => typeof data.source === "string" ? null : "нет поля source (имя исходного файла)",
        data => Array.isArray(data.functions) ? null : "нет списка функций (поле functions)"
    ];

    function parseJson(text)
    {
        const result = { data: null, problem: null };

        try
        {
            result.data = JSON.parse(text);
        }
        catch (error)
        {
            result.problem = "файл не является JSON: повреждён или это не результат flowgen";
        }
        return result;
    }

    function deepFreeze(value)
    {
        if (typeof value === "object" && value !== null)
        {
            Object.values(value).forEach(deepFreeze);
            Object.freeze(value);
        }
        return value;
    }

    // Ошибка в одной функции не мешает разобрать остальные
    function read(text)
    {
        const parsed  = parseJson(text);
        const problem = parsed.problem ?? firstProblem(FILE_CHECKS, check => check(parsed.data));
        let   doc     = null;

        if (problem === null)
        {
            doc = deepFreeze({
                version:   parsed.data.version,
                source:    parsed.data.source,
                functions: parsed.data.functions.map(functionEntry)
            });
        }
        return { doc, problem };
    }

    globalThis.FlowIr = { read };
})();
