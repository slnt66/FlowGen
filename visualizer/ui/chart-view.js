"use strict";

(function ()
{
    const DRAG_THRESHOLD = 3;
    const WHEEL_STEP     = 1.1;
    const FIT_MAX        = 2;

    function element(tag, className, text)
    {
        const node = document.createElement(tag);

        node.className = className;
        if (text !== undefined)
            node.textContent = text;
        return node;
    }

    function button(text, className, onClick)
    {
        const node = element("button", className, text);

        node.type = "button";
        node.addEventListener("click", onClick);
        return node;
    }

    function create(canvas, handlers)
    {
        const scroller = element("div", "chart-scroll");
        const stage    = element("div", "chart-stage");
        const paper    = element("div", "chart-paper");
        const card     = element("div", "chart-card-holder");
        const zoomBox  = element("div", "zoom-box");
        const zoomText = element("span", "zoom-value", "100%");
        let   shown    = { svg: null, cardKey: null, zoom: 1, selectedId: null, kind: null, drawing: null, name: null };
        let   gesture  = null;
        let   anchor   = null;
        let   frame    = 0;

        zoomBox.append(button("−", "zoom-button", () => handlers.onZoom(shown.zoom / WHEEL_STEP / WHEEL_STEP)),
                       zoomText,
                       button("+", "zoom-button", () => handlers.onZoom(shown.zoom * WHEEL_STEP * WHEEL_STEP)),
                       button("Вписать", "zoom-fit", () => handlers.onFit()));
        zoomBox.querySelectorAll(".zoom-button")[0].setAttribute("aria-label", "Уменьшить");
        zoomBox.querySelectorAll(".zoom-button")[1].setAttribute("aria-label", "Увеличить");
        stage.append(paper, card);
        scroller.append(stage);
        canvas.append(scroller, zoomBox);

        // ----- карточки вместо схемы -----

        function emptyCard(chart, mode)
        {
            const box  = element("div", "chart-card chart-card-empty");
            const hint = mode === "manual"
                         ? "Выберите JSON, созданный flowgen, и (по желанию) файл .c — для окна кода."
                         : "Выберите файл .c — схемы построятся для каждой функции.";

            box.append(element("div", "chart-card-title", "Откройте файл"),
                       element("div", "chart-card-text", hint),
                       button("Открыть файл", "button button-accent", () => handlers.onOpen()),
                       element("div", "chart-card-hint", "или перетащите файл в окно · Ctrl+O"));
            return box;
        }

        function problemCard(title, line, text, withLink)
        {
            const box   = element("div", "chart-card chart-card-error");
            const head  = element("div", "chart-card-head");
            const body  = element("div", "chart-card-text");

            box.setAttribute("role", "alert");
            head.append(element("span", "chart-card-icon", "!"), element("span", "chart-card-title", title));
            if (Number.isInteger(line))
                body.append(element("span", "chart-card-line", `Строка ${line}:`), " ");
            body.append(text);
            box.append(head, body);
            if (withLink && Number.isInteger(line))
                box.append(button("Показать в коде", "button", () => handlers.onShowLine(line)));
            return box;
        }

        function rulesCard(problems)
        {
            const box  = problemCard("Ошибка в правилах оформления", null, "Схемы не строятся, пока правила не исправлены:",
                                     false);
            const list = element("ul", "chart-card-list");

            problems.forEach(problem => list.append(element("li", "", problem)));
            box.append(list);
            return box;
        }

        function cardFor(chart, mode)
        {
            let box = null;

            if (chart.kind === "none")
                box = emptyCard(chart, mode);
            else if (chart.kind === "no-functions")
                box = problemCard("В файле нет функций", null, "Схемы строятся для каждой функции файла.", false);
            else if (chart.kind === "error")
                box = problemCard(`Схема для ${chart.name} не построена`, chart.line, chart.text, true);
            else if (chart.kind === "broken")
                box = problemCard(`Данные функции ${chart.name} повреждены`, null, chart.text, false);
            else if (chart.kind === "problem")
                box = problemCard(`Схема для ${chart.name} не построена`, null, chart.text, false);
            else if (chart.kind === "rules")
                box = rulesCard(chart.problems);
            return box;
        }

        // ----- схема -----

        function svgElement()
        {
            return paper.querySelector("svg");
        }

        function blockElement(id)
        {
            return id === null ? null : paper.querySelector(`.flow-block[data-id="${CSS.escape(id)}"]`);
        }

        function applyZoom(drawing, zoom)
        {
            const svg = svgElement();

            if (svg !== null)
            {
                svg.style.width  = `${drawing.width * zoom}px`;
                svg.style.height = `${drawing.height * zoom}px`;
            }
            zoomText.textContent = `${Math.round(zoom * 100)}%`;
        }

        function applySelection(id)
        {
            paper.querySelectorAll(".flow-block.is-selected").forEach(node => node.classList.remove("is-selected"));
            if (blockElement(id) !== null)
                blockElement(id).classList.add("is-selected");
        }

        // При масштабе колесом сохраняем точку под курсором
        function keepAnchor(zoom)
        {
            if (anchor !== null)
            {
                scroller.scrollLeft = paper.offsetLeft + anchor.x * zoom - anchor.mouseX;
                scroller.scrollTop  = paper.offsetTop + anchor.y * zoom - anchor.mouseY;
                anchor = null;
            }
        }

        function enter(name)
        {
            if (name !== shown.name)
            {
                paper.classList.remove("is-entering");
                void paper.offsetWidth;
                paper.classList.add("is-entering");
            }
            shown.name = name;
        }

        function showDrawing(chart)
        {
            enter(chart.name);
            if (chart.svg !== shown.svg)
            {
                paper.innerHTML = chart.svg;
                shown.svg = chart.svg;
                shown.selectedId = undefined;
            }
            applyZoom(chart.drawing, chart.zoom);
            if (chart.zoom !== shown.zoom)
                keepAnchor(chart.zoom);
            if (chart.selectedId !== shown.selectedId)
                applySelection(chart.selectedId);
            shown.zoom = chart.zoom;
            shown.selectedId = chart.selectedId;
            shown.drawing = chart.drawing;
        }

        function show(screen)
        {
            const chart   = screen.chart;
            const drawing = chart.kind === "drawing";
            const key     = drawing ? null : JSON.stringify(chart);

            canvas.classList.toggle("has-drawing", drawing);
            paper.hidden = !drawing;
            card.hidden  = drawing;
            zoomBox.hidden = !drawing;
            if (drawing)
                showDrawing(chart);
            else if (key !== shown.cardKey)
                card.replaceChildren(cardFor(chart, screen.mode) ?? "");
            if (!drawing)
            {
                paper.replaceChildren();
                shown = { ...shown, svg: null, selectedId: null, drawing: null, name: null };
            }
            shown.cardKey = key;
            shown.kind = chart.kind;
        }

        // ----- жесты -----

        function chartPoint(event)
        {
            const box = scroller.getBoundingClientRect();

            return {
                mouseX: event.clientX - box.left,
                mouseY: event.clientY - box.top,
                x: (scroller.scrollLeft + event.clientX - box.left - paper.offsetLeft) / shown.zoom,
                y: (scroller.scrollTop + event.clientY - box.top - paper.offsetTop) / shown.zoom
            };
        }

        scroller.addEventListener("wheel", event =>
        {
            if (event.ctrlKey && shown.kind === "drawing")
            {
                event.preventDefault();
                anchor = chartPoint(event);
                handlers.onZoom(event.deltaY < 0 ? shown.zoom * WHEEL_STEP : shown.zoom / WHEEL_STEP);
            }
        }, { passive: false });

        scroller.addEventListener("scroll", () => handlers.onScroll());

        scroller.addEventListener("pointerdown", event =>
        {
            const block = event.target.closest(".flow-block");

            if (event.button === 0 && shown.kind === "drawing" && event.target.closest("button") === null)
            {
                gesture = { id: block !== null ? block.dataset.id : null, startX: event.clientX,
                            startY: event.clientY, scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop,
                            moved: false, dx: 0, dy: 0 };
                event.preventDefault();
                scroller.setPointerCapture(event.pointerId);
                if (gesture.id !== null)
                    handlers.onSelect(gesture.id);
            }
        });

        scroller.addEventListener("pointermove", event =>
        {
            if (gesture !== null)
            {
                const sx = event.clientX - gesture.startX;
                const sy = event.clientY - gesture.startY;

                gesture.moved = gesture.moved || Math.abs(sx) > DRAG_THRESHOLD || Math.abs(sy) > DRAG_THRESHOLD;
                if (gesture.moved && gesture.id === null)
                {
                    scroller.scrollLeft = gesture.scrollLeft - sx;
                    scroller.scrollTop  = gesture.scrollTop - sy;
                }
                else if (gesture.moved)
                {
                    const current = gesture;

                    current.dx = sx / shown.zoom;
                    current.dy = sy / shown.zoom;
                    canvas.classList.add("is-dragging");
                    cancelAnimationFrame(frame);
                    frame = requestAnimationFrame(() => handlers.onDrag(current.id, current.dx, current.dy));
                }
            }
        });

        function finishGesture(commit)
        {
            if (gesture !== null)
            {
                const done = gesture;

                gesture = null;
                cancelAnimationFrame(frame);
                canvas.classList.remove("is-dragging");
                if (done.id !== null && done.moved)
                    handlers.onDrop(done.id, commit ? done.dx : 0, commit ? done.dy : 0);
                else if (done.id === null && !done.moved && commit)
                    handlers.onSelect(null);
            }
        }

        scroller.addEventListener("pointerup", () => finishGesture(true));
        scroller.addEventListener("pointercancel", () => finishGesture(false));

        // ----- для окна -----

        function fitZoom()
        {
            const style  = getComputedStyle(stage);
            const padX   = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
            const padY   = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
            let   zoom   = 1;

            if (shown.drawing !== null)
            {
                zoom = Math.min(FIT_MAX, (scroller.clientWidth - padX) / shown.drawing.width,
                                (scroller.clientHeight - padY) / shown.drawing.height);
            }
            return zoom;
        }

        function blockRect(id)
        {
            const block  = blockElement(id);
            let   result = null;

            if (block !== null)
            {
                const box  = block.querySelector(".flow-shape").getBoundingClientRect();
                const base = canvas.getBoundingClientRect();

                result = { left: box.left - base.left, top: box.top - base.top, width: box.width, height: box.height };
            }
            return result;
        }

        function reveal(id)
        {
            const rect = blockRect(id);

            if (rect !== null)
            {
                const outX = rect.left < 0 || rect.left + rect.width > scroller.clientWidth;
                const outY = rect.top < 0 || rect.top + rect.height > scroller.clientHeight;

                if (outX || outY)
                {
                    scroller.scrollBy({
                        left: outX ? rect.left + rect.width / 2 - scroller.clientWidth / 2 : 0,
                        top:  outY ? rect.top + rect.height / 2 - scroller.clientHeight / 2 : 0,
                        behavior: "smooth"
                    });
                }
            }
        }

        return { show, fitZoom, blockRect, reveal, isDragging: () => gesture !== null && gesture.moved };
    }

    globalThis.FlowChartView = { create };
})();
