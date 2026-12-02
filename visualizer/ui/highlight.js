"use strict";

(function ()
{
    const KEYWORDS = new Set(["if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue",
                              "return", "goto", "sizeof", "typedef", "struct", "union", "enum", "static", "const",
                              "extern", "register", "volatile", "inline", "restrict"]);
    const TYPES    = new Set(["int", "char", "float", "double", "void", "long", "short", "unsigned", "signed",
                              "bool", "_Bool", "size_t", "FILE"]);

    // Комментарий проверяем раньше деления
    const TOKEN = new RegExp([
        "(\\/\\*[\\s\\S]*?(?:\\*\\/|$))",
        "(\\/\\/[^\\n]*)",
        "(\"(?:\\\\.|[^\"\\\\\\n])*\"?)",
        "('(?:\\\\.|[^'\\\\\\n])*'?)",
        "(\\b(?:0[xX][\\da-fA-F]+|\\d+(?:\\.\\d*)?(?:[eE][+-]?\\d+)?)[uUlLfF]*)",
        "([A-Za-z_]\\w*)",
        "(#[^\\n]*)",
        "([\\s\\S])"
    ].join("|"), "g");

    // Директива начинается с первого непробельного символа
    function atLineStart(code, index)
    {
        const lineStart = code.lastIndexOf("\n", index - 1) + 1;

        return code.slice(lineStart, index).trim() === "";
    }

    function wordType(code, match)
    {
        const word  = match[6];
        const after = code.slice(match.index + word.length);
        let   type  = "plain";

        if (KEYWORDS.has(word))
            type = "keyword";
        else if (TYPES.has(word))
            type = "type";
        else if (/^\s*\(/.test(after))
            type = "function";
        return type;
    }

    function typeOf(code, match)
    {
        let type = "plain";

        if (match[1] !== undefined || match[2] !== undefined)
            type = "comment";
        else if (match[3] !== undefined || match[4] !== undefined)
            type = "string";
        else if (match[5] !== undefined)
            type = "number";
        else if (match[6] !== undefined)
            type = wordType(code, match);
        else if (match[7] !== undefined)
            type = atLineStart(code, match.index) ? "preproc" : "plain";
        return type;
    }

    function push(list, text, type)
    {
        const last = list[list.length - 1];

        if (last !== undefined && last.type === type)
            last.text += text;
        else if (text !== "")
            list.push({ text, type });
    }

    function lines(code)
    {
        const result = [[]];
        const text   = (code ?? "").replace(/\r\n?/g, "\n");

        Array.from(text.matchAll(TOKEN)).forEach(match =>
        {
            const type = typeOf(text, match);

            match[0].split("\n").forEach((part, i) =>
            {
                if (i > 0)
                    result.push([]);
                push(result[result.length - 1], part, type);
            });
        });
        return result;
    }

    globalThis.FlowHighlight = { lines };
})();
