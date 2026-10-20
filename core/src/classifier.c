/*
 * Прототип: определение вида простого оператора по токенам.
 */

#include "classifier.h"

#include <stddef.h>

static const char *const TYPE_WORDS[] =
{
    "void", "char", "short", "int", "long", "float", "double", "signed", "unsigned",
    "_Bool", "bool", "size_t", "const", "volatile", "static", "register", "auto", "extern",
    NULL
};

// Функции обмена с консолью и файлами; sprintf/sscanf сюда не входят — они работают с памятью
static const char *const IO_FUNCS[] =
{
    "printf", "scanf", "puts", "gets", "fgets", "getchar", "putchar", "fprintf", "fscanf",
    "fputs", "fgetc", "fputc", "getc", "putc", "perror",
    NULL
};

static bool in_list(const Token *t, const char *const *list)
{
    bool found = false;

    if (t->kind == TOK_IDENT)
    {
        for (size_t i = 0; !found && list[i] != NULL; i++)
        {
            found = token_is(t, list[i]);
        }
    }
    return found;
}

static const Token *without_semicolon(const Token *first, const Token *last)
{
    return last > first && token_is(last, ";")
           ? last - 1
           : last;
}

// a..b — ровно «имя ( … )»: скобка, парная открывающей, стоит последней
static bool is_whole_call(const Token *a, const Token *b)
{
    const Token *close = NULL;

    if (b - a >= 2 && a->kind == TOK_IDENT && token_is(a + 1, "("))
    {
        int depth = 0;
        for (const Token *t = a + 1; t <= b && close == NULL; t++)
        {
            if (token_is(t, "("))
                depth++;
            else if (token_is(t, ")") && --depth == 0)
                close = t;
        }
    }
    return close != NULL && close == b;
}

// Проверяемая часть оператора: правая сторона '=' верхнего уровня или весь оператор
static const Token *checked_part(const Token *first, const Token *end)
{
    const Token *right = first;
    bool         found = false;
    int          depth = 0;

    for (const Token *t = first; t <= end && !found; t++)
    {
        if (token_is(t, "(") || token_is(t, "["))
            depth++;
        else if (token_is(t, ")") || token_is(t, "]"))
            depth--;
        else if (depth == 0 && token_is(t, "="))
        {
            right = t + 1;
            found = true;
        }
    }
    return right;
}

// Приоритет при совпадении правил: ввод/вывод > вызов > объявление > процесс
NodeKind classify_statement(const Token *first, const Token *last)
{
    const Token *end   = without_semicolon(first, last);
    const Token *right = checked_part(first, end);
    NodeKind     kind  = NODE_PROCESS;

    if (right <= end && is_whole_call(right, end))
        kind = in_list(right, IO_FUNCS) ? NODE_IO : NODE_CALL;
    else if (in_list(first, TYPE_WORDS))
        kind = NODE_DECL;

    return kind;
}

bool classifier_unknown_type(const Token *first, const Token *last)
{
    return last > first
           && first[0].kind == TOK_IDENT
           && first[1].kind == TOK_IDENT
           && !in_list(first, TYPE_WORDS);
}

bool classifier_has_ternary(const Token *first, const Token *last)
{
    bool found = false;

    for (const Token *t = first; t <= last && !found; t++)
    {
        found = token_is(t, "?");
    }
    return found;
}
