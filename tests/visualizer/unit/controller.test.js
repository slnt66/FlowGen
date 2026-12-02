"use strict";

const test   = require("node:test");
const assert = require("node:assert");
const path   = require("node:path");
const { sumLoaded } = require("./app-fixtures.js");

["core/rules-check.js", "core/shapes.js", "core/svg-writer.js", "core/tex-writer.js", "app/controller.js"]
    .forEach(name => require(path.join(__dirname, "../../../visualizer", name)));

const C     = globalThis.FlowController;
const RULES = globalThis.FlowRules;

function fakePlatform(picks, options)
{
    const memory = new Map(Object.entries(options?.stored ?? {}));
    const queue  = [...picks];

    return {
        name: options?.name ?? "dev", canRunCore: options?.name !== "manual",
        pickSource:  async () => queue.shift() ?? null,
        pickJson:    async () => queue.shift() ?? null,
        loadDropped: async () => queue.shift() ?? null,
        reload:      async () => queue.shift() ?? null,
        saved:       [],
        async saveFile(name, text) { this.saved.push({ name, text }); return true; },
        storage:     { memory, get: async key => memory.get(key) ?? null,
                       set: async (key, value) => { memory.set(key, value); } }
    };
}

function make(picks, options)
{
    const platform = fakePlatform(picks, options);
    const timers   = [];
    const screens  = [];
    const asked    = [];
    const ctl      = C.create({
        platform, rules: options?.rules ?? RULES,
        render:   screen => screens.push(screen),
        confirm:  async text => { asked.push(text); return options?.answer ?? true; },
        now:      () => 1000,
        schedule: fn => timers.push(fn)
    });

    return { ctl, platform, timers, screens, asked, last: () => screens[screens.length - 1] };
}

async function openedSum(options)
{
    const env = make([sumLoaded()], options);

    await env.ctl.open();
    return env;
}

test("картина экрана sum.c: вкладки, схема первой функции, строка состояния", async () =>
{
    const { last } = await openedSum();
    const screen   = last();

    assert.deepStrictEqual(screen.tabs.map(t => [t.name, t.state, t.active]),
                           [["sum", "ok", true], ["find", "error", false]]);
    assert.strictEqual(screen.chart.kind, "drawing");
    assert.match(screen.chart.svg, /^<svg /);
    assert.deepStrictEqual(screen.status, { built: 1, total: 2, errors: 1, warnings: 0, edits: 0, functionEdits: 0 });
    assert.deepStrictEqual([screen.file, screen.marks, screen.selected], [{ name: "sum.c", hasCode: true }, null, null]);
    assert.deepStrictEqual([screen.canUndo, screen.canRedo, screen.busy], [false, false, false]);
});

test("до открытия файла: схема «none», вкладок нет", () =>
{
    const screen = C.screenOf(globalThis.FlowActions.initial(), RULES, {});

    assert.deepStrictEqual([screen.chart.kind, screen.tabs, screen.file, screen.code], ["none", [], null, null]);
});

test("вкладка с ошибкой ядра: карточка ошибки и красная строка кода", async () =>
{
    const { ctl, last } = await openedSum();

    ctl.act("selectFunction", 1);
    assert.deepStrictEqual(last().chart, { kind: "error", name: "find", line: 13,
                                           text: "конструкция 'do-while' пока не поддерживается" });
    assert.deepStrictEqual(last().marks, { from: 13, to: 13, level: "error" });
});

test("выбранный блок: вид, размер, исходная подпись, строки кода и подсветка", async () =>
{
    const { ctl, last } = await openedSum();

    ctl.act("selectBlock", "body/1/body/0");
    const selected = last().selected;

    assert.deepStrictEqual([selected.kind, selected.title, selected.originalText, selected.edited],
                           ["if", "i mod 2 = 0", "i mod 2 = 0", false]);
    assert.deepStrictEqual(selected.lines, { from: 4, to: 6 });
    assert.deepStrictEqual(last().marks, { from: 4, to: 6, level: "select" });
    assert.strictEqual(selected.width, RULES.shapes.decision.width);
});

test("правка текста: подпись меняется, исходная остаётся, шаг отмены появляется", async () =>
{
    const { ctl, last } = await openedSum();

    ctl.act("selectBlock", "body/0");
    ctl.act("editBlock", "body/0", { text: "s = 0" });
    assert.deepStrictEqual([last().selected.title, last().selected.originalText, last().selected.edited],
                           ["s = 0", "s := 0", true]);
    assert.deepStrictEqual([last().status.edits, last().status.functionEdits, last().canUndo], [1, 1, true]);
    ctl.act("undo");
    assert.deepStrictEqual([last().selected.title, last().canRedo], ["s := 0", true]);
});

test("перетаскивание: пробный сдвиг без истории, при отпускании — одна правка", async () =>
{
    const { ctl, last } = await openedSum();
    const x0 = last().chart.drawing.blocks.find(b => b.id === "body/0").x;

    ctl.previewMove("body/0", 30.4, 0);
    assert.strictEqual(last().chart.drawing.blocks.find(b => b.id === "body/0").x, x0 + 30);
    assert.deepStrictEqual([last().canUndo, last().status.edits], [false, 0]);
    ctl.commitMove("body/0", 30, 10);
    ctl.commitMove("body/0", 5, 0);
    assert.deepStrictEqual(ctl.state().edits.sum["body/0"], { kind: "decl", source: "int s = 0;", dx: 35, dy: 10 });
    assert.strictEqual(ctl.state().history.past.length, 2);
});

test("отпускание без сдвига ничего не меняет", async () =>
{
    const { ctl } = await openedSum();

    ctl.previewMove("body/0", 2, 1);
    ctl.commitMove("body/0", 0.2, 0.4);
    assert.deepStrictEqual([ctl.state().edits, ctl.state().history.past], [{}, []]);
});

test("другой файл при наличии правок: подтверждение; отказ — всё остаётся", async () =>
{
    const env = await openedSum({ answer: false });

    env.ctl.act("editBlock", "body/0", { text: "x" });
    env.platform.pickSource = async () => sumLoaded();
    await env.ctl.open();
    assert.strictEqual(env.asked.length, 1);
    assert.match(env.asked[0], /^В схемах 1 правка\./);
    assert.strictEqual(Object.keys(env.ctl.state().edits).length, 1);
});

test("другой файл при наличии правок: согласие — правки и история сброшены", async () =>
{
    const env = await openedSum({ answer: true });

    env.ctl.act("editBlock", "body/0", { text: "x" });
    env.platform.pickSource = async () => sumLoaded();
    await env.ctl.open();
    assert.deepStrictEqual([env.ctl.state().edits, env.ctl.state().history.past], [{}, []]);
});

test("без правок подтверждение не спрашивается; отмена диалога ничего не меняет", async () =>
{
    const env = await openedSum();
    const file = env.ctl.state().file;

    await env.ctl.open();
    env.platform.pickSource = async () => sumLoaded();
    await env.ctl.open();
    assert.strictEqual(env.asked.length, 0);
    assert.notStrictEqual(env.ctl.state().file, file);
});

test("перетащили не тот файл: сообщение, документ остаётся", async () =>
{
    const env  = await openedSum();
    const file = env.ctl.state().file;

    await env.ctl.openDropped([]);
    assert.strictEqual(env.ctl.state().file, file);
    assert.match(env.last().notices[0].text, /перетащите файл \.c/);
});

test("в резервном режиме сообщение просит JSON", async () =>
{
    const env = make([], { name: "manual" });

    await env.ctl.openDropped([]);
    assert.match(env.last().notices[0].text, /нужен файл \.json/);
});

test("во время работы ядра экран «занят», после — нет", async () =>
{
    const env = make([sumLoaded()]);

    await env.ctl.open();
    assert.deepStrictEqual(env.screens.map(s => s.busy), [true, false]);
});

test("«Обновить» сохраняет правки; отмена выбора ничего не меняет", async () =>
{
    const env = await openedSum();

    env.ctl.act("editBlock", "body/0", { text: "x" });
    await env.ctl.refresh();
    assert.strictEqual(env.ctl.state().edits.sum["body/0"].text, "x");
    env.platform.reload = async () => sumLoaded();
    await env.ctl.refresh();
    assert.strictEqual(env.ctl.state().edits.sum["body/0"].text, "x");
});

test("«Обновить» без открытого файла не обращается к платформе", async () =>
{
    const env = make([]);
    let   called = false;

    env.platform.reload = async () => { called = true; return null; };
    await env.ctl.refresh();
    assert.strictEqual(called, false);
});

test("сессия пишется после паузы; более позднее изменение отменяет запись предыдущего", async () =>
{
    const env = await openedSum();

    env.ctl.act("selectBlock", "body/0");
    assert.strictEqual(env.platform.storage.memory.size, 0);
    env.timers[0]();
    assert.strictEqual(env.platform.storage.memory.size, 0);
    env.timers[env.timers.length - 1]();
    const saved = JSON.parse(env.platform.storage.memory.get(C.SESSION_KEY));

    assert.deepStrictEqual([saved.view.selectedId, saved.savedAt], ["body/0", 1000]);
});

test("действие, которое ничего не изменило, сессию не перезаписывает, но экран обновляет", async () =>
{
    const env     = await openedSum();
    const timers  = env.timers.length;
    const screens = env.screens.length;

    env.ctl.act("undo");
    env.ctl.commitMove("body/0", 0, 0);
    assert.deepStrictEqual([env.timers.length, env.screens.length], [timers, screens + 2]);
});

async function savedSession()
{
    const first = await openedSum();

    first.ctl.act("editBlock", "body/0", { text: "x" });
    first.ctl.act("selectFunction", 1);
    first.timers[first.timers.length - 1]();
    return first.platform.storage.memory.get(C.SESSION_KEY);
}

test("запуск — стартовый экран; «Продолжить» описывает сохранённую сессию, файл не открыт", async () =>
{
    const env = make([], { stored: { [C.SESSION_KEY]: await savedSession() } });

    await env.ctl.start();
    assert.deepStrictEqual([env.last().page, env.last().file], ["start", null]);
    assert.deepStrictEqual(env.last().resume, { displayName: "sum.c", editCount: 1, savedAt: 1000 });
});

test("запуск без сессии и с испорченной сессией — продолжать нечего", async () =>
{
    const empty  = make([]);
    const broken = make([], { stored: { [C.SESSION_KEY]: "{не json" } });

    await empty.ctl.start();
    await broken.ctl.start();
    assert.deepStrictEqual([empty.last().page, empty.last().resume, broken.last().resume], ["start", null, null]);
});

test("«Продолжить»: сессия восстанавливается как сохранена, открывается рабочее окно", async () =>
{
    const env = make([], { stored: { [C.SESSION_KEY]: await savedSession() } });

    await env.ctl.start();
    await env.ctl.resume();
    assert.deepStrictEqual([env.last().page, env.last().file.name, env.last().chart.kind, env.last().status.edits],
                           ["work", "sum.c", "error", 1]);
});

test("«Продолжить», а сессия пропала — остаёмся на стартовом экране с сообщением", async () =>
{
    const env = make([], { stored: { [C.SESSION_KEY]: await savedSession() } });

    await env.ctl.start();
    env.platform.storage.memory.clear();
    await env.ctl.resume();
    assert.deepStrictEqual([env.last().page, env.last().resume], ["start", null]);
    assert.match(env.last().notices[0].text, /не удалось восстановить/);
});

test("открытие со стартового экрана: удачное — рабочее окно; неудачное — остаёмся с сообщением", async () =>
{
    const good = make([sumLoaded()]);
    const bad  = make([{ ...sumLoaded(), jsonText: "{" }]);

    await good.ctl.start();
    await bad.ctl.start();
    await good.ctl.open();
    await bad.ctl.open();
    assert.deepStrictEqual([good.last().page, bad.last().page], ["work", "start"]);
    assert.match(bad.last().notices[0].text, /^файл не открыт/);
});

test("открыть JSON — через pickJson платформы", async () =>
{
    const env = make([]);

    env.platform.pickJson = async () => sumLoaded();
    await env.ctl.start();
    await env.ctl.openJson();
    assert.deepStrictEqual([env.last().page, env.last().file.name], ["work", "sum.c"]);
});

test("на стартовый экран и обратно: файл остаётся открытым, «Продолжить» — по текущему состоянию", async () =>
{
    const env = await openedSum();

    env.ctl.act("editBlock", "body/0", { text: "x" });
    env.ctl.act("editBlock", "body/2", { text: "y" });
    const state = env.ctl.state();

    env.ctl.home();
    assert.deepStrictEqual([env.last().page, env.last().resume.editCount, env.last().file.name], ["start", 2, "sum.c"]);
    await env.ctl.resume();
    assert.deepStrictEqual([env.last().page, env.ctl.state()], ["work", state]);
});

test("слово «правка» в нужной форме", () =>
{
    assert.deepStrictEqual([1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 112].map(C.editsWord),
                           ["1 правка", "2 правки", "4 правки", "5 правок", "11 правок", "12 правок", "14 правок",
                            "21 правка", "22 правки", "25 правок", "101 правка", "112 правок"]);
});

test("экспорт SVG без правок совпадает с выгрузкой flowsvg (те же модули)", async () =>
{
    const { ctl } = await openedSum();
    const fn      = ctl.state().file.ir.functions[0].fn;
    const made    = ctl.exportText("svg");

    assert.strictEqual(made.name, "sum-sum.svg");
    assert.strictEqual(made.text, globalThis.FlowSvg.write(globalThis.FlowLayout.layoutFunction(fn, RULES, {}), RULES));
});

test("экспорт учитывает правки", async () =>
{
    const { ctl } = await openedSum();

    ctl.act("editBlock", "body/0", { text: "правка" });
    assert.match(ctl.exportText("svg").text, />правка</);
    assert.match(ctl.exportText("tex").text, /правка/);
});

test("удаление блока: соединение соседей, экспорт, сессия, отмена и повтор", async () =>
{
    const { ctl, last } = await openedSum();
    const id = "body/0";

    ctl.act("selectBlock", id);
    assert.strictEqual(last().selected.canRemove, true);
    ctl.act("editBlock", id, { text: "REMOVEME" });
    assert.match(ctl.exportText("svg").text, /REMOVEME/);
    assert.match(ctl.exportText("tex").text, /REMOVEME/);

    ctl.act("editBlock", id, { removed: true });
    assert.strictEqual(last().selected, null);
    assert.ok(last().chart.drawing.edges.some(edge => edge.from === "start" && edge.to === "body/1"));
    assert.doesNotMatch(ctl.exportText("svg").text, /REMOVEME/);
    assert.doesNotMatch(ctl.exportText("tex").text, /REMOVEME/);
    const restored = FlowSession.load(FlowSession.save(ctl.state(), 1000));
    assert.ok(!FlowActions.currentDrawing(restored, RULES).drawing.blocks.some(block => block.id === id));

    ctl.act("undo");
    assert.strictEqual(last().selected.title, "REMOVEME");
    ctl.act("redo");
    assert.strictEqual(last().selected, null);
});

test("удаляются пустые и заполненные конструкции, терминаторы защищены", async () =>
{
    const loaded = sumLoaded();
    const doc = JSON.parse(loaded.jsonText);
    const sampleFor = doc.functions[0].body[1];
    const sampleIf = sampleFor.body[0];

    doc.functions[0].body = [
        sampleIf, { ...sampleIf, then: [], else: [] },
        sampleFor, { ...sampleFor, body: [] },
        { kind: "while", line: 8, cond: "i", body: [sampleIf] },
        { kind: "while", line: 8, cond: "i", body: [] },
        { ...sampleIf, then: [], else: sampleIf.then }
    ];
    const { ctl, last } = make([{ ...loaded, jsonText: JSON.stringify(doc) }]);

    await ctl.open();
    for (const id of ["start", "end"])
    {
        ctl.act("selectBlock", id);
        assert.strictEqual(last().selected.canRemove, false, id);
        const before = ctl.state();

        ctl.act("editBlock", id, { removed: true });
        assert.strictEqual(ctl.state(), before, id);
    }

    for (const id of doc.functions[0].body.map((_, index) => `body/${index}`))
    {
        ctl.act("selectBlock", id);
        assert.strictEqual(last().selected.canRemove, true, id);
        ctl.act("editBlock", id, { removed: true });
        assert.ok(!last().chart.drawing.blocks.some(block => block.id === id || block.id.startsWith(`${id}/`)), id);
    }
});

test("вложенный блок удаляется отдельно, отмена удаления цикла сохраняет предыдущие правки", async () =>
{
    const { ctl, last } = await openedSum();
    const outer = "body/1";
    const branch = `${outer}/body/0`;
    const child = `${branch}/then/0`;
    const visible = id => last().chart.drawing.blocks.some(block => block.id === id);

    assert.ok(visible(child));
    ctl.act("editBlock", child, { removed: true });
    assert.ok(!visible(child) && visible(branch) && visible(outer));

    ctl.act("editBlock", outer, { removed: true });
    assert.ok(!visible(outer) && !visible(branch) && visible("body/2"));
    assert.doesNotMatch(ctl.exportText("svg").text, /data-id="body\/1(?:\/|")/);
    assert.doesNotMatch(ctl.exportText("tex").text, /i = 1/);

    ctl.act("undo");
    assert.ok(visible(outer) && visible(branch) && !visible(child));
    ctl.act("undo");
    assert.ok(visible(child));
});

test("LaTeX всех схем — только функции со схемой; текущая вкладка с ошибкой — экспорта схемы нет", async () =>
{
    const { ctl } = await openedSum();

    ctl.act("selectFunction", 1);
    const all = ctl.exportText("tex-all");

    assert.strictEqual(all.name, "sum.tex");
    assert.strictEqual((all.text.match(/\\begin\{tikzpicture\}/g) ?? []).length, 1);
    assert.deepStrictEqual(ctl.exportText("svg"), { problem: "схемы нет — экспортировать нечего" });
    assert.deepStrictEqual(ctl.exportText("tex"), { problem: "схемы нет — экспортировать нечего" });
});

test("сохранение экспорта — через платформу; ошибка записи — описание", async () =>
{
    const env = await openedSum();

    assert.deepStrictEqual(await env.ctl.saveExport("tex"), { saved: true, problem: null });
    assert.strictEqual(env.platform.saved[0].name, "sum-sum.tex");
    env.platform.saveFile = async () => { throw new Error("диск полон"); };
    assert.deepStrictEqual(await env.ctl.saveExport("svg"), { saved: false, problem: "файл не сохранён: диск полон" });
});

test("неизвестное действие — исключение", () =>
{
    assert.throws(() => make([]).ctl.act("openDocument", {}), /неизвестное действие/);
});

test("ошибка в правилах: вместо схемы — список ошибок", async () =>
{
    const broken = { ...RULES, sizes: { ...RULES.sizes, verticalGap: "26" } };
    const env    = await openedSum({ rules: broken });

    assert.strictEqual(env.last().chart.kind, "rules");
    assert.ok(env.last().chart.problems.length > 0);
});

test("записать сессию сейчас (перед закрытием окна): пишется сразу, отложенная запись отменяется", async () =>
{
    const env = await openedSum();

    env.ctl.act("editBlock", "body/0", { text: "последняя правка" });
    await env.ctl.saveNow();
    assert.match(env.platform.storage.memory.get(C.SESSION_KEY), /последняя правка/);
    env.platform.storage.memory.clear();
    env.timers.forEach(fn => fn());
    assert.strictEqual(env.platform.storage.memory.size, 0, "отложенная запись не повторила сохранение");
});
