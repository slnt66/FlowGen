/* разбиение исходного текста на токены */

#include "lexer.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#define END_OF_TEXT       (-1)
#define INITIAL_CAPACITY  256
#define ERR_MALLOC "недостаточно памяти"

typedef struct
{
    const char *text;
    size_t      length;
    size_t      pos;
    int         line;
    bool        at_line_start;   // с начала строки были только пробелы: '#' — директива
} Lexer;

//----------------------------------------------------------------------------
// многосимвольные операторы проверяются раньше
static const char *const PUNCT3[] = 
{ "<<=", ">>=", "...", NULL };

static const char *const PUNCT2[] =
{
    "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
    "+=", "-=", "*=", "/=", "%=", "&=", "^=", "|=", NULL
};
static const char        PUNCT1[] = 
    "{}()[];,.<>+-*/%&|^!~?:=";

static const char *const STRING_PREFIXES[] = 
{ "L", "u", "U", "u8", NULL };
//----------------------------------------------------------------------------

// ctype функции могут ломаться от локали
static bool is_alpha(int c)
{
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

static bool is_digit(int c)
{
    return c >= '0' && c <= '9';
}

static bool is_space(int c)
{
    return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f' || c == '\v';
}

//----------------------------------------------------------------------------

static void set_invalid_char_error(Diagnostic *err, int line, int c)
{
    if (c >= 0x80)
        diag_set(err, line, "недопустимый символ вне строки или комментария "
                            "(например, русская буква в имени)");
    else if (c > ' ' && c < 0x7F)
        diag_set(err, line, "недопустимый символ '%c'", c);
    else
        diag_set(err, line, "недопустимый символ с кодом 0x%02X", (unsigned)c);
}


// ---------------------- ФУНКЦИИ ДЛЯ ВНЕШНИХ МОДУЛЕЙ ----------------- //
int token_is(const Token *t, const char *s)
{
    size_t n = strlen(s);

    return t->length == n && memcmp(t->start, s, n) == 0;
}

void token_array_free(TokenArray *arr)
{
    free(arr->items);
    arr->items    = NULL;
    arr->count    = 0;
    arr->capacity = 0;
}

//для token_range_text
static bool gap_before(const Token *t)
{
    return t->start > t[-1].start + t[-1].length;
}

char *token_range_text(const Token *first, const Token *last)
{
    size_t total = 0;

    for (const Token *t = first; t <= last; t++)
        total += t->length + (t > first && gap_before(t) ? 1 : 0);

    char *buf = malloc(total + 1);

    if (buf != NULL)
    {
        size_t pos = 0;

        for (const Token *t = first; t <= last; t++)
        {
            if (t > first && gap_before(t)) buf[pos++] = ' ';
            memcpy(buf + pos, t->start, t->length);
            pos += t->length;
        }
        buf[pos] = '\0';
    }
    return buf;
}

/* --------------- LEXER_TOKENIZE_REALIZATION ----------------------*/

// peek элемент позиции lexera
static int peek(const Lexer *lx, size_t offset)
{
    return lx->pos + offset < lx->length
           ? (unsigned char)lx->text[lx->pos + offset]
           : END_OF_TEXT;
}

// сдвиг позиции lexera
static void advance(Lexer *lx, size_t count)
{
    for (size_t i = 0; i < count && lx->pos < lx->length; i++)
    {
        if (lx->text[lx->pos] == '\n')
        {
            lx->line++;
            lx->at_line_start = true;
        }
        lx->pos++;
    }
}

static size_t line_splice_length(const Lexer *lx)
{
    size_t length = 0;

    if (peek(lx, 0) == '\\' && peek(lx, 1) == '\n')
        length = 2;
    else if (peek(lx, 0) == '\\' && peek(lx, 1) == '\r' && peek(lx, 2) == '\n')
        length = 3;
    return length;
}

static bool starts_with_any(const Lexer *lx, const char *const *list, size_t n)
{
    bool found = false;

    for (size_t i = 0; !found && list[i] != NULL; i++)
        found = lx->length - lx->pos >= n && memcmp(lx->text + lx->pos, list[i], n) == 0;
    return found;
}

// длина оператора; 0 - символ не является оператором
static size_t punct_length(const Lexer *lx)
{
    size_t length = 0;
    int    c      = peek(lx, 0);

    if (starts_with_any(lx, PUNCT3, 3))
        length = 3;
    else if (starts_with_any(lx, PUNCT2, 2))
        length = 2;
    else if (c > 0 && strchr(PUNCT1, c) != NULL)
        length = 1;
    return length;
}

static void skip_line_comment(Lexer *lx)
{
    while (peek(lx, 0) != END_OF_TEXT && peek(lx, 0) != '\n')
        advance(lx, 1);
}

static bool skip_block_comment(Lexer *lx)
{
    bool closed = false;

    advance(lx, 2);
    while (!closed && peek(lx, 0) != END_OF_TEXT)
    {
        closed = peek(lx, 0) == '*' && peek(lx, 1) == '/';
        advance(lx, closed ? 2 : 1);
    }
    return closed;
}

static void skip_directive(Lexer *lx)
{
    while (peek(lx, 0) != END_OF_TEXT && peek(lx, 0) != '\n')
    {
        size_t splice = line_splice_length(lx);

        advance(lx, splice > 0 ? splice : 1);
    }
}

static bool scan_quoted(Lexer *lx)
{
    int  quote  = peek(lx, 0);
    bool closed = false;
    bool broken = false;

    advance(lx, 1);
    while (!closed && !broken)
    {
        int c = peek(lx, 0);

        if (c == END_OF_TEXT || c == '\n')
            broken = true;
        else if (line_splice_length(lx) > 0)
            advance(lx, line_splice_length(lx));
        else if (c == '\\')
            advance(lx, peek(lx, 1) != END_OF_TEXT ? 2 : 1);   
        else
        {
            advance(lx, 1);
            closed = c == quote;
        }
    }
    return closed;
}

static void scan_number(Lexer *lx)
{
    bool more = true;

    while (more)
    {
        int  c        = peek(lx, 0);
        bool exponent = c == 'e' || c == 'E' || c == 'p' || c == 'P';

        if (exponent && (peek(lx, 1) == '+' || peek(lx, 1) == '-'))
            advance(lx, 2);
        else if (is_alpha(c) || is_digit(c) || c == '.')
            advance(lx, 1);
        else
            more = false;
    }
}

static bool is_string_prefix(const char *start, size_t length)
{
    bool found = false;

    for (size_t i = 0; !found && STRING_PREFIXES[i] != NULL; i++)
        found = strlen(STRING_PREFIXES[i]) == length
                && memcmp(STRING_PREFIXES[i], start, length) == 0;
    return found;
}

static int scan_literal(Lexer *lx, TokenKind *kind, int line, Diagnostic *err)
{
    int rc = 0;

    *kind = peek(lx, 0) == '"' ? TOK_STRING : TOK_CHAR;
    if (!scan_quoted(lx))
    {
        diag_set(err, line, *kind == TOK_STRING
                            ? "незакрытая строка"
                            : "незакрытый символьный литерал");
        rc = -1;
    }
    return rc;
}

static int push_token(TokenArray *arr, TokenKind kind, const char *start, size_t length, int line)
{
    int rc = 0;

    if (arr->count == arr->capacity)
    {
        size_t capacity = arr->capacity != 0 ? arr->capacity * 2 : INITIAL_CAPACITY;
        Token *bigger   = realloc(arr->items, capacity * sizeof *bigger);

        if (bigger == NULL)
            rc = -1;
        else
        {
            arr->items    = bigger;
            arr->capacity = capacity;
        }
    }

    if (rc == 0)
    {
        Token *t = &arr->items[arr->count];

        t->kind   = kind;
        t->start  = start;
        t->length = length;
        t->line   = line;
        arr->count++;
    }
    return rc;
}

static int skip_trivia(Lexer *lx, Diagnostic *err)
{
    int  rc   = 0;
    bool done = false;

    while (rc == 0 && !done)
    {
        int c          = peek(lx, 0);
        int start_line = lx->line;

        if (is_space(c))
            advance(lx, 1);
        else if (line_splice_length(lx) > 0)
            advance(lx, line_splice_length(lx));
        else if (c == '/' && peek(lx, 1) == '/')
            skip_line_comment(lx);
        else if (c == '/' && peek(lx, 1) == '*')
        {
            if (!skip_block_comment(lx))
            {
                diag_set(err, start_line, "незакрытый комментарий");
                rc = -1;
            }
        }
        else if (c == '#' && lx->at_line_start)
            skip_directive(lx);
        else
            done = true;
    }
    return rc;
}

static int scan_token(Lexer *lx, TokenArray *out, Diagnostic *err, bool *done)
{
    int rc = skip_trivia(lx, err);

    if (rc == 0)
    {
        int       c     = peek(lx, 0);
        size_t    start = lx->pos;
        int       line  = lx->line;
        TokenKind kind  = TOK_EOF;

        if (c == END_OF_TEXT)
            *done = true;
        else if (is_alpha(c)) // слово(имя)
        {
            kind = TOK_IDENT;
            while (is_alpha(peek(lx, 0)) || is_digit(peek(lx, 0)))
                advance(lx, 1);

            int  next   = peek(lx, 0);
            bool prefix = is_string_prefix(lx->text + start, lx->pos - start);

            if ((next == '"' || next == '\'') && prefix) rc = scan_literal(lx, &kind, line, err);
        }
        else if (is_digit(c) || (c == '.' && is_digit(peek(lx, 1)))) // число
        {
            kind = TOK_NUMBER;
            scan_number(lx);
        }
        else if (c == '"' || c == '\'') // строка или символ
            rc = scan_literal(lx, &kind, line, err);
        else if (punct_length(lx) > 0) // оператор
        {
            kind = TOK_PUNCT;
            advance(lx, punct_length(lx));
        }
        else  // недопустимый символ
        {
            set_invalid_char_error(err, line, c);
            rc = -1;
        }

        lx->at_line_start = false;
        if (rc == 0 && push_token(out, kind, lx->text + start, lx->pos - start, line) != 0)
        {
            diag_set(err, 0, ERR_MALLOC);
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

    if (length >= 3 && memcmp(text, "\xEF\xBB\xBF", 3) == 0) lx.pos = 3;   // метка BOM

    while (rc == 0 && !done)
        rc = scan_token(&lx, out, err, &done);

    if (rc != 0) token_array_free(out);
    return rc;
}

