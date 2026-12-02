"use strict";

const fs   = require("node:fs");
const path = require("node:path");

const MODULES = ["rules.js", "core/rules-check.js", "core/ir-reader.js", "core/labels.js", "core/layout.js",
                 "core/shapes.js", "core/svg-writer.js", "core/tex-writer.js"];

const USAGE = [
    "Использование: node flowsvg.js <файл.json> [--svg] [--tex] [-o <каталог>]",
    "  --svg  схема каждой функции — в файл <файл>-<функция>.svg (по умолчанию)",
    "  --tex  все схемы файла — в документ LaTeX <файл>.tex, по странице на схему",
    "  Файлы пишутся рядом с JSON или в указанный каталог."
].join("\n");

const EXIT_OK = 0, EXIT_PARTIAL = 1, EXIT_FILE = 2, EXIT_ARGS = 3;

function loadModules()
{
    MODULES.forEach(name => require(path.join(__dirname, "..", name)));
}

function parseArgs(args)
{
    const result = { input: null, outDir: null, svg: false, tex: false, help: false, problem: null };
    let   i      = 0;

    while (i < args.length && result.problem === null)
    {
        const arg = args[i];

        if (arg === "-h" || arg === "--help")
            result.help = true;
        else if (arg === "--svg")
            result.svg = true;
        else if (arg === "--tex")
            result.tex = true;
        else if (arg === "-o")
        {
            if (i + 1 < args.length)
                result.outDir = args[i + 1];
            else
                result.problem = "после -o нужен каталог";
            i++;
        }
        else if (arg.startsWith("-"))
            result.problem = `неизвестный параметр ${arg}`;
        else if (result.input === null)
            result.input = arg;
        else
            result.problem = "указано больше одного файла";
        i++;
    }
    if (result.problem === null && !result.help && result.input === null)
        result.problem = "не указан файл JSON";
    if (!result.svg && !result.tex)
        result.svg = true;
    return result;
}

function rulesProblems(rules)
{
    return FlowRulesCheck.check(rules, { layouts: FlowLayout.layoutNames, shapes: FlowShapes.knownShapes });
}

function readDocument(file)
{
    let result = { doc: null, problem: null };

    try
    {
        result = FlowIr.read(fs.readFileSync(file, "utf8"));
    }
    catch (error)
    {
        result.problem = `не удалось прочитать файл (${error.code ?? error.message})`;
    }
    return result;
}

function functionProblem(entry)
{
    let problem = null;

    if (entry.state === "error")
        problem = `ошибка разбора в строке ${entry.fn.error.line}: ${entry.fn.error.message}`;
    else if (entry.state === "broken")
        problem = `файл повреждён: ${entry.problem}`;
    return problem;
}

function drawFunction(entry, rules)
{
    const result = { drawing: null, problem: functionProblem(entry) };

    if (result.problem === null)
    {
        try
        {
            result.drawing = FlowLayout.layoutFunction(entry.fn, rules, {});
        }
        catch (error)
        {
            result.problem = `ошибка визуализатора: ${error.message}`;
        }
    }
    return result;
}

function chartsOf(doc, rules, label)
{
    const charts = [];

    doc.functions.forEach(entry =>
    {
        const chart = drawFunction(entry, rules);

        if (chart.problem !== null)
            console.error(`${label}: ${entry.name}: схема не построена — ${chart.problem}`);
        else
            charts.push({ name: entry.name, drawing: chart.drawing });
    });
    return charts;
}

function writeCharts(options, doc, rules)
{
    const label  = path.basename(options.input);
    const base   = path.basename(options.input).replace(/\.json$/i, "");
    const outDir = options.outDir ?? path.dirname(options.input);
    const charts = chartsOf(doc, rules, label);
    let   code   = charts.length < doc.functions.length ? EXIT_PARTIAL : EXIT_OK;

    try
    {
        fs.mkdirSync(outDir, { recursive: true });
        if (options.svg)
            charts.forEach(chart =>
                fs.writeFileSync(path.join(outDir, `${base}-${chart.name}.svg`), FlowSvg.write(chart.drawing, rules)));
        if (options.tex && charts.length > 0)
            fs.writeFileSync(path.join(outDir, `${base}.tex`), FlowTex.document(charts, rules));
        if (options.tex && charts.length === 0)
            console.error(`${label}: нет ни одной схемы — документ LaTeX не записан`);
        console.error(`${label}: схем записано: ${charts.length} из ${doc.functions.length} → ${outDir}`);
    }
    catch (error)
    {
        console.error(`${label}: ошибка записи (${error.code ?? error.message})`);
        code = EXIT_FILE;
    }
    return code;
}

function main(args)
{
    const options = parseArgs(args);
    let   code    = EXIT_OK;

    if (options.problem !== null)
    {
        console.error(`flowsvg: ${options.problem}\n${USAGE}`);
        code = EXIT_ARGS;
    }
    else if (options.help)
        console.log(USAGE);
    else
    {
        loadModules();

        const rules    = globalThis.FlowRules;
        const problems = rulesProblems(rules);
        const read     = problems.length === 0 ? readDocument(options.input) : null;

        if (problems.length > 0)
        {
            console.error(`flowsvg: ошибка в правилах оформления:\n  ${problems.join("\n  ")}`);
            code = EXIT_FILE;
        }
        else if (read.problem !== null)
        {
            console.error(`${path.basename(options.input)}: ${read.problem}`);
            code = EXIT_FILE;
        }
        else
            code = writeCharts(options, read.doc, rules);
    }
    return code;
}

process.exitCode = main(process.argv.slice(2));
