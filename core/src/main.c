/*
 * Прототип: main — разбор аргументов командной строки и последовательный
 * вызов модулей ядра: source → lexer → parser → json_writer.
 * Сам ничего не разбирает: только вызывает модули, печатает сообщения
 * и возвращает код завершения.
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
#  include <windows.h>   // SetConsoleOutputCP: русский текст в консоли
#  include <io.h>        // _setmode, _fileno
#  include <fcntl.h>     // _O_BINARY
#endif

#define FLOWGEN_VERSION "0.0-prototype"

// Коды завершения программы
enum
{
    EXIT_ALL_OK     = 0,   // все функции разобраны
    EXIT_PARTIAL    = 1,   // JSON создан, у части функций ошибки
    EXIT_FILE_ERROR = 2,   // ошибка уровня файла, JSON не создан
    EXIT_USAGE      = 3    // неверные аргументы командной строки
};

#define ARGS_CONTINUE (-1)   // parse_args: аргументы в порядке, работаем дальше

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

/* Разбирает аргументы в opt. Возвращает ARGS_CONTINUE, если можно работать дальше,
 * иначе — код завершения программы (после справки, версии или ошибки в аргументах). */
static int parse_args(int argc, char **argv, Options *opt)
{
    memset(opt, 0, sizeof *opt);

    for (int i = 1; i < argc; i++)
    {
        const char *a = argv[i];

        if (strcmp(a, "-h") == 0 || strcmp(a, "--help") == 0)
        {
            print_usage(stdout);
            return EXIT_ALL_OK;
        }
        else if (strcmp(a, "--version") == 0)
        {
            printf("flowgen %s, формат JSON версии %d\n", FLOWGEN_VERSION, JSON_FORMAT_VERSION);
            return EXIT_ALL_OK;
        }
        else if (strcmp(a, "--no-warnings") == 0)
        {
            opt->no_warnings = 1;
        }
        else if (strcmp(a, "-o") == 0)
        {
            if (i + 1 >= argc || opt->output != NULL) return usage_error();
            opt->output = argv[++i];
        }
        else if (a[0] == '-' && a[1] != '\0')
        {
            fprintf(stderr, "неизвестный параметр: %s\n", a);
            return usage_error();
        }
        else if (opt->input == NULL)
        {
            opt->input = a;
        }
        else
        {
            return usage_error();   // второй входной файл
        }
    }

    if (opt->input == NULL) return usage_error();
    return ARGS_CONTINUE;
}

/* "dir/sum.c" -> "dir/sum.json"; "noext" -> "noext.json".
 * Результат освобождает вызывающий через free; NULL — нет памяти. */
static char *default_output_name(const char *input)
{
    const char *base = input;
    for (const char *p = input; *p != '\0'; p++)
    {
        if (*p == '/' || *p == '\\') base = p + 1;
    }

    // Точку ищем только в имени файла: в "my.dir/file" расширения нет
    const char *dot = NULL;
    for (const char *p = base; *p != '\0'; p++)
    {
        if (*p == '.') dot = p;
    }

    size_t stem = dot != NULL
                  ? (size_t)(dot - input)
                  : strlen(input);

    char *out = malloc(stem + sizeof ".json");
    if (out == NULL) return NULL;

    memcpy(out, input, stem);
    memcpy(out + stem, ".json", sizeof ".json");
    return out;
}

int main(int argc, char **argv)
{
    static WarningList warnings;   // ~20 КБ — не на стеке

#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);
#endif

    Options opt;
    int     rc = parse_args(argc, argv, &opt);
    if (rc != ARGS_CONTINUE) return rc;

    // Всё, что нужно освободить, объявлено до первого перехода к cleanup
    Diagnostic  err;
    SourceFile  src      = {0};
    TokenArray  tokens   = {0};
    Program    *program  = NULL;
    char       *out_name = NULL;
    FILE       *out      = NULL;

    diag_clear(&err);
    warning_list_init(&warnings);

    // 1. Загрузка файла
    if (source_load(&src, opt.input, &err) != 0)
    {
        diag_print(stderr, DIAG_ERROR, opt.input, NULL, err.line, err.message);
        return EXIT_FILE_ERROR;
    }

    // 2. Лексический анализ
    if (lexer_tokenize(src.text, src.length, &tokens, &err) != 0)
    {
        diag_print(stderr, DIAG_ERROR, src.name, NULL, err.line, err.message);
        rc = EXIT_FILE_ERROR;
        goto cleanup;
    }

    // 3. Синтаксический анализ
    program = program_new(src.name);
    if (program == NULL)
    {
        diag_print(stderr, DIAG_ERROR, src.name, NULL, 0, "недостаточно памяти");
        rc = EXIT_FILE_ERROR;
        goto cleanup;
    }
    if (parse_program(&tokens, program, opt.no_warnings ? NULL : &warnings, &err) != 0)
    {
        diag_print(stderr, DIAG_ERROR, src.name, NULL, err.line, err.message);
        rc = EXIT_FILE_ERROR;
        goto cleanup;
    }

    // 4. Запись JSON
    int         to_stdout = opt.output != NULL && strcmp(opt.output, "-") == 0;
    const char *out_shown;

    if (to_stdout)
    {
        out       = stdout;
        out_shown = "stdout";
#ifdef _WIN32
        _setmode(_fileno(stdout), _O_BINARY);   // иначе Windows заменит \n на \r\n
#endif
    }
    else
    {
        if (opt.output == NULL)
        {
            out_name = default_output_name(opt.input);
            if (out_name == NULL)
            {
                diag_print(stderr, DIAG_ERROR, src.name, NULL, 0, "недостаточно памяти");
                rc = EXIT_FILE_ERROR;
                goto cleanup;
            }
        }
        out_shown = out_name != NULL ? out_name : opt.output;

        out = fopen(out_shown, "wb");   // двоичный режим: \n не превращается в \r\n
        if (out == NULL)
        {
            diag_print(stderr, DIAG_ERROR, src.name, NULL, 0, "не удалось создать выходной файл");
            rc = EXIT_FILE_ERROR;
            goto cleanup;
        }
    }

    int write_failed = json_write_program(out, program) != 0;
    if (to_stdout)
        write_failed |= fflush(out) != 0;
    else
        write_failed |= fclose(out) != 0;
    out = NULL;

    if (write_failed)
    {
        if (!to_stdout) remove(out_shown);   // недописанный файл не оставляем
        diag_print(stderr, DIAG_ERROR, src.name, NULL, 0, "ошибка записи JSON");
        rc = EXIT_FILE_ERROR;
        goto cleanup;
    }

    // 5. Сообщения: ошибки функций, затем предупреждения, затем итог
    size_t ok_count = 0;
    for (const Function *f = program->head; f != NULL; f = f->next)
    {
        if (f->status == FUNC_ERROR)
            diag_print(stderr, DIAG_ERROR, src.name, f->name, f->error_line, f->error_message);
        else
            ok_count++;
    }

    size_t warn_count = 0;
    if (!opt.no_warnings)
    {
        for (size_t i = 0; i < warnings.count; i++)
        {
            diag_print(stderr, DIAG_WARNING, src.name, warnings.items[i].function,
                       warnings.items[i].line, warnings.items[i].message);
        }
        if (warnings.dropped > 0)
            fprintf(stderr, "%s: ещё %zu предупреждений не показано\n", src.name, warnings.dropped);

        warn_count = warnings.count + warnings.dropped;
    }

    fprintf(stderr, "%s: схем построено: %zu из %zu, предупреждений: %zu → %s\n",
            src.name, ok_count, program->count, warn_count, out_shown);

    rc = ok_count == program->count
         ? EXIT_ALL_OK
         : EXIT_PARTIAL;

cleanup:
    // Единственное место освобождения ресурсов: сюда приходят и успех, и ошибки
    if (out != NULL && out != stdout) fclose(out);
    free(out_name);
    program_free(program);
    token_array_free(&tokens);   // токены ссылаются на текст — освобождаются раньше него
    source_free(&src);
    return rc;
}
