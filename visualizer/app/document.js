"use strict";

(function ()
{
    const LOCATED = /^.*?:(\d+): (.*)$/;

    function levelOf(text)
    {
        let level = "info";

        if (text.startsWith("ошибка"))
            level = "error";
        else if (text.startsWith("предупреждение"))
            level = "warning";
        return level;
    }

    function noticesFromStderr(stderr)
    {
        return (stderr ?? "").split(/\r?\n/)
                             .map(line => line.trim())
                             .filter(line => line.length > 0)
                             .map(line =>
                             {
                                 const match = LOCATED.exec(line);

                                 return match === null
                                        ? { level: levelOf(line), text: line }
                                        : { level: levelOf(match[2]), text: match[2], line: Number(match[1]) };
                             });
    }

    function fromLoaded(loaded)
    {
        const notices = noticesFromStderr(loaded.stderr);
        const result  = { file: null, notices, problem: loaded.problem ?? null };

        if (result.problem === null)
        {
            const read = FlowIr.read(loaded.jsonText ?? "");

            if (read.problem !== null)
                result.problem = read.problem;
            else
            {
                result.file = {
                    path:        loaded.path ?? null,
                    displayName: loaded.displayName,
                    code:        loaded.code ?? null,
                    jsonText:    loaded.jsonText,
                    ir:          read.doc,
                    stderr:      loaded.stderr ?? "",
                    exitCode:    loaded.exitCode ?? null
                };
            }
        }
        return result;
    }

    // У функции с ошибкой ищем границу по следующей функции
    function functionAtLine(ir, line)
    {
        const list = ir.functions;

        return list.findIndex((entry, i) =>
        {
            const later = list.slice(i + 1).find(e => e.line !== null);
            const next  = later !== undefined ? later.line : Infinity;
            const end   = entry.fn !== null && Number.isInteger(entry.fn.end_line) ? entry.fn.end_line : next - 1;

            return entry.line !== null && entry.line <= line && line <= end;
        });
    }

    globalThis.FlowDocument = { fromLoaded, noticesFromStderr, functionAtLine };
})();
