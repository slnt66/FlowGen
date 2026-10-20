/*
 * Прототип: разбиение текста на токены.
 * Упрощения: форма чисел не проверяется (цифра, затем буквы, цифры и точки);
 * префиксы строк (L"", u8"") не поддерживаются.
 */

#include "lexer.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

typedef struct
{
    const char *text;
    size_t      len;
    size_t      pos;
    int         line;
    bool        at_line_start;   // с начала строки были только пробелы: '#' — директива
} Lexer;

// Многосимвольные операторы проверяются раньше коротких: "<<=" раньше "<<" и "<"
static const char *const PUNCT3[] = { "<<=", ">>=", "...", NULL };
static const char *const PUNCT2[] =
{
    "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
    "+=", "-=", "*=", "/=", "%=", "&=", "^=", "|=", NULL
};
static const char PUNCT1[] = "{}()[];,.<>+-*/%&|^!~?:=";

static bool is_alpha(int c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'; }
static bool is_digit(int c) { return c >= '0' && c <= '9'; }
static bool is_space(int c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f' || c == '\v'; }

// -1 — за концом текста
static int peek(const Lexer *lx, size_t k)
{
    return lx->pos + k < lx->len
           ? (unsigned char)lx->text[lx->pos + k]
           : -1;
}

// Номер строки растёт только на '\n', поэтому "\r\n" считается одним переводом
static void advance(Lexer *lx)
{
    if (lx->text[lx->pos] == '\n')
    {
        lx->line++;
        lx->at_line_start = true;
    }
    lx->pos++;
}

static int push(TokenArray *arr, TokenKind kind, const char *start, size_t length, int line)
{
    int rc = 0;

    if (arr->count == arr->capacity)
    {
        size_t cap = arr->capacity != 0 ? arr->capacity * 2 : 256;
        Token *p   = realloc(arr->items, cap * sizeof *p);

        if (p == NULL)
        {
            rc = -1;
        }
        else
        {
            arr->items    = p;
            arr->capacity = cap;
        }
    }

    if (rc == 0)
    {
        Token *t  = &arr->items[arr->count++];
        t->kind   = kind;
        t->start  = start;
        t->length = length;
        t->line   = line;
    }
    return rc;
}

static void skip_line_comment(Lexer *lx)
{
    while (peek(lx, 0) != -1 && peek(lx, 0) != '\n') advance(lx);
}

static int skip_block_comment(Lexer *lx, Diagnostic *err)
{
    int  start_line = lx->line;
    bool closed     = false;

    lx->pos += 2;
    while (!closed && peek(lx, 0) != -1)
    {
        if (peek(lx, 0) == '*' && peek(lx, 1) == '/')
        {
            lx->pos += 2;
            closed = true;
        }
        else
        {
            advance(lx);
        }
    }

    if (!closed) diag_set(err, start_line, "незакрытый комментарий");
    return closed ? 0 : -1;
}

// Директива продолжается на следующей строке, если строка кончается на '\'
static void skip_directive(Lexer *lx)
{
    while (peek(lx, 0) != -1 && peek(lx, 0) != '\n')
    {
        if (peek(lx, 0) == '\\' && peek(lx, 1) == '\n')
        {
            advance(lx);
        }
        else if (peek(lx, 0) == '\\' && peek(lx, 1) == '\r' && peek(lx, 2) == '\n')
        {
            advance(lx);
            advance(lx);
        }
        advance(lx);
    }
}

// Пробелы, комментарии и директивы. 0 — успех, -1 — незакрытый комментарий.
static int skip_trivia(Lexer *lx, Diagnostic *err)
{
    int  rc   = 0;
    bool done = false;

    while (rc == 0 && !done)
    {
        int c = peek(lx, 0);

        if (is_space(c))
            advance(lx);
        else if (c == '/' && peek(lx, 1) == '/')
            skip_line_comment(lx);
        else if (c == '/' && peek(lx, 1) == '*')
            rc = skip_block_comment(lx, err);
        else if (c == '#' && lx->at_line_start)
            skip_directive(lx);
        else
            done = true;
    }
    return rc;
}

// Строковый или символьный литерал с кавычкой quote. -1 — не закрыт до конца строки.
static int scan_quoted(Lexer *lx, char quote)
{
    bool closed = false;
    bool broken = false;

    lx->pos++;
    while (!closed && !broken)
    {
        int c = peek(lx, 0);

        if (c == -1 || c == '\n')
        {
            broken = true;
        }
        else if (c == '\\' && peek(lx, 1) != -1)
        {
            lx->pos += 2;   // экранированная кавычка не закрывает литерал
        }
        else
        {
            lx->pos++;
            closed = c == quote;
        }
    }
    return closed ? 0 : -1;
}

static void scan_number(Lexer *lx)
{
    bool more = true;

    while (more)
    {
        int  d        = peek(lx, 0);
        bool exponent = d == 'e' || d == 'E' || d == 'p' || d == 'P';

        if (exponent && (peek(lx, 1) == '+' || peek(lx, 1) == '-'))
            lx->pos += 2;   // знак порядка: 1.5e-3
        else if (is_alpha(d) || is_digit(d) || d == '.')
            lx->pos++;
        else
            more = false;
    }
}

// Длина оператора в текущей позиции; 0 — символ не является оператором
static size_t punct_length(const Lexer *lx)
{
    size_t      rest = lx->len - lx->pos;
    const char *p    = lx->text + lx->pos;
    size_t      n    = 0;

    for (size_t i = 0; n == 0 && PUNCT3[i] != NULL; i++)
    {
        if (rest >= 3 && memcmp(p, PUNCT3[i], 3) == 0) n = 3;
    }
    for (size_t i = 0; n == 0 && PUNCT2[i] != NULL; i++)
    {
        if (rest >= 2 && memcmp(p, PUNCT2[i], 2) == 0) n = 2;
    }
    if (n == 0 && *p != '\0' && strchr(PUNCT1, *p) != NULL) n = 1;

    return n;
}

/* Один токен, в конце текста — TOK_EOF и *done = true.
 * 0 — успех; -1 — ошибка, причина в err. */
static int scan_token(Lexer *lx, TokenArray *out, Diagnostic *err, bool *done)
{
    int rc = skip_trivia(lx, err);

    if (rc == 0)
    {
        int       c     = peek(lx, 0);
        size_t    start = lx->pos;
        int       line  = lx->line;
        TokenKind kind  = TOK_EOF;

        lx->at_line_start = false;

        if (c == -1)
        {
            *done = true;
        }
        else if (is_alpha(c))
        {
            while (is_alpha(peek(lx, 0)) || is_digit(peek(lx, 0))) lx->pos++;
            kind = TOK_IDENT;
        }
        else if (is_digit(c) || (c == '.' && is_digit(peek(lx, 1))))
        {
            scan_number(lx);
            kind = TOK_NUMBER;
        }
        else if (c == '"' || c == '\'')
        {
            kind = c == '"' ? TOK_STRING : TOK_CHAR;
            if (scan_quoted(lx, (char)c) != 0)
            {
                diag_set(err, line, kind == TOK_STRING ? "незакрытая строка"
                                                       : "незакрытый символьный литерал");
                rc = -1;
            }
        }
        else
        {
            size_t n = punct_length(lx);
            kind = TOK_PUNCT;

            if (n > 0)
            {
                lx->pos += n;
            }
            else if (c >= 0x80)
            {
                diag_set(err, line, "недопустимый символ вне строки или комментария "
                                    "(например, русская буква в имени)");
                rc = -1;
            }
            else
            {
                diag_set(err, line, "недопустимый символ '%c'", c);
                rc = -1;
            }
        }

        if (rc == 0 && push(out, kind, lx->text + start, lx->pos - start, line) != 0)
        {
            diag_set(err, 0, "недостаточно памяти");
            rc = -1;
        }
    }
    return rc;
}

int lexer_tokenize(const char *text, size_t length, TokenArray *out, Diagnostic *err)
{
    Lexer lx   = { text, length, 0, 1, true };
    int   rc   = 0;
    bool  done = false;

    out->items    = NULL;
    out->count    = 0;
    out->capacity = 0;

    if (length >= 3 && memcmp(text, "\xEF\xBB\xBF", 3) == 0) lx.pos = 3;   // BOM UTF-8

    while (rc == 0 && !done) rc = scan_token(&lx, out, err, &done);

    if (rc != 0) token_array_free(out);   // при ошибке массив пуст
    return rc;
}

void token_array_free(TokenArray *arr)
{
    free(arr->items);
    arr->items    = NULL;
    arr->count    = 0;
    arr->capacity = 0;
}

int token_is(const Token *t, const char *s)
{
    size_t n = strlen(s);
    return t->length == n && memcmp(t->start, s, n) == 0;
}

// Между токенами лексер пропускает только пробелы, комментарии и директивы,
// поэтому любой зазор в исходном буфере означает «здесь был пробел».
static bool gap_before(const Token *t)
{
    return t->start > t[-1].start + t[-1].length;
}

char *token_range_text(const Token *first, const Token *last)
{
    size_t total = 0;
    for (const Token *t = first; t <= last; t++)
    {
        total += t->length + (t > first && gap_before(t) ? 1 : 0);
    }

    char *buf = malloc(total + 1);
    if (buf != NULL)
    {
        char *p = buf;
        for (const Token *t = first; t <= last; t++)
        {
            if (t > first && gap_before(t)) *p++ = ' ';
            memcpy(p, t->start, t->length);
            p += t->length;
        }
        *p = '\0';
    }
    return buf;
}
