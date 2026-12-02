"use strict";

const fs   = require("node:fs");
const path = require("node:path");

["rules.js", "core/ir-reader.js", "core/labels.js", "core/layout.js", "core/adjust.js",
 "app/code-map.js", "app/document.js", "app/edits.js", "app/history.js", "app/actions.js", "app/session-store.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const IR_DIR  = path.join(__dirname, "../integration");
const SUM_C   = [
    "int sum(int n) {", "    int s = 0;", "    for (int i = 1; i <= n; i++) {", "        if (i % 2 == 0) {",
    "            s += i;", "        }", "    }", "    printf(\"%d\\n\", s);", "    return s;", "}", "",
    "int find(int x) {", "    do { x--; } while (x > 0);", "    return x;", "}"
].join("\n");
const SUM_STDERR = "sum.c:13: ошибка в функции find: конструкция 'do-while' пока не поддерживается\n"
                 + "sum.c: схем построено: 1 из 2, предупреждений: 0 → stdout\n";

function irText(name)
{
    return fs.readFileSync(path.join(IR_DIR, name), "utf8");
}

function sumLoaded(change)
{
    const data = JSON.parse(irText("sum.json"));

    if (change !== undefined) change(data);
    return { path: "C:/work/sum.c", displayName: "sum.c", code: SUM_C, jsonText: JSON.stringify(data, null, 2),
             stderr: SUM_STDERR, exitCode: 1, problem: null };
}

function sumFunction()
{
    return globalThis.FlowIr.read(irText("sum.json")).doc.functions[0].fn;
}

module.exports = { irText, sumLoaded, sumFunction, SUM_C, SUM_STDERR };
