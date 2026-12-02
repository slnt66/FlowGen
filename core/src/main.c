
#include <stdbool.h>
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

#define FLOWGEN_VERSION "0.1.0"

enum
{
    EXIT_ALL_OK     = 0,
    EXIT_PARTIAL    = 1,
    EXIT_FILE_ERROR = 2,
    EXIT_USAGE      = 3
};

#define ARGS_CONTINUE (-1)

typedef struct
{
    const char *input;
    const char *output;
    bool        no_warnings;
} Options;

static void print_usage(FILE *out)
{
    fputs("Использование:\n"
          "  flowgen <файл.c> [-o <файл.json>] [--no-warnings]\n"
          "  flowgen -h | --help\n"
          "  flowgen --version\n"
          "\n"
          "  -o <файл.json>   куда записать JSON (по умолчанию — рядом с файлом .c)\n"
          "  -o -             записать JSON в стандартный вывод\n"
          "  --no-warnings    не выводить предупреждения\n", out);
}

static int usage_error(const char *message, const char *arg)
{
    if (message != NULL) fprintf(stderr, "flowgen: %s%s\n", message, arg);
    print_usage(stderr);
    return EXIT_USAGE;
}

// Разбор аргументов
static int parse_args(int argc, char **argv, Options *opt)
{
    int rc = ARGS_CONTINUE;

    opt->input       = NULL;
    opt->output      = NULL;
    opt->no_warnings = false;

    for (int i = 1; i < argc && rc == ARGS_CONTINUE; i++)
    {
        const char *arg = argv[i];

        if (strcmp(arg, "-h") == 0 || strcmp(arg, "--help") == 0)
        {
            print_usage(stdout);
            rc = EXIT_ALL_OK;
        }
        else if (strcmp(arg, "--version") == 0)
        {
            printf("flowgen %s, формат JSON версии %d\n", FLOWGEN_VERSION, JSON_FORMAT_VERSION);
            rc = EXIT_ALL_OK;
        }
        else if (strcmp(arg, "--no-warnings") == 0)
            opt->no_warnings = true;
        else if (strcmp(arg, "-o") == 0 && i + 1 >= argc)
            rc = usage_error("после -o нужно имя файла", "");
        else if (strcmp(arg, "-o") == 0 && opt->output != NULL)
            rc = usage_error("параметр -o указан дважды", "");
        else if (strcmp(arg, "-o") == 0)
        {
            i++;
            opt->output = argv[i];
        }
        else if (arg[0] == '-' && arg[1] != '\0')
            rc = usage_error("неизвестный параметр: ", arg);
        else if (opt->input != NULL)
            rc = usage_error("указано больше одного входного файла: ", arg);
        else
            opt->input = arg;
    }

    if (rc == ARGS_CONTINUE && opt->input == NULL) rc = usage_error("не указан входной файл", "");
    return rc;
}

// Имя файла без каталогов
static const char *file_name(const char *path)
{
    const char *base = path;

    for (const char *c = path; *c != '\0'; c++)
    {
        if (*c == '/' || *c == '\\') base = c + 1;
    }
    return base;
}

static char *default_output_name(const char *input)
{
    const char *dot  = NULL;
    size_t      stem = 0;
    char       *out  = NULL;

    for (const char *c = file_name(input); *c != '\0'; c++)
    {
        if (*c == '.') dot = c;
    }

    stem = dot != NULL
           ? (size_t)(dot - input)
           : strlen(input);
    out = malloc(stem + sizeof ".json");
    if (out != NULL)
    {
        memcpy(out, input, stem);
        memcpy(out + stem, ".json", sizeof ".json");
    }
    return out;
}

// Запись JSON и диагностика
static int write_json(const char *path, const Program *program, Diagnostic *err)
{
    bool  to_stdout = strcmp(path, "-") == 0;
    FILE *out       = stdout;
    int   rc        = 0;

    if (to_stdout)
    {
#ifdef _WIN32
        _setmode(_fileno(stdout), _O_BINARY);   // Сохраняем LF в stdout на Windows
#endif
    }
    else
    {
        out = fopen(path, "wb");
    }

    if (out == NULL)
    {
        diag_set(err, 0, "не удалось создать выходной файл %s", path);
        rc = -1;
    }
    else
    {
        bool failed = json_write_program(out, program) != 0;

        // Ошибка записи может проявиться при сбросе буфера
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

static int report(const char *input, const Program *program, const WarningList *warnings,
                  const char *path)
{
    size_t ok_count   = 0;
    size_t warn_count = 0;

    for (const Function *f = program->head; f != NULL; f = f->next)
    {
        if (f->status == FUNC_ERROR)
            diag_print(stderr, DIAG_ERROR, input, f->name, f->error_line, f->error_message);
        else
            ok_count++;
    }

    if (warnings != NULL)
    {
        for (size_t i = 0; i < warnings->count; i++)
            diag_print(stderr, DIAG_WARNING, input, warnings->items[i].function,
                       warnings->items[i].line, warnings->items[i].message);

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

// Обработка одного входного файла
static int run(const Options *opt, WarningList *warnings)
{
    Diagnostic  err;
    SourceFile  src          = { NULL, NULL, 0 };
    TokenArray  tokens       = { NULL, 0, 0 };
    Program    *program      = NULL;
    char       *default_name = NULL;
    const char *path         = opt->output;
    bool        ok           = true;
    int         rc           = EXIT_FILE_ERROR;

    diag_clear(&err);
    if (warnings != NULL) warning_list_init(warnings);

    if (path == NULL)
    {
        default_name = default_output_name(opt->input);
        path         = default_name;
        ok           = path != NULL;
        if (!ok) diag_set(&err, 0, "недостаточно памяти");
    }

    if (ok && strcmp(path, opt->input) == 0)
    {
        diag_set(&err, 0, "выходной файл совпадает с входным");
        ok = false;
    }

    if (ok) ok = source_load(&src, opt->input, &err) == 0;
    if (ok) ok = lexer_tokenize(src.text, src.length, &tokens, &err) == 0;
    if (ok)
    {
        program = program_new(file_name(opt->input));
        ok      = program != NULL;
        if (!ok) diag_set(&err, 0, "недостаточно памяти");
    }
    if (ok) ok = parse_program(&tokens, program, warnings, &err) == 0;
    if (ok) ok = write_json(path, program, &err) == 0;

    if (ok)
        rc = report(opt->input, program, warnings, path);
    else
        diag_print(stderr, DIAG_ERROR, opt->input, NULL, err.line, err.message);

    free(default_name);
    program_free(program);
    
    token_array_free(&tokens);
    source_free(&src);
    return rc;
}

int main(int argc, char **argv)
{
    static WarningList warnings; 
    Options            opt;
    int                rc = ARGS_CONTINUE;

#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);
#endif

    rc = parse_args(argc, argv, &opt);
    if (rc == ARGS_CONTINUE)
        rc = run(&opt, opt.no_warnings ? NULL : &warnings);
    return rc;
}
