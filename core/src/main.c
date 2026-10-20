/*
 * Прототип: разбор аргументов и последовательный вызов модулей ядра
 * (source → lexer → parser → json_writer); сам ничего не разбирает.
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "diagnostics.h"
#include "json_writer.h"
#include "lexer.h"
#include "model.h"
#include "parser.h"
#include "source.h"

#ifdef _WIN32
#  define WIN32_LEAN_AND_MEAN
#  include <windows.h>
#  include <io.h>
#  include <fcntl.h>
#endif

#define FLOWGEN_VERSION "0.0-prototype"

enum
{
    EXIT_ALL_OK     = 0,   // все функции разобраны
    EXIT_PARTIAL    = 1,   // JSON создан, у части функций ошибки
    EXIT_FILE_ERROR = 2,   // JSON не создан
    EXIT_USAGE      = 3
};

#define ARGS_CONTINUE (-1)

typedef struct
{
    const char *input;
    const char *output;       // NULL — рядом с входным файлом, "-" — stdout
    int         no_warnings;
} Options;

static void print_usage(FILE *out)
{
    fputs("Использование:\n"
          "  flowgen <файл.c> [-o <файл.json>] [--no-warnings]\n"
          "  flowgen -h | --help\n"
          "  flowgen --version\n"
          "  -o -  — записать JSON в stdout\n", out);
}

static int usage_error(void)
{
    print_usage(stderr);
    return EXIT_USAGE;
}

// ARGS_CONTINUE — можно работать дальше, иначе — код завершения программы
static int parse_args(int argc, char **argv, Options *opt)
{
    int rc = ARGS_CONTINUE;

    memset(opt, 0, sizeof *opt);

    for (int i = 1; i < argc && rc == ARGS_CONTINUE; i++)
    {
        const char *a = argv[i];

        if (strcmp(a, "-h") == 0 || strcmp(a, "--help") == 0)
        {
            print_usage(stdout);
            rc = EXIT_ALL_OK;
        }
        else if (strcmp(a, "--version") == 0)
        {
            printf("flowgen %s, формат JSON версии %d\n", FLOWGEN_VERSION, JSON_FORMAT_VERSION);
            rc = EXIT_ALL_OK;
        }
        else if (strcmp(a, "--no-warnings") == 0)
        {
            opt->no_warnings = 1;
        }
        else if (strcmp(a, "-o") == 0 && i + 1 < argc && opt->output == NULL)
        {
            opt->output = argv[++i];
        }
        else if (a[0] == '-' && a[1] != '\0')
        {
            fprintf(stderr, "неверный параметр: %s\n", a);
            rc = usage_error();
        }
        else if (opt->input == NULL)
        {
            opt->input = a;
        }
        else
        {
            rc = usage_error();   // второй входной файл
        }
    }

    if (rc == ARGS_CONTINUE && opt->input == NULL) rc = usage_error();
    return rc;
}

// Имя файла без каталогов: в JSON не должно попадать, откуда запускали программу
static const char *file_name(const char *path)
{
    const char *base = path;

    for (const char *p = path; *p != '\0'; p++)
    {
        if (*p == '/' || *p == '\\') base = p + 1;
    }
    return base;
}

// "dir/sum.c" -> "dir/sum.json"; "noext" -> "noext.json". Освобождает вызывающий.
static char *default_output_name(const char *input)
{
    const char *dot = NULL;   // точка ищется только в имени: в "my.dir/file" расширения нет

    for (const char *p = file_name(input); *p != '\0'; p++)
    {
        if (*p == '.') dot = p;
    }

    size_t stem = dot != NULL
                  ? (size_t)(dot - input)
                  : strlen(input);

    char *out = malloc(stem + sizeof ".json");
    if (out != NULL)
    {
        memcpy(out, input, stem);
        memcpy(out + stem, ".json", sizeof ".json");
    }
    return out;
}

// path "-" — stdout. 0 — успех; -1 — ошибка, причина в err, недописанный файл удалён.
static int write_json(const char *path, const Program *program, Diagnostic *err)
{
    int   to_stdout = strcmp(path, "-") == 0;
    FILE *out       = to_stdout ? stdout : fopen(path, "wb");   // "wb": байты одинаковы везде
    int   rc        = 0;

#ifdef _WIN32
    if (to_stdout) _setmode(_fileno(stdout), _O_BINARY);   // иначе Windows заменит \n на \r\n
#endif

    if (out == NULL)
    {
        diag_set(err, 0, "не удалось создать выходной файл");
        rc = -1;
    }
    else
    {
        int failed = json_write_program(out, program) != 0;

        // Ошибка записи может проявиться только при сбросе буфера или закрытии
        if (to_stdout)
            failed = fflush(out) != 0 || failed;
        else
            failed = fclose(out) != 0 || failed;

        if (failed)
        {
            if (!to_stdout) remove(path);
            diag_set(err, 0, "ошибка записи JSON");
            rc = -1;
        }
    }
    return rc;
}

// Ошибки функций, предупреждения и итог; возвращает код завершения программы
static int report(const char *input, const Program *program, const WarningList *warnings,
                  const char *path)
{
    size_t ok_count = 0;

    for (const Function *f = program->head; f != NULL; f = f->next)
    {
        if (f->status == FUNC_ERROR)
            diag_print(stderr, DIAG_ERROR, input, f->name, f->error_line, f->error_message);
        else
            ok_count++;
    }

    size_t warn_count = 0;
    if (warnings != NULL)
    {
        for (size_t i = 0; i < warnings->count; i++)
        {
            diag_print(stderr, DIAG_WARNING, input, warnings->items[i].function,
                       warnings->items[i].line, warnings->items[i].message);
        }
        if (warnings->dropped > 0)
            fprintf(stderr, "%s: ещё %zu предупреждений не показано\n", input, warnings->dropped);

        warn_count = warnings->count + warnings->dropped;
    }

    fprintf(stderr, "%s: схем построено: %zu из %zu, предупреждений: %zu → %s\n",
            input, ok_count, program->count, warn_count,
            strcmp(path, "-") == 0 ? "stdout" : path);

    return ok_count == program->count
           ? EXIT_ALL_OK
           : EXIT_PARTIAL;
}

/* Весь конвейер для одного файла; возвращает код завершения программы.
 * Каждый шаг выполняется, только если предыдущие прошли успешно. */
static int run(const Options *opt, WarningList *warnings)
{
    Diagnostic  err;
    SourceFile  src          = {0};
    TokenArray  tokens       = {0};
    Program    *program      = NULL;
    char       *default_name = NULL;
    const char *path         = opt->output;
    int         ok           = 1;

    diag_clear(&err);
    if (warnings != NULL) warning_list_init(warnings);

    ok = source_load(&src, opt->input, &err) == 0;
    if (ok) ok = lexer_tokenize(src.text, src.length, &tokens, &err) == 0;

    if (ok)
    {
        program = program_new(file_name(src.name));
        ok      = program != NULL;
        if (!ok) diag_set(&err, 0, "недостаточно памяти");
    }
    if (ok) ok = parse_program(&tokens, program, warnings, &err) == 0;

    if (ok && path == NULL)
    {
        default_name = default_output_name(opt->input);
        path         = default_name;
        ok           = path != NULL;
        if (!ok) diag_set(&err, 0, "недостаточно памяти");
    }
    if (ok) ok = write_json(path, program, &err) == 0;

    int rc = EXIT_FILE_ERROR;
    if (ok)
        rc = report(opt->input, program, warnings, path);
    else
        diag_print(stderr, DIAG_ERROR, opt->input, NULL, err.line, err.message);

    free(default_name);
    program_free(program);
    token_array_free(&tokens);   // токены ссылаются на текст — освобождаются раньше него
    source_free(&src);
    return rc;
}

int main(int argc, char **argv)
{
    static WarningList warnings;   // ~20 КБ — не на стеке

#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);
#endif

    Options opt;
    int     rc = parse_args(argc, argv, &opt);

    if (rc == ARGS_CONTINUE) rc = run(&opt, opt.no_warnings ? NULL : &warnings);

    return rc;
}
