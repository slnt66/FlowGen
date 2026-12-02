"use strict";

(function ()
{
    const UI_KEY     = "flowgen.ui";
    const GRIDS      = ["dots", "cells", "none"];
    const NUDGE      = 1;
    const NUDGE_FAST = 10;
    const ZOOM_STEP  = 1.21;

    function systemTheme()
    {
        return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }

    async function loadSettings(storage)
    {
        let saved = null;

        try
        {
            saved = JSON.parse(await storage.get(UI_KEY));
        }
        catch (error)
        {
            saved = null;
        }
        return {
            grid:  GRIDS.includes(saved?.grid) ? saved.grid : "dots",
            theme: saved?.theme === "dark" || saved?.theme === "light" ? saved.theme : systemTheme(),
            codeWidth: Number.isFinite(saved?.codeWidth) ? saved.codeWidth : null,
            codeHidden: saved?.codeHidden === true
        };
    }

    function isTyping(target)
    {
        return target.closest("input, textarea, select, dialog") !== null;
    }

    let stage = "загрузка страницы";
    let started = false;
    const START_TIMEOUT_MS = 8000;

    async function start()
    {
        stage = "выбор и подключение платформы";
        const platform = await FlowPlatform.choose();

        stage = `чтение настроек окна (платформа ${platform.name})`;
        const root     = document.documentElement;
        const canvas   = document.getElementById("canvas");
        const settings = await loadSettings(platform.storage);
        let   controller = null;
        let   lastScreen = null;
        let   shownMarks = null;
        let   shownSelected = null;

        const call = (name, ...args) => controller.act(name, ...args);

        const tabs = FlowTabs.create(document.querySelector(".tabs-bar"), document.getElementById("tabs"), {
            onSelect: index => call("selectFunction", index)
        });
        FlowSplitter.create(document.getElementById("splitter"), document.querySelector(".code-panel"), {
            min: 220, maxShare: 0.7,
            onResize: width => root.style.setProperty("--code-width", `${width}px`),
            onCommit: width => changeSettings({ codeWidth: width })
        });
        const codeView = FlowCodeView.create(document.getElementById("code"), {
            onLine: line => call("selectLine", line)
        });
        const chartView = FlowChartView.create(canvas, {
            onSelect:   id => call("selectBlock", id),
            onDrag:     (id, dx, dy) => controller.previewMove(id, dx, dy),
            onDrop:     (id, dx, dy) => controller.commitMove(id, dx, dy),
            onZoom:     zoom => call("setZoom", zoom),
            onFit:      () => call("setZoom", chartView.fitZoom()),
            onShowLine: line => showLine(line),
            onOpen:     () => controller.open(),
            onScroll:   () => placeInspector()
        });
        const inspector = FlowInspector.create(document.getElementById("inspector"), {
            onEdit:  (id, patch) => call("editBlock", id, patch),
            onReset: id => call("resetBlock", id),
            onClose: () => call("selectBlock", null)
        });
        const messages = FlowMessages.create({
            status:  document.getElementById("status"),
            panel:   document.getElementById("notices"),
            toast:   document.getElementById("toast"),
            confirm: document.getElementById("confirm")
        }, {
            onLine:          line => { call("selectLine", line); showLine(line); },
            onResetFunction: () => call("resetFunction")
        });
        const exportDialog = FlowExportDialog.create(document.getElementById("export"), {
            onPreview: kind => controller.exportText(kind),
            onSave: async kind =>
            {
                const result = await controller.saveExport(kind);

                if (result.problem !== null)
                    messages.toast(result.problem);
                else if (result.saved)
                    messages.toast("Файл сохранён");
            },
            onCopy: async kind =>
            {
                const made = controller.exportText(kind);

                if (made.problem !== undefined)
                    messages.toast(made.problem);
                else
                    messages.toast(await FlowExportDialog.copyText(made.text) ? "Текст скопирован" : "Не удалось скопировать");
            }
        });
        const toolbar = FlowToolbar.create(document.getElementById("toolbar"), {
            home:    () => controller.home(),
            open:    () => controller.open(),
            refresh: () => controller.refresh(),
            undo:    () => call("undo"),
            redo:    () => call("redo"),
            grid:    () => changeSettings({ grid: GRIDS[(GRIDS.indexOf(settings.grid) + 1) % GRIDS.length] }),
            theme:   () => switchTheme(document.querySelector("#toolbar [data-action=theme]")),
            export:  () => exportDialog.open(lastScreen.chart.kind === "drawing")
        });
        const startScreen = FlowStartScreen.create(document.getElementById("start"), {
            generate: () => controller.open(),
            resume:   () => controller.resume(),
            openJson: () => controller.openJson(),
            theme:    () => switchTheme(document.querySelector("#start [data-action=theme]"))
        });

        function applySettings()
        {
            root.dataset.theme = settings.theme;
            canvas.dataset.grid = settings.grid;
            document.body.classList.toggle("code-hidden", settings.codeHidden);
            if (settings.codeWidth === null)
                root.style.removeProperty("--code-width");
            else
                root.style.setProperty("--code-width", `${settings.codeWidth}px`);
        }

        function switchTheme(origin)
        {
            const theme  = settings.theme === "dark" ? "light" : "dark";
            const button = origin.getBoundingClientRect();
            const x      = button.left + button.width / 2;
            const y      = button.top + button.height / 2;
            const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
            const calm   = matchMedia("(prefers-reduced-motion: reduce)").matches;

            if (typeof document.startViewTransition !== "function" || calm)
            {
                root.classList.add("theme-fading");
                changeSettings({ theme });
                setTimeout(() => root.classList.remove("theme-fading"), 400);
            }
            else
            {
                document.startViewTransition(() => changeSettings({ theme })).ready.then(() =>
                {
                    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                                 { duration: parseFloat(getComputedStyle(root).getPropertyValue("--theme-duration")) * 1000,
                                   easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" });
                });
            }
        }

        function changeSettings(change)
        {
            const gridChanged = change.grid !== undefined && change.grid !== settings.grid;

            Object.assign(settings, change);
            applySettings();
            if (gridChanged)
            {
                canvas.classList.remove("grid-entering");
                void canvas.offsetWidth;
                canvas.classList.add("grid-entering");
            }
            platform.storage.set(UI_KEY, JSON.stringify(settings));
            if (lastScreen !== null)
                render(lastScreen);
        }

        function showLine(line)
        {
            if (settings.codeHidden)
                changeSettings({ codeHidden: false });
            codeView.reveal(line);
        }

        function placeInspector()
        {
            const selected = lastScreen !== null && lastScreen.page === "work" ? lastScreen.selected : null;

            inspector.show(selected, selected !== null ? chartView.blockRect(selected.id) : null);
        }

        function revealChanges(screen)
        {
            const marksKey    = JSON.stringify(screen.marks);
            const selectedId  = screen.selected !== null ? screen.selected.id : null;

            if (marksKey !== shownMarks && screen.marks !== null)
                codeView.reveal(screen.marks.from);
            if (selectedId !== shownSelected && selectedId !== null && !chartView.isDragging())
                chartView.reveal(selectedId);
            shownMarks = marksKey;
            shownSelected = selectedId;
        }

        function render(screen)
        {
            lastScreen = screen;
            document.getElementById("start").hidden = screen.page !== "start";
            document.getElementById("window").hidden = screen.page !== "work";
            startScreen.update(screen, settings, Date.now());
            toolbar.update(screen, settings);
            tabs.update(screen.tabs);
            codeView.setCode(screen.code, screen.file === null ? "Здесь будет код открытого файла."
                                                               : "Код недоступен: вместе с JSON не выбран файл .c.");
            codeView.mark(screen.marks);
            chartView.show(screen);
            messages.update(screen);
            document.body.classList.toggle("is-busy", screen.busy);
            placeInspector();
            revealChanges(screen);
        }

        function onKey(event)
        {
            const ctrl  = event.ctrlKey || event.metaKey;
            const key   = event.key.toLowerCase();
            const moves = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
            const selected = lastScreen !== null ? lastScreen.selected : null;
            let   handled = true;

            if (ctrl && key === "o")
                controller.open();
            else if (lastScreen.page !== "work")
                handled = false;
            else if (ctrl && key === "z" && !event.shiftKey)
                call("undo");
            else if (ctrl && (key === "y" || (key === "z" && event.shiftKey)))
                call("redo");
            else if (ctrl && (key === "=" || key === "+"))
                call("setZoom", lastScreen.chart.zoom * ZOOM_STEP);
            else if (ctrl && key === "-")
                call("setZoom", lastScreen.chart.zoom / ZOOM_STEP);
            else if (ctrl && key === "0")
                call("setZoom", 1);
            else if (!ctrl && Object.hasOwn(moves, key) && selected !== null)
            {
                const step = event.shiftKey ? NUDGE_FAST : NUDGE;

                controller.commitMove(selected.id, moves[key][0] * step, moves[key][1] * step);
            }
            else if (key === "escape" && selected !== null)
                call("selectBlock", null);
            else
                handled = false;
            if (handled)
                event.preventDefault();
        }

        document.addEventListener("keydown", event =>
        {
            if (controller !== null && !isTyping(event.target))
                onKey(event);
        });

        const draggingFiles = event => Array.from(event.dataTransfer?.types ?? []).includes("Files");

        document.addEventListener("dragover", event =>
        {
            if (draggingFiles(event))
            {
                event.preventDefault();
                document.body.classList.add("is-drop-target");
            }
        });
        document.addEventListener("dragleave", event =>
        {
            if (event.relatedTarget === null)
                document.body.classList.remove("is-drop-target");
        });
        document.addEventListener("drop", event =>
        {
            document.body.classList.remove("is-drop-target");
            if (draggingFiles(event))
            {
                event.preventDefault();
                controller.openDropped(Array.from(event.dataTransfer.files));
            }
        });

        document.querySelectorAll("[data-action=toggle-code]").forEach(node =>
            node.addEventListener("click", () => changeSettings({ codeHidden: !settings.codeHidden })));

        window.addEventListener("resize", () => placeInspector());

        applySettings();
        FlowBackground.create(document.getElementById("start-bg"), FlowRules);
        controller = FlowController.create({
            platform, rules: FlowRules, render, confirm: text => messages.confirm(text),
            now: () => Date.now(), schedule: (fn, ms) => setTimeout(fn, ms)
        });
        if (typeof platform.onClose === "function")
            platform.onClose(() => controller.saveNow());
        stage = `чтение сохранённой работы (платформа ${platform.name})`;
        await controller.start();
        started = true;
    }

    function showFatal(error)
    {
        const box = document.createElement("pre");

        box.className = "fatal";
        box.textContent = `Flowgen не запустился.\n\n${error?.code ? `${error.code}: ` : ""}${error?.message ?? error}`
                          + (error?.stack ? `\n\n${error.stack}` : "");
        document.body.append(box);
    }

    document.addEventListener("DOMContentLoaded", () =>
    {
        start().catch(showFatal);
        setTimeout(() =>
        {
            if (!started && document.querySelector(".fatal") === null)
                showFatal({ message: `нет ответа за ${START_TIMEOUT_MS / 1000} с на шаге: ${stage}` });
        }, START_TIMEOUT_MS);
    });
    globalThis.FlowWindow = { start };
})();
