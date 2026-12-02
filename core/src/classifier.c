/* определение вида простого оператора по его токенам */

#include "classifier.h"

#include <stddef.h>

// имена типов и квалификаторы, с которых начинается объявление
static const char *const TYPE_WORDS[] =
{
    "void", "char", "short", "int", "long", "float", "double", "signed", "unsigned",
    "_Bool", "bool", "size_t", "const", "volatile", "static", "register", "auto", "extern",
    NULL
};

static const char *const IO_FUNCS[] =
{
    "printf", "scanf", "puts", "gets", "fgets", "getchar", "putchar", "fprintf", "fscanf",
    "fputs", "fgetc", "fputc", "getc", "putc", "perror",
    NULL
};

static const char *const NOT_FUNCTIONS[] = { "sizeof", "_Alignof", "alignof", NULL };

static bool in_list(const Token *t, const char *const *list)
{
    bool found = false;

    if (t->kind == TOK_IDENT)
    {
        for (size_t i = 0; !found && list[i] != NULL; i++)
            found = token_is(t, list[i]);
    }
    return found;
}

static bool is_open(const Token *t)
{
    return token_is(t, "(") || token_is(t, "[");
}

static bool is_close(const Token *t)
{
    return token_is(t, ")") || token_is(t, "]");
}

// последний значимый токен
static const Token *statement_end(const Token *first, const Token *last)
{
    return last > first && token_is(last, ";")
           ? last - 1
           : last;
}

static const Token *checked_part(const Token *first, const Token *end)
{
    const Token *right = first;
    bool         found = false;
    int          depth = 0;

    for (const Token *t = first; t <= end && !found; t++)
    {
        if (is_open(t))
            depth++;
        else if (is_close(t))
            depth--;
        else if (depth == 0 && token_is(t, "="))
        {
            right = t + 1;
            found = true;
        }
        else if (depth == 0 && token_is(t, ","))
            found = true;
    }
    return right;
}

static const Token *closing_paren(const Token *open, const Token *end)
{
    const Token *close = NULL;
    int          depth = 0;

    for (const Token *t = open; t <= end && close == NULL; t++)
    {
        if (token_is(t, "("))
            depth++;
        else if (token_is(t, ")"))
        {
            depth--;
            if (depth == 0) close = t;
        }
    }
    return close;
}

static bool is_whole_call(const Token *a, const Token *b)
{
    const Token *close = NULL;

    if (b - a >= 2 && a->kind == TOK_IDENT && !in_list(a, NOT_FUNCTIONS) && token_is(a + 1, "("))
        close = closing_paren(a + 1, b);
    return close == b;
}

// убираем внешние скобки и простые приведения вроде (int *) и (void)
static bool is_type_span(const Token *first, const Token *last)
{
    bool ok = first < last && first->kind == TOK_IDENT;

    for (const Token *t = first; t < last && ok; t++)
        ok = t->kind == TOK_IDENT || token_is(t, "*");
    return ok;
}

NodeKind classify_statement(const Token *first, const Token *last)
{
    const Token *end   = statement_end(first, last);
    const Token *right = checked_part(first, end);
    NodeKind     kind  = NODE_PROCESS;

    if (right < end && token_is(right, "("))
    {
        const Token *close = closing_paren(right, end);

        if (close != NULL && close < end && is_type_span(right + 1, close))
            right = close + 1;
    }

    if (right <= end && is_whole_call(right, end))
        kind = in_list(right, IO_FUNCS) ? NODE_IO : NODE_CALL;
    else if (in_list(first, TYPE_WORDS))
        kind = NODE_DECL;

    return kind;
}


MemoryStatement classifier_memory_statement(const Token *first, const Token *last)
{
    static const char *const MEMORY_FUNCS[] = { "malloc", "calloc", "realloc", "free", NULL };
    const Token *end   = statement_end(first, last);
    const Token *right = checked_part(first, end);
    const Token *written_rhs = right;
    bool unwrap        = true;
    MemoryStatement action = MEMORY_NONE;

    while (right < end && unwrap && token_is(right, "("))
    {
        const Token *close = closing_paren(right, end);

        if (close == end)
        {
            right++;
            end--;
        }
        else if (close != NULL && is_type_span(right + 1, close))
            right = close + 1;
        else
            unwrap = false;
    }

    if (right <= end && in_list(right, MEMORY_FUNCS) && is_whole_call(right, end))
    {
        bool declaration = written_rhs - first >= 3
                           && written_rhs[-2].kind == TOK_IDENT
                           && is_type_span(first, written_rhs - 2);

        action = declaration && !token_is(right, "free")
                 ? MEMORY_INITIALIZER
                 : MEMORY_SKIP;
    }
    return action;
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
        found = token_is(t, "?");
    return found;
}
