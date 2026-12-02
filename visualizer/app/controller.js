"use strict";

(function ()
{
    const SESSION_KEY = "flowgen.session";
    const SAVE_DELAY  = 400;

    const ACTIONS = ["selectFunction", "selectBlock", "selectLine", "editBlock", "resetBlock", "resetFunction",
                     "undo", "redo", "setZoom", "dismissNotices"];

    function countEdits(edits)
    {
        return Object.values(edits).reduce((sum, byId) => sum + Object.keys(byId).length, 0);
    }

    function editsWord(count)
    {
        const tens = count % 100;
        const ones = count % 10;
        let   word = "правок";

        if (ones === 1 && tens !== 11)
            word = "правка";
        else if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14))
            word = "правки";
        return `${count} ${word}`;
    }

    function baseName(displayName)
    {
        return displayName.replace(/\.[^.]*$/, "");
    }

    // Пробный сдвиг не попадает в историю
    function withPreview(state, entry, preview)
    {
        let result = state;

        if (preview !== null && entry !== null && entry.state === "ok")
        {
            const edits = FlowActions.functionEdits(state, entry.name);
            const base  = edits[preview.id] ?? {};
            const moved = FlowEdits.patch(entry.fn, edits, preview.id,
                                          { dx: (base.dx ?? 0) + preview.dx, dy: (base.dy ?? 0) + preview.dy });

            result = { ...state, edits: { ...state.edits, [entry.name]: moved } };
        }
        return result;
    }

    function originalText(fn, id, rules)
    {
        const node = FlowCodeMap.nodeAt(fn, id);
        let   text = "";

        if (id === "start" || id === "end")
            text = FlowLabels.terminatorText(fn, id, rules);
        else if (node !== null)
            text = FlowLabels.blockText(node, Object.hasOwn(rules.nodeKinds, node.kind)
                                              ? rules.nodeKinds[node.kind] : rules.unknownKind);
        return text;
    }

    function selectedBlock(state, entry, drawing, rules)
    {
        const id     = state.view.selectedId;
        const block  = drawing !== null && id !== null ? drawing.blocks.find(b => b.id === id) : undefined;
        let   result = null;

        if (block !== undefined)
        {
            const edit = FlowActions.functionEdits(state, entry.name)[id] ?? {};

            result = {
                id, kind: block.kind, title: block.title, width: block.width, height: block.height,
                canRemove:    FlowEdits.canRemove(entry.fn, id),
                edited:       Object.keys(edit).some(key => key !== "kind" && key !== "source"),
                originalText: originalText(entry.fn, id, rules),
                lines:        FlowCodeMap.linesForBlock(entry.fn, id)
            };
        }
        return result;
    }

    function chartOf(state, entry, rules, preview, rulesProblems)
    {
        let chart = { kind: "none" };

        if (rulesProblems.length > 0)
            chart = { kind: "rules", problems: rulesProblems };
        else if (state.file !== null && entry === null)
            chart = { kind: "no-functions" };
        else if (entry !== null && entry.state === "error")
            chart = { kind: "error", name: entry.name, line: entry.fn.error.line, text: entry.fn.error.message };
        else if (entry !== null && entry.state === "broken")
            chart = { kind: "broken", name: entry.name, text: entry.problem };
        else if (entry !== null)
        {
            const drawn = FlowActions.currentDrawing(withPreview(state, entry, preview), rules);

            chart = drawn.problem !== null
                    ? { kind: "problem", name: entry.name, text: drawn.problem }
                    : { kind: "drawing", name: entry.name, drawing: drawn.drawing,
                        svg: FlowSvg.write(drawn.drawing, rules), selectedId: state.view.selectedId,
                        zoom: state.view.zoom };
        }
        return chart;
    }

    function screenOf(state, rules, extra)
    {
        const entry    = FlowActions.currentEntry(state);
        const chart    = chartOf(state, entry, rules, extra.preview ?? null, extra.rulesProblems ?? []);
        const selected = chart.kind === "drawing" ? selectedBlock(state, entry, chart.drawing, rules) : null;
        const list     = state.file !== null ? state.file.ir.functions : [];
        let   marks    = null;

        if (chart.kind === "error" && Number.isInteger(chart.line))
            marks = { from: chart.line, to: chart.line, level: "error" };
        else if (selected !== null && selected.lines !== null)
            marks = { ...selected.lines, level: "select" };

        return {
            page:     extra.page ?? "work",
            resume:   extra.resume ?? null,
            mode:     extra.mode ?? "manual",
            busy:     extra.busy === true,
            file:     state.file === null ? null : { name: state.file.displayName, hasCode: state.file.code !== null },
            code:     state.file !== null ? state.file.code : null,
            tabs:     list.map(e => ({ index: e.index, name: e.name, state: e.state,
                                       active: entry !== null && e.index === entry.index })),
            chart,
            selected,
            marks,
            notices:  state.notices,
            canUndo:  state.history.past.length > 0,
            canRedo:  state.history.future.length > 0,
            status:   {
                built:         list.filter(e => e.state === "ok").length,
                total:         list.length,
                errors:        list.filter(e => e.state !== "ok").length,
                warnings:      state.notices.filter(n => n.level === "warning").length,
                edits:         countEdits(state.edits),
                functionEdits: entry !== null ? Object.keys(FlowActions.functionEdits(state, entry.name)).length : 0
            }
        };
    }

    function create(deps)
    {
        const rules         = deps.rules;
        const platform      = deps.platform;
        const rulesProblems = FlowRulesCheck.check(rules, { layouts: FlowLayout.layoutNames,
                                                            shapes: FlowShapes.knownShapes });
        let   state         = FlowActions.initial();
        let   preview       = null;
        let   busy          = false;
        let   saveVersion   = 0;
        let   page          = "start";
        let   resume        = null;

        function screen()
        {
            return screenOf(state, rules, { page, resume, preview, busy, mode: platform.name, rulesProblems });
        }

        function render()
        {
            deps.render(screen());
        }

        async function saveNow()
        {
            saveVersion++;
            await platform.storage.set(SESSION_KEY, FlowSession.save(state, deps.now()));
        }

        // Сохраняем сессию после паузы между правками
        function persist()
        {
            const version = ++saveVersion;

            deps.schedule(() =>
            {
                if (version === saveVersion)
                    platform.storage.set(SESSION_KEY, FlowSession.save(state, deps.now()));
            }, SAVE_DELAY);
        }

        function change(next)
        {
            if (next !== state)
            {
                state = next;
                persist();
            }
            render();
        }

        function notice(level, text)
        {
            change({ ...state, notices: [{ level, text }] });
        }

        async function withBusy(work)
        {
            let result = null;

            busy = true;
            render();
            try
            {
                result = await work();
            }
            finally
            {
                busy = false;
            }
            return result;
        }

        async function start()
        {
            resume = FlowSession.summary(await platform.storage.get(SESSION_KEY));
            page = "start";
            render();
        }

        async function resumeSession()
        {
            const restored = state.file !== null ? state : FlowSession.load(await platform.storage.get(SESSION_KEY));

            if (restored !== null)
            {
                state = restored;
                page = "work";
            }
            else
            {
                resume = null;
                state = { ...state, notices: [{ level: "error", text: "прошлую работу не удалось восстановить" }] };
            }
            render();
        }

        function home()
        {
            if (state.file !== null)
                resume = FlowSession.summary(FlowSession.save(state, deps.now()));
            page = "start";
            render();
        }

        function act(name, ...args)
        {
            if (!ACTIONS.includes(name))
                throw new Error(`неизвестное действие «${name}»`);
            change(FlowActions[name](state, ...args));
        }

        async function mayReplace(loaded)
        {
            const count = countEdits(state.edits);
            let   ok    = true;

            if (loaded.problem === null && state.file !== null && count > 0)
                ok = await deps.confirm(`В схемах ${editsWord(count)}. Если открыть другой файл, они будут потеряны.`);
            return ok;
        }

        async function openLoaded(loaded)
        {
            if (loaded !== null && await mayReplace(loaded))
            {
                const next = FlowActions.openDocument(state, loaded);

                if (next.file !== state.file)
                    page = "work";
                change(next);
            }
            else
                render();
        }

        async function openJson()
        {
            await openLoaded(await withBusy(() => platform.pickJson()));
        }

        async function open()
        {
            await openLoaded(await withBusy(() => platform.pickSource()));
        }

        async function openDropped(files)
        {
            const loaded = await withBusy(() => platform.loadDropped(files));

            if (loaded === null)
                notice("error", platform.canRunCore ? "файл не открыт: перетащите файл .c"
                                                    : "файл не открыт: нужен файл .json от flowgen (и .c — по желанию)");
            else
                await openLoaded(loaded);
        }

        async function refresh()
        {
            if (state.file !== null)
            {
                const loaded = await withBusy(() => platform.reload(state.file));

                if (loaded !== null)
                    change(FlowActions.refresh(state, loaded));
                else
                    render();
            }
        }

        // Записываем одну правку, когда блок отпущен
        function previewMove(id, dx, dy)
        {
            preview = { id, dx: Math.round(dx), dy: Math.round(dy) };
            render();
        }

        function commitMove(id, dx, dy)
        {
            const entry = FlowActions.currentEntry(state);
            const step  = { dx: Math.round(dx), dy: Math.round(dy) };

            preview = null;
            if (entry !== null && entry.state === "ok" && (step.dx !== 0 || step.dy !== 0))
            {
                const base = FlowActions.functionEdits(state, entry.name)[id] ?? {};

                change(FlowActions.editBlock(state, id, { dx: (base.dx ?? 0) + step.dx,
                                                          dy: (base.dy ?? 0) + step.dy }));
            }
            else
                render();
        }

        function exportText(kind)
        {
            const entry  = FlowActions.currentEntry(state);
            const base   = state.file !== null ? baseName(state.file.displayName) : "";
            const drawn  = FlowActions.currentDrawing(state, rules);
            let   result = { problem: "схемы нет — экспортировать нечего" };

            if (kind === "tex-all" && state.file !== null)
            {
                const charts = state.file.ir.functions
                    .map(e => ({ name: e.name,
                                 drawing: FlowActions.currentDrawing({ ...state,
                                     view: { ...state.view, functionIndex: e.index } }, rules).drawing }))
                    .filter(chart => chart.drawing !== null);

                if (charts.length > 0)
                    result = { name: `${base}.tex`, text: FlowTex.document(charts, rules) };
            }
            else if (drawn.drawing !== null && kind === "svg")
                result = { name: `${base}-${entry.name}.svg`, text: FlowSvg.write(drawn.drawing, rules) };
            else if (drawn.drawing !== null && kind === "tex")
            {
                result = { name: `${base}-${entry.name}.tex`,
                           text: FlowTex.document([{ name: entry.name, drawing: drawn.drawing }], rules) };
            }
            return result;
        }

        async function saveExport(kind)
        {
            const made   = exportText(kind);
            let   result = { saved: false, problem: made.problem ?? null };

            if (result.problem === null)
            {
                try
                {
                    result.saved = await platform.saveFile(made.name, made.text);
                }
                catch (error)
                {
                    result.problem = `файл не сохранён: ${error.message}`;
                }
            }
            return result;
        }

        return {
            start, resume: resumeSession, home, saveNow, act, open, openJson, openDropped, refresh, previewMove, commitMove, exportText, saveExport,
            screen, state: () => state, platformName: platform.name, canRunCore: platform.canRunCore
        };
    }

    globalThis.FlowController = { create, screenOf, editsWord, SESSION_KEY };
})();
