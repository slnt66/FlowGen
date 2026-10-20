/*
 * Прототип: заглушка lexer.h — функции пока ничего не делают.
 */

#include "lexer.h"

#include <stddef.h>

int lexer_tokenize(const char *text, size_t length, TokenArray *out, Diagnostic *err)
{
    (void)text; (void)length;

    out->items    = NULL;
    out->count    = 0;
    out->capacity = 0;

    diag_set(err, 0, "модуль lexer ещё не реализован в прототипе");
    return -1;
}

void token_array_free(TokenArray *arr)
{
    (void)arr;
}

int token_is(const Token *t, const char *s)
{
    (void)t; (void)s;
    return 0;
}

char *token_range_text(const Token *first, const Token *last)
{
    (void)first; (void)last;
    return NULL;
}
