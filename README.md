# flowgen

Генератор блок-схем алгоритмов по исходному коду на языке C:

`.c -> flowgen.exe(core) -> JSON -> visualizer -> svg/tex export`.

[Сборка/зависимости](#Сборка) · [Способы запуска](#способы-запуска) · [Устройство проекта](#устройство-проекта)

**Состояние проекта.** 

Создана файловая структура проекта. 
Эталонный makefile со всеми необходимыми целями на основе прототипа. 
Test.h       - макросы тестировки
test_harness - проверка макросов

## Сборка

Windows: MSYS2, среда **MINGW64** (терминал «MSYS2 MINGW64»). Нужные пакеты:
```
pacman -S --needed mingw-w64-x86_64-gcc make diffutils git
```
Для сборки tex/svg без открытия визуализатора нужна node.js:
`powershell`
```
winget install OpenJS.NodeJS.LTS 
```
или любым удобным способом. 

### Makefile

Команды выполняются из корня репозитория.

```sh
# Сборка и справка
make                             # сборка build/flowgen или build/flowgen.exe под Windows
make all                         # = make
make help                        # echo всех целей make
make clean                       # удалить build/ и файлов JSON, SVG, TeX из examples/

# Тесты
make test                        # тесты ядра: модульные и интеграционные, если есть входные .c
make unit-test                   # все модульные тесты из tests/core/unit/
make integration-test            # сравнение вывода CLI с эталонными JSON из tests/core/integration/
make test-< имя модуля >         # отдельный запуск тестов 
make test-vis                    # тесты визуализатора из tests/visualizer/unit/ (нужен Node.js)

# Генерация схем из исходного кода
make json FILE=example.c         # JSON рядом с исходным .c
make svg FILE=example.c          # JSON и отдельный SVG для каждой разобранной функции
make tex FILE=example.c          # JSON и один документ LaTeX со схемами функций файла

# Экспорт из готового JSON
make svg-json DIR=examples       # SVG для всех готовых JSON в examples/
make tex-json DIR=examples       # отдельный документ LaTeX для каждого JSON в examples/
make svg-json DIR=examples OUT=out  # SVG из готовых JSON с выводом в out/

# Браузер и приложение
make dev                         # локальный сервер, который вызывает ядро из браузера
make app-run                     # запуск приложения Neutralino в режиме разработки
make app                         # сборка Windows-поставки в dist/ и ZIP, если доступен zip
make app-files                   # служебная подготовка ресурсов и ядра для app-run и app
```

Цели `json`, `svg` и `tex` принимают несколько исходников через `FILE="examples/*.c"`. Для целей `svg-json` и `tex-json` параметр `OUT` необязателен. По умолчанию результат записывается рядом с входными JSON.

## Способы запуска

| Режим | Как открыть 
|---|---|
| **Приложение Windows** | Запусти установленный FlowGen-win64. Для сборки из исходников - `make app`. | 
| **В браузере с ядром** | Запусти `make dev` и открой адрес из терминала. Нужен Node.js. | 
| **В браузере без сервера** | Открой `visualizer/index.html` как обычный файл. | 
| **Из терминала** | Сначала парсинг в json через ядро. Затем svg/tex через node(см. команды ниже) |
```
./build/flowgen.exe "file.c"
node visualizer/tools/flowsvg.js "file.json" --svg --tex
```
## Устройство проекта

Ядро на C разбирает исходный код и записывает промежуточное представление в JSON. Визуализатор читает JSON, рассчитывает расположение блоков и линий, показывает схему и экспортирует её в SVG или LaTeX/TikZ. Приложение Neutralino запускает ядро и открывает визуализатор в одном окне.

| Путь | Содержимое |
|---|---|
| `core/src/` | Модули ядра на C и точка входа командной строки `main.c`. |
| `visualizer/` | Страница визуализатора, стили и правила оформления блок-схем. |
| `visualizer/core/` | Чтение JSON, раскладка блоков и линий, формирование SVG и TeX. |
| `visualizer/app/` | Состояние схемы, история правок, связь блоков со строками исходного кода. |
| `visualizer/ui/` | Интерфейс редактора, просмотр кода и диалог экспорта. |
| `visualizer/platform/` | Адаптеры для Neutralino, браузера с локальным сервером и открытия готового JSON. |
| `visualizer/tools/` | Локальный сервер разработки и консольный экспортёр `flowsvg.js`. |
| `app/` | Конфигурация Neutralino и подготовленные ресурсы настольного приложения. |
| `tests/unit/` | Модульные тесты на C и общие тестовые макросы. |
| `tests/integration/` | Пары `.c` и `.json` для проверки ядра целиком через командную строку. |
| `tests/visualizer/` | Тесты визуализатора на JavaScript. |
| `tests/ir/` | Готовые JSON для проверки визуализатора. |
| `examples/` | Примеры исходного C-кода, на которых можно попробовать FlowGen. |
| `Makefile` | Команды сборки, тестирования, запуска и экспорта. |
| `flowgen.iss` | Сценарий сборки Windows-установщика в Inno Setup. |

При сборке ядро и тестовые программы записываются в `build/`. Команда `make app` готовит файлы приложения в `app/dist/Flowgen/` и формирует Windows-поставку в корневом `dist/`.
