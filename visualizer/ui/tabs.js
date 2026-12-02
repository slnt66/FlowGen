"use strict";

(function ()
{
    const SCROLL_STEP = 0.8;

    function button(className, label, text)
    {
        const node = document.createElement("button");

        node.type = "button";
        node.className = className;
        node.setAttribute("aria-label", label);
        node.title = label;
        node.textContent = text;
        return node;
    }

    function errorDot(tab)
    {
        const dot = document.createElement("span");

        dot.className = "tab-error";
        dot.setAttribute("aria-label", tab.state === "error" ? "ошибка" : "данные повреждены");
        return dot;
    }

    function create(bar, strip, handlers)
    {
        const left  = button("tabs-scroll tabs-scroll-left", "Прокрутить влево", "‹");
        const right = button("tabs-scroll tabs-scroll-right", "Прокрутить вправо", "›");
        const more  = button("tabs-more", "Все функции", "▾");
        const menu  = document.createElement("div");
        let   shownKey = null;
        let   activeIndex = null;

        menu.className = "tabs-menu";
        menu.setAttribute("role", "listbox");
        menu.hidden = true;
        strip.before(left);
        strip.after(right, more, menu);

        strip.addEventListener("wheel", event =>
        {
            if (strip.scrollWidth > strip.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX))
            {
                event.preventDefault();
                strip.scrollLeft += event.deltaY;
            }
        }, { passive: false });
        strip.addEventListener("scroll", () => updateArrows());
        left.addEventListener("click", () => strip.scrollBy({ left: -strip.clientWidth * SCROLL_STEP, behavior: "smooth" }));
        right.addEventListener("click", () => strip.scrollBy({ left: strip.clientWidth * SCROLL_STEP, behavior: "smooth" }));
        more.addEventListener("click", () => { menu.hidden = !menu.hidden; });
        document.addEventListener("pointerdown", event =>
        {
            if (!menu.hidden && !menu.contains(event.target) && event.target !== more)
                menu.hidden = true;
        });
        menu.addEventListener("keydown", event =>
        {
            if (event.key === "Escape")
                menu.hidden = true;
        });
        new ResizeObserver(() => updateArrows()).observe(strip);

        function updateArrows()
        {
            const overflow = strip.scrollWidth > strip.clientWidth + 1;

            bar.classList.toggle("tabs-overflow", overflow);
            left.disabled  = strip.scrollLeft <= 0;
            right.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
        }

        function tabElement(tab)
        {
            const node = document.createElement("button");

            node.type = "button";
            node.className = "tab";
            node.dataset.index = String(tab.index);
            node.setAttribute("role", "tab");
            node.textContent = tab.name;
            if (tab.state !== "ok")
                node.append(errorDot(tab));
            node.addEventListener("click", () => handlers.onSelect(tab.index));
            return node;
        }

        function menuElement(tab)
        {
            const node = document.createElement("button");

            node.type = "button";
            node.className = "tabs-menu-item";
            node.dataset.index = String(tab.index);
            node.setAttribute("role", "option");
            node.textContent = tab.name;
            if (tab.state !== "ok")
                node.append(errorDot(tab));
            node.addEventListener("click", () =>
            {
                menu.hidden = true;
                handlers.onSelect(tab.index);
            });
            return node;
        }

        function revealActive()
        {
            const node = strip.querySelector(".tab[aria-selected=true]");

            if (node !== null)
            {
                const from = node.offsetLeft;
                const to   = from + node.offsetWidth;

                if (from < strip.scrollLeft)
                    strip.scrollTo({ left: from - 24, behavior: "smooth" });
                else if (to > strip.scrollLeft + strip.clientWidth)
                    strip.scrollTo({ left: to - strip.clientWidth + 24, behavior: "smooth" });
            }
        }

        function update(tabs)
        {
            const key    = JSON.stringify(tabs.map(t => [t.index, t.name, t.state]));
            const active = tabs.find(t => t.active);
            const index  = active !== undefined ? active.index : null;

            if (key !== shownKey)
            {
                strip.replaceChildren(...tabs.map(tabElement));
                menu.replaceChildren(...tabs.map(menuElement));
                strip.scrollLeft = 0;
                shownKey = key;
                activeIndex = undefined;
            }
            if (index !== activeIndex)
            {
                [...strip.children, ...menu.children].forEach(node =>
                {
                    const selected = node.dataset.index === String(index);

                    node.setAttribute(node.classList.contains("tab") ? "aria-selected" : "aria-current", String(selected));
                });
                activeIndex = index;
                revealActive();
            }
            more.hidden = tabs.length < 2;
            more.textContent = `${tabs.length} ▾`;
            updateArrows();
        }

        return { update };
    }

    globalThis.FlowTabs = { create };
})();
