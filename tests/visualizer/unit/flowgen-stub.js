"use strict";

const fs   = require("node:fs");
const path = require("node:path");

const args = process.argv.slice(2);
const code = fs.readFileSync(path.join(process.cwd(), "input.c"), "utf8");

if (args.join(" ") !== "input.c -o -")
{
    process.stderr.write(`неожиданные аргументы: ${args.join(" ")}\n`);
    process.exitCode = 3;
}
else if (code.includes("BROKEN"))
{
    process.stderr.write("input.c:1: недопустимый символ '@'\n");
    process.exitCode = 2;
}
else
{
    process.stdout.write(fs.readFileSync(path.join(__dirname, "../integration/sum.json"), "utf8"));
    process.stderr.write("input.c:13: ошибка в функции find: конструкция 'do-while' пока не поддерживается\n"
                         + "input.c: схем построено: 1 из 2, предупреждений: 0 → stdout\n");
    process.exitCode = 1;
}
