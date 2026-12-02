# Цели make
#   all (по умолчанию), help, clean
#   test, unit-test, integration-test, test-<имя>, test-vis
#   dev, app, app-run, app-files (служебная)
#   json, svg, tex, svg-json, tex-json

# --- Настройки сборки ---
ifeq ($(origin CC),default)
    CC := gcc
endif
AR       ?= ar
NODE     ?= node
CFLAGS   := -std=c11 -Wall -Wextra -pedantic
DEPFLAGS := -MMD -MP

ifeq ($(OS),Windows_NT)
    EXE := .exe
else
    EXE :=
endif

SRC_DIR   := core/src
UNIT_DIR  := tests/core/unit
INTEG_DIR := tests/core/integration
VIS_TESTS := tests/visualizer/unit
FLOWSVG   := visualizer/tools/flowsvg.js
DEVSERVER := visualizer/tools/dev-server.js
BUILD     := build

CORE_SRCS := $(filter-out $(SRC_DIR)/main.c,$(wildcard $(SRC_DIR)/*.c))
CORE_OBJS := $(patsubst $(SRC_DIR)/%.c,$(BUILD)/core/%.o,$(CORE_SRCS))
LIB       := $(BUILD)/libflowcore.a
MAIN_OBJ  := $(BUILD)/core/main.o
FLOWGEN   := $(BUILD)/flowgen$(EXE)

TEST_SRCS  := $(wildcard $(UNIT_DIR)/test_*.c)
TEST_OBJS  := $(patsubst $(UNIT_DIR)/%.c,$(BUILD)/tests/%.o,$(TEST_SRCS))
TEST_BINS  := $(patsubst $(UNIT_DIR)/%.c,$(BUILD)/tests/%$(EXE),$(TEST_SRCS))
INTEG_SRCS := $(wildcard $(INTEG_DIR)/*.c)

.PHONY: all help test unit-test integration-test test-vis dev json svg tex svg-json tex-json clean app-files app-run app

.SECONDARY: $(TEST_OBJS)

# --- Цель по умолчанию и справка ---
all: $(FLOWGEN)

help:
	@echo "make                   сборка $(FLOWGEN)"
	@echo "make test              тесты ядра: модульные и интеграционные"
	@echo "make unit-test         только модульные тесты ядра"
	@echo "make integration-test  только интеграционные тесты ядра"
	@echo "make test-<модуль>     тесты одного модуля ядра, доступны:"
	@for t in $(patsubst $(UNIT_DIR)/test_%.c,%,$(TEST_SRCS)); do echo "                         make test-$$t"; done
	@echo "make test-vis          тесты визуализатора (нужен Node.js)"
	@echo "make dev               сервер разработки на 127.0.0.1 (нужен Node.js)"
	@echo "make json FILE=x.c     JSON рядом с x.c; несколько файлов: FILE=\"examples/*.c\""
	@echo "make svg FILE=x.c      JSON и SVG-схемы функций рядом с x.c (нужен Node.js)"
	@echo "make tex FILE=x.c      JSON и документ LaTeX со всеми схемами x.c (нужен Node.js)"
	@echo "make svg-json DIR=d    SVG-схемы для всех готовых JSON папки d, без ядра; OUT=папка — куда (нужен Node.js)"
	@echo "make tex-json DIR=d    документ LaTeX для каждого готового JSON папки d, без ядра; OUT=папка — куда"
	@echo "make app-run           приложение Neutralino в режиме разработки (нужна утилита neu)"
	@echo "make app               поставка $(PACKAGE)/ и архив .zip: приложение, ядро, резервный режим"
	@echo "make clean             удаление $(BUILD)/, JSON, SVG и TeX из examples/"

# --- Сборка ядра ---

$(FLOWGEN): $(MAIN_OBJ) $(LIB)
	$(CC) $(CFLAGS) -o $@ $^

$(LIB): $(CORE_OBJS)
	@mkdir -p $(dir $@)
	rm -f $@
	$(AR) rcs $@ $^

$(BUILD)/core/%.o: $(SRC_DIR)/%.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) $(DEPFLAGS) -c $< -o $@

# --- Тесты ядра ---

$(BUILD)/tests/%.o: $(UNIT_DIR)/%.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) $(DEPFLAGS) -I$(SRC_DIR) -I$(UNIT_DIR) -c $< -o $@

$(BUILD)/tests/%$(EXE): $(BUILD)/tests/%.o $(LIB)
	$(CC) $(CFLAGS) -o $@ $^

test: unit-test

ifneq ($(INTEG_SRCS),)
test: integration-test
endif

unit-test: $(TEST_BINS)
	@failed=0; \
	for t in $(TEST_BINS); do \
	    $$t || failed=1; \
	done; \
	if [ $$failed -ne 0 ]; then echo "UNIT TESTS: FAILED"; exit 1; fi; \
	echo "UNIT TESTS: OK"

test-%: $(BUILD)/tests/test_%$(EXE)
	./$<

integration-test: $(if $(INTEG_SRCS),$(FLOWGEN))
	@if [ -z "$(INTEG_SRCS)" ]; then echo "INTEGRATION TESTS: SKIPPED (нет входных .c)"; exit 0; fi; \
	mkdir -p $(BUILD)/integration || exit 1; \
	failed=0; count=0; \
	for src in $(INTEG_SRCS); do \
	    name=$$(basename $$src .c); \
	    expected=$(INTEG_DIR)/$$name.json; \
	    actual=$(BUILD)/integration/$$name.json; \
	    piped=$(BUILD)/integration/$$name.stdout.json; \
	    count=$$((count + 1)); \
	    ./$(FLOWGEN) $$src -o $$actual 2>/dev/null; \
	    ./$(FLOWGEN) $$src -o - > $$piped 2>/dev/null; \
	    if cmp -s $$expected $$actual && cmp -s $$expected $$piped; then \
	        echo "PASS  $$name"; \
	    else \
	        echo "FAIL  $$name"; diff $$expected $$actual | head -20; \
	        cmp $$expected $$piped; failed=1; \
	    fi; \
	done; \
	if [ $$failed -ne 0 ]; then echo "INTEGRATION TESTS: FAILED"; exit 1; fi; \
	echo "INTEGRATION TESTS: OK ($$count)"

# --- Тесты визуализатора и браузерный запуск ---

NEED_NODE = @command -v $(NODE) >/dev/null 2>&1 || \
	{ echo "не найден Node.js: pacman -S mingw-w64-x86_64-nodejs"; exit 3; }

test-vis:
	$(NEED_NODE)
	$(NODE) --test "$(VIS_TESTS)/*.test.js"

dev: $(FLOWGEN)
	$(NEED_NODE)
	$(NODE) $(DEVSERVER) --flowgen $(FLOWGEN)

# --- Сборка и запуск Neutralino ---

VERSION   := 0.2.0
APP_DIR   := app
APP_RES   := $(APP_DIR)/resources
APP_LIB   := $(APP_RES)/js/neutralino.js
PACKAGE   := dist/flowgen-$(VERSION)
VIS_PARTS := $(addprefix visualizer/,index.html style.css rules.js core app ui platform icons)

NEED_NEU = @command -v neu >/dev/null 2>&1 || \
	{ echo "не найдена утилита neu: npm install -g @neutralinojs/neu"; exit 3; }

app-files: $(FLOWGEN)
	$(NEED_NEU)
	@if [ ! -f $(APP_LIB) ]; then \
	    echo "нет библиотеки Neutralino: neu update скачивает её"; \
	    (cd $(APP_DIR) && neu update) || true; \
	    test -f $(APP_LIB) || { echo "neu update не скачал $(APP_LIB)"; exit 3; }; \
	fi
	rm -rf $(addprefix $(APP_RES)/,$(notdir $(VIS_PARTS)))
	cp -r $(VIS_PARTS) $(APP_RES)/
	cp $(FLOWGEN) $(APP_DIR)/

app-run: app-files
	cd $(APP_DIR) && neu run

app: app-files
	@rm -rf $(APP_DIR)/dist $(PACKAGE) 2>/dev/null || \
	    { echo "не удалось удалить прошлую сборку: закройте запущенный Flowgen (и паузу синхронизации OneDrive)"; exit 3; }
	@status=0; (cd $(APP_DIR) && neu build) || status=$$?; \
	if [ "$$status" -ne 0 ]; then \
	    if [ "$(OS)" = "Windows_NT" ] && [ "$$status" -eq 5 ] && \
	       [ -s "$(APP_DIR)/dist/Flowgen/Flowgen-win_x64.exe" ] && \
	       [ -s "$(APP_DIR)/dist/Flowgen/resources.neu" ]; then \
	        echo "neu build вернул 5, но файлы Windows-пакета созданы; продолжаем упаковку"; \
	    else \
	        echo "neu build завершился с кодом $$status" >&2; exit "$$status"; \
	    fi; \
	fi
	cp "$(FLOWGEN)" "$(APP_DIR)/dist/Flowgen/$(notdir $(FLOWGEN))"
	mkdir -p $(PACKAGE)/visualizer
	for f in $(APP_DIR)/dist/Flowgen/*; do \
	    case "$$f" in *-linux_*|*-mac_*) ;; *) cp -r "$$f" $(PACKAGE)/ ;; esac; \
	done
	cp $(FLOWGEN) $(PACKAGE)/
	cp -r $(VIS_PARTS) $(PACKAGE)/visualizer/
	cp $(APP_DIR)/README.txt "$(PACKAGE)/README.txt"
	@if command -v zip >/dev/null 2>&1; then \
	    rm -f $(PACKAGE).zip; (cd dist && zip -qr flowgen-$(VERSION).zip flowgen-$(VERSION)) && \
	    echo "готово: $(PACKAGE).zip"; \
	else \
	    echo "готово: $(PACKAGE)/ (для архива .zip: pacman -S zip)"; \
	fi

# --- Генерация JSON и экспорт схем ---

define for_each_c
	@test -n "$(FILE)" || \
	    { echo "укажите файлы: make $@ FILE=examples/программа.c  (несколько: FILE=\"examples/*.c\")"; exit 3; }
	@status=0; \
	for src in $(FILE); do \
	    if [ "$${src%.c}" = "$$src" ]; then \
	        echo "$$src: пропущен — нужен файл .c"; rc=3; \
	    elif [ ! -f "$$src" ]; then \
	        echo "$$src: нет такого файла"; rc=3; \
	    else \
	        ./$(FLOWGEN) "$$src"; rc=$$?; \
	        if [ $$rc -le 1 ] && [ -n "$(1)" ]; then $(1) "$${src%.c}.json"; rc=$$?; fi; \
	    fi; \
	    if [ $$rc -gt 1 ] && [ $$rc -gt $$status ]; then status=$$rc; fi; \
	done; \
	exit $$status
endef

define for_each_json
	@test -n "$(DIR)" || { echo "укажите папку: make $@ DIR=examples  (куда сложить: OUT=папка)"; exit 3; }
	@test -d "$(DIR)" || { echo "$(DIR): нет такой папки"; exit 3; }
	@$(if $(OUT),mkdir -p "$(OUT)")
	@status=0; count=0; \
	for src in "$(DIR)"/*.json; do \
	    if [ -f "$$src" ]; then \
	        count=$$((count + 1)); \
	        $(1) "$$src" $(if $(OUT),-o "$(OUT)"); rc=$$?; \
	        if [ $$rc -gt 1 ] && [ $$rc -gt $$status ]; then status=$$rc; fi; \
	    fi; \
	done; \
	if [ $$count -eq 0 ]; then echo "$(DIR): нет файлов .json"; status=3; fi; \
	exit $$status
endef

json: $(FLOWGEN)
	$(call for_each_c,)

svg: $(FLOWGEN)
	$(NEED_NODE)
	$(call for_each_c,$(NODE) $(FLOWSVG))

tex: $(FLOWGEN)
	$(NEED_NODE)
	$(call for_each_c,$(NODE) $(FLOWSVG) --tex)

svg-json:
	$(NEED_NODE)
	$(call for_each_json,$(NODE) $(FLOWSVG))

tex-json:
	$(NEED_NODE)
	$(call for_each_json,$(NODE) $(FLOWSVG) --tex)

# --- Очистка ---
clean:
	rm -rf $(BUILD)
	rm -f examples/*.json examples/*.svg examples/*.tex
# Очистка Neutralino: (кроме конфигурации и README)
	rm -rf dist
	@if [ -d "$(APP_DIR)" ]; then \
	    find "$(APP_DIR)" -mindepth 1 -maxdepth 1 \
	        ! -name 'neutralino.config.json' ! -name 'README.txt' ! -name '.gitignore' \
	        -exec rm -rf -- {} +; \
	fi

# --- Зависимости от заголовков ---
-include $(CORE_OBJS:.o=.d) $(MAIN_OBJ:.o=.d) $(TEST_OBJS:.o=.d)
