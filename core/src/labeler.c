/* нейтральные подписи блоков */

#include "labeler.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// --------------------------------
// Общие функции и выражения
// --------------------------------

#define MAX_ARGS 32

typedef struct
{
    char  *data;
    size_t length;
    size_t capacity;
    bool   no_memory;
} Text;

typedef struct
{
    const Token *begin;
    const Token *end;
} Span;

typedef struct
{
    const char *c;
    const char *label;
    bool        word;  
} Operator;

static const Operator OPERATORS[] =
{
    { "==", "==",   false },
    { "!=", "≠",   false },
    { "<=", "≤",   false },
    { ">=", "≥",   false },
    { "&&", "&&",   false  },
    { "", "", false  },
    { "!",  "!",  false  },
    { "%",  "%", false  }
    // { "&&", "и",   true  },
    // { "||", "или", true  },
    // { "!",  "не",  true  },
    // { "%",  "mod", true  }
};

// NULL в UPDATE_SIGNS означает отказ
static const char *const UPDATES[]      = { "+=", "-=", "*=", "/=", "%=",
                                            "&=", "|=", "^=", "<<=", ">>=" };
static const char *const UPDATE_SIGNS[] = { "+",  "-",  "*",  "/",  "mod",
                                            NULL, NULL, NULL, NULL,  NULL };

static const char *const REFUSED[] =
{
    "=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=",
    "++", "--", "?", "|", "^", "~", "<<", ">>", "{"
};

static const char *const CONDITIONS[] = { "&&", "||", "!", "==", "!=", "<", ">", "<=", ">=", "?" };

static const char *const STD_STREAMS[] = { "stdin", "stdout", "stderr" };

#define COUNT(a) (sizeof (a) / sizeof (a)[0])

static void text_add(Text *t, const char *s, size_t n)
{
    if (!t->no_memory && t->length + n + 1 > t->capacity)
    {
        size_t capacity = t->capacity == 0 ? 32 : t->capacity;
        char  *data     = NULL;

        while (capacity < t->length + n + 1)
            capacity *= 2;
        data = realloc(t->data, capacity);
        if (data == NULL)
            t->no_memory = true;
        else
        {
            t->data     = data;
            t->capacity = capacity;
        }
    }

    if (!t->no_memory)
    {
        memcpy(t->data + t->length, s, n);
        t->length += n;
        t->data[t->length] = '\0';
    }
}

static void text_put(Text *t, const char *s)
{
    text_add(t, s, strlen(s));
}

static void text_put_token(Text *t, const Token *token)
{
    text_add(t, token->start, token->length);
}

// При успехе строку освобождает вызывающий
static int text_finish(Text *t, bool ok, char **out)
{
    int rc = t->no_memory ? -1 : 0;

    *out = NULL;
    if (rc == 0 && ok)
    {
        *out    = t->data;
        t->data = NULL;
    }
    free(t->data);
    return rc;
}

static bool is_punct(const Token *t, const char *s)
{
    return t->kind == TOK_PUNCT && token_is(t, s);
}

static bool is_punct_in(const Token *t, const char *const *list, size_t count)
{
    bool found = false;

    for (size_t i = 0; i < count && !found; i++)
        found = is_punct(t, list[i]);
    return found;
}

static bool is_open(const Token *t)
{
    return is_punct(t, "(") || is_punct(t, "[") || is_punct(t, "{");
}

static bool is_close(const Token *t)
{
    return is_punct(t, ")") || is_punct(t, "]") || is_punct(t, "}");
}

static bool same_text(const Token *a, const Token *b)
{
    return a->length == b->length && memcmp(a->start, b->start, a->length) == 0;
}

static bool char_in(char c, const char *set)
{
    return c != '\0' && strchr(set, c) != NULL;
}

static const Operator *find_operator(const Token *t)
{
    const Operator *found = NULL;

    for (size_t i = 0; i < COUNT(OPERATORS) && found == NULL; i++)
    {
        if (is_punct(t, OPERATORS[i].c)) found = &OPERATORS[i];
    }
    return found;
}

static bool is_word(const Token *t)
{
    const Operator *op = find_operator(t);

    return op != NULL && op->word;
}

static const Token *find_close(const Token *open, const Token *end)
{
    const Token *close = NULL;
    int          depth = 0;

    for (const Token *p = open; p < end && close == NULL; p++)
    {
        if (is_open(p))
            depth++;
        else if (is_close(p))
        {
            depth--;
            if (depth == 0) close = p;
        }
    }
    return close;
}

// Поиск разделителя вне скобок
static const Token *find_top_in(const Token *begin, const Token *end,
                                const char *const *list, size_t count)
{
    const Token *found = NULL;
    int          depth = 0;

    for (const Token *p = begin; p < end && found == NULL; p++)
    {
        if (is_open(p))
            depth++;
        else if (is_close(p))
            depth--;
        else if (depth == 0 && is_punct_in(p, list, count))
            found = p;
    }
    return found;
}

static const Token *find_top(const Token *begin, const Token *end, const char *text)
{
    return find_top_in(begin, end, &text, 1);
}

static bool names_only(const Token *begin, const Token *end, long min)
{
    bool names = end - begin >= min;

    for (const Token *p = begin; p < end && names; p++)
        names = p->kind == TOK_IDENT;
    return names;
}

static bool is_name_with_suffixes(const Token *begin, const Token *end, bool calls)
{
    const Token *p      = begin + 1;
    bool         suffix = true;

    while (p != NULL && p < end && suffix)
    {
        suffix = is_punct(p, "[") || (calls && is_punct(p, "("));
        if (suffix)
        {
            const Token *close = find_close(p, end);

            p = close != NULL ? close + 1 : NULL;
        }
    }
    return begin < end && begin->kind == TOK_IDENT && p == end;
}

static bool is_single_operand(const Token *begin, const Token *end)
{
    bool single = false;

    if (begin < end && begin->kind == TOK_IDENT)
        single = is_name_with_suffixes(begin, end, true);
    else if (begin < end && is_punct(begin, "("))
        single = find_close(begin, end) == end - 1;
    else
        single = end - begin == 1 && begin->kind != TOK_PUNCT;
    return single;
}

static bool gap_between(const Token *a, const Token *b)
{
    return b->start > a->start + a->length;
}

static bool need_space(const Token *prev, const Token *cur)
{
    bool word_near = (is_word(prev) || is_word(cur))
                     && !is_punct(prev, "(") && !is_punct(prev, "[")
                     && !is_punct(cur, ")") && !is_punct(cur, "]");

    return gap_between(prev, cur) || word_near;
}

// Унарный & означает взятие адреса
static bool is_binary_and(const Token *p, const Token *begin)
{
    return is_punct(p, "&") && p > begin && !(p[-1].kind == TOK_PUNCT && !is_close(&p[-1]));
}

static bool put_expr(Text *t, const Token *begin, const Token *end)
{
    bool ok    = begin < end;
    int  depth = 0;

    for (const Token *p = begin; p < end && ok; p++)
    {
        const Operator *op = find_operator(p);

        if (is_open(p)) depth++;
        if (is_close(p)) depth--;

        ok = !is_punct_in(p, REFUSED, COUNT(REFUSED))
             && !(depth == 0 && is_punct(p, ","))
             && !is_binary_and(p, begin);
        if (ok)
        {
            if (p > begin && need_space(p - 1, p)) text_put(t, " ");

            if (op != NULL)
                text_put(t, op->label);
            else if (p->kind == TOK_IDENT && token_is(p, "NULL"))
                text_put(t, "ПУСТО");
            else
                text_put_token(t, p);
        }
    }
    return ok;
}

static bool put_operand(Text *t, const Token *begin, const Token *end)
{
    bool ok     = false;
    bool single = is_single_operand(begin, end);

    if (!single) text_put(t, "(");
    ok = put_expr(t, begin, end);
    if (!single) text_put(t, ")");
    return ok;
}

// --------------------------------
// Присваивания и объявления
// --------------------------------

static bool find_target(const Token *begin, const Token *end, bool allow_decl, Span *target)
{
    bool ok = false;

    if (allow_decl && names_only(begin, end, 2))
    {
        *target = (Span){ end - 1, end };
        ok      = true;
    }
    else if (is_name_with_suffixes(begin, end, false))
    {
        *target = (Span){ begin, end };
        ok      = true;
    }
    return ok;
}

static const Token *declaration_name(const Token *begin, const Token *end, bool first)
{
    bool ok = end - begin >= (first ? 2 : 1) && (end - 1)->kind == TOK_IDENT
              && (!first || begin->kind == TOK_IDENT);

    for (const Token *p = begin; ok && p < end - 1; p++)
    {
        ok = is_punct(p, "*") || (p->kind == TOK_IDENT
             && (first || token_is(p, "const") || token_is(p, "volatile")
                 || token_is(p, "restrict") || token_is(p, "_Atomic")));
    }
    return ok ? end - 1 : NULL;
}

static bool put_assignment(Text *t, const Token *begin, const Token *eq, const Token *end)
{
    Span target;
    bool ok = find_target(begin, eq, true, &target);

    if (!ok)
    {
        const Token *name = declaration_name(begin, eq, true);

        if (name != NULL) target = (Span){ name, name + 1 };
        ok = name != NULL;
    }
    if (ok) ok = put_expr(t, target.begin, target.end);
    if (ok)
    {
        text_put(t, " := ");
        ok = put_expr(t, eq + 1, end);
    }
    return ok;
}

static bool put_compound(Text *t, const Token *begin, const Token *op, const Token *end)
{
    const char *sign = NULL;
    Span        target;
    bool        ok   = false;

    for (size_t i = 0; i < COUNT(UPDATES); i++)
    {
        if (is_punct(op, UPDATES[i])) sign = UPDATE_SIGNS[i];
    }

    ok = sign != NULL && find_target(begin, op, false, &target);
    if (ok) ok = put_expr(t, target.begin, target.end);
    if (ok)
    {
        text_put(t, " := ");
        ok = put_expr(t, target.begin, target.end);
    }
    if (ok)
    {
        text_put(t, " ");
        text_put(t, sign);
        text_put(t, " ");
        ok = put_operand(t, op + 1, end);
    }
    return ok;
}

static bool is_step(const Token *t)
{
    return is_punct(t, "++") || is_punct(t, "--");
}

static bool put_increment(Text *t, const Token *begin, const Token *end)
{
    const Token *op       = is_step(begin) ? begin : end - 1;
    const Token *operand  = op == begin ? begin + 1 : begin;
    const Token *last     = op == begin ? end : end - 1;
    Span         target;
    bool         ok       = find_target(operand, last, false, &target);

    if (ok) ok = put_expr(t, target.begin, target.end);
    if (ok)
    {
        text_put(t, " := ");
        ok = put_expr(t, target.begin, target.end);
        text_put(t, is_punct(op, "++") ? " + 1" : " - 1");
    }
    return ok;
}

// Копирование токенов с заменой NULL
static void put_tokens(Text *t, const Token *begin, const Token *end)
{
    for (const Token *p = begin; p < end; p++)
    {
        if (p > begin && gap_between(p - 1, p)) text_put(t, " ");
        if (token_is(p, "NULL")) text_put(t, "ПУСТО");
        else text_put_token(t, p);
    }
}

static bool contains_null(const Token *begin, const Token *end)
{
    while (begin < end && !token_is(begin, "NULL")) begin++;
    return begin < end;
}

static bool put_declaration(Text *t, const Token *begin, const Token *end, NodeKind kind)
{
    const Token *part = begin;
    bool         ok   = true;

    while (part < end && ok)
    {
        const Token *comma    = find_top(part, end, ",");
        const Token *part_end = comma != NULL ? comma : end;

        const Token *eq = find_top(part, part_end, "=");
        const Token *limit = eq != NULL ? eq : part_end;
        const Token *suffix = part;
        while (suffix < limit && !is_punct(suffix, "[")) suffix++;
        const Token *name = declaration_name(part, suffix, part == begin);

        ok = name != NULL && is_name_with_suffixes(name, limit, false)
             && (kind == NODE_DECL || names_only(part, suffix, 1));
        if (ok)
        {
            if (part != begin) text_put(t, ", ");
            put_tokens(t, name, limit);
            text_put(t, " := ");
            if (eq == NULL) text_put(t, "0");
            else put_tokens(t, eq + 1, part_end);
        }
        part = comma != NULL ? comma + 1 : end;
    }
    return ok && begin < end;
}

static bool put_simple(Text *t, const Token *begin, const Token *end, NodeKind kind)
{
    const Token *eq     = find_top(begin, end, "=");
    const Token *update = find_top_in(begin, end, UPDATES, COUNT(UPDATES));
    bool         ok     = false;

    if (kind == NODE_DECL && eq != NULL
        && (find_top(begin, end, ",") != NULL || (eq > begin && is_punct(eq - 1, "]"))))
        ok = put_declaration(t, begin, end, kind);
    else if (eq != NULL)
        ok = put_assignment(t, begin, eq, end);
    else if (update != NULL)
        ok = put_compound(t, begin, update, end);
    else if (begin < end && (is_step(begin) || is_step(end - 1)))
        ok = put_increment(t, begin, end);
    else if (kind == NODE_DECL || kind == NODE_PROCESS)
        ok = put_declaration(t, begin, end, kind);
    else if (kind == NODE_CALL)
        ok = put_expr(t, begin, end);
    return ok;
}

// --------------------------------
// Ввод и вывод
// --------------------------------

static bool split_call(const Token *begin, const Token *end, Span *args, size_t *count)
{
    bool ok = end - begin >= 3 && begin->kind == TOK_IDENT && is_punct(begin + 1, "(")
              && find_close(begin + 1, end) == end - 1;

    *count = 0;
    if (ok && begin + 2 < end - 1)
    {
        const Token *close = end - 1;
        const Token *arg   = begin + 2;

        while (arg <= close && ok)
        {
            const Token *comma   = find_top(arg, close, ",");
            const Token *arg_end = comma != NULL ? comma : close;

            ok = *count < MAX_ARGS && arg < arg_end;
            if (ok)
            {
                args[*count] = (Span){ arg, arg_end };
                (*count)++;
            }
            arg = arg_end + 1;
        }
    }
    return ok;
}

static bool is_std_stream(const Span *stream)
{
    bool found = false;

    for (size_t i = 0; i < COUNT(STD_STREAMS) && !found; i++)
        found = stream->end - stream->begin == 1 && token_is(stream->begin, STD_STREAMS[i]);
    return found;
}

static bool put_prefix(Text *t, const char *word, const Span *stream, const char *preposition)
{
    bool ok = true;

    text_put(t, word);
    text_put(t, " ");
    if (stream != NULL && !is_std_stream(stream))
    {
        text_put(t, preposition);
        text_put(t, " ");
        ok = put_expr(t, stream->begin, stream->end);
        text_put(t, ": ");
    }
    return ok;
}

static void put_separator(Text *t, size_t *items)
{
    if (*items > 0) text_put(t, ", ");
    (*items)++;
}

static void flush_piece(Text *t, Text *piece, size_t *items)
{
    size_t first = 0;
    size_t last  = piece->length;

    while (first < last && piece->data[first] == ' ')
        first++;
    while (last > first && piece->data[last - 1] == ' ')
        last--;

    if (last > first)
    {
        put_separator(t, items);
        text_put(t, "\"");
        text_add(t, piece->data + first, last - first);
        text_put(t, "\"");
    }
    piece->length = 0;
}

static bool is_digit(char c)
{
    return c >= '0' && c <= '9';
}

static size_t skip_conversion(const char *s, size_t i, size_t last)
{
    size_t next = 0;

    while (i < last && char_in(s[i], "-+ #0"))
        i++;
    while (i < last && is_digit(s[i]))
        i++;
    if (i < last && s[i] == '.')
    {
        i++;
        while (i < last && is_digit(s[i]))
            i++;
    }

    if (i + 1 < last && (strncmp(s + i, "hh", 2) == 0 || strncmp(s + i, "ll", 2) == 0))
        i += 2;
    else if (i < last && char_in(s[i], "hljztL"))
        i++;

    if (i < last && char_in(s[i], "diouxXfFeEgGaAcspn")) next = i + 1;
    return next;
}

// В выводе пропускаем \n, \t и \r
static bool put_format(Text *t, const Span *literal, const Span *values, size_t count, bool format)
{
    const Token *lit   = literal->begin;
    bool         ok    = literal->end - literal->begin == 1
                         && lit->kind == TOK_STRING && lit->start[0] == '"';
    Text         piece = { NULL, 0, 0, false };
    size_t       used  = 0;
    size_t       items = 0;
    size_t       i     = 1;
    size_t       last  = ok ? lit->length - 1 : 0;
    const char  *s     = lit->start;

    while (i < last && ok)
    {
        if (s[i] == '\\' && i + 1 < last)
        {
            if (!char_in(s[i + 1], "ntr")) text_add(&piece, s + i, 2);
            i += 2;
        }
        else if (format && s[i] == '%' && i + 1 < last && s[i + 1] == '%')
        {
            text_add(&piece, "%", 1);
            i += 2;
        }
        else if (format && s[i] == '%')
        {
            size_t next = skip_conversion(s, i + 1, last);

            ok = next != 0 && used < count;
            if (ok)
            {
                flush_piece(t, &piece, &items);
                put_separator(t, &items);
                ok = put_expr(t, values[used].begin, values[used].end);
                used++;
                i = next;
            }
        }
        else
        {
            text_add(&piece, s + i, 1);
            i++;
        }
    }

    if (ok) flush_piece(t, &piece, &items);
    t->no_memory = t->no_memory || piece.no_memory;
    free(piece.data);
    return ok && used == count && items > 0;
}

static bool put_output_value(Text *t, const Span *value)
{
    const Token *v      = value->begin;
    bool         single = value->end - value->begin == 1;
    bool         ok     = false;

    if (single && v->kind == TOK_STRING)
        ok = put_format(t, value, NULL, 0, false);
    else if (single && v->kind == TOK_CHAR)
        ok = !token_is(v, "'\\n'") && !token_is(v, "'\\t'") && !token_is(v, "'\\r'")
             && put_expr(t, value->begin, value->end);
    else
        ok = put_expr(t, value->begin, value->end);
    return ok;
}

static bool put_inputs(Text *t, const Span *args, size_t count)
{
    bool ok = true;

    for (size_t i = 0; i < count && ok; i++)
    {
        const Token *begin = args[i].begin;

        if (is_punct(begin, "&") && begin + 1 < args[i].end) begin++;
        if (i > 0) text_put(t, ", ");
        ok = put_expr(t, begin, args[i].end);
    }
    return ok;
}

static bool put_io_call(Text *t, const Token *name, const Span *args, size_t n)
{
    bool ok = false;

    if (token_is(name, "printf"))
        ok = n >= 1 && put_prefix(t, "Вывод", NULL, "в")
             && put_format(t, &args[0], args + 1, n - 1, true);
    else if (token_is(name, "fprintf"))
        ok = n >= 2 && put_prefix(t, "Вывод", &args[0], "в")
             && put_format(t, &args[1], args + 2, n - 2, true);
    else if (token_is(name, "puts") || token_is(name, "putchar"))
        ok = n == 1 && put_prefix(t, "Вывод", NULL, "в") && put_output_value(t, &args[0]);
    else if (token_is(name, "fputs") || token_is(name, "fputc") || token_is(name, "putc"))
        ok = n == 2 && put_prefix(t, "Вывод", &args[1], "в") && put_output_value(t, &args[0]);
    else if (token_is(name, "scanf"))
        ok = n >= 2 && put_prefix(t, "Ввод", NULL, "из") && put_inputs(t, args + 1, n - 1);
    else if (token_is(name, "fscanf"))
        ok = n >= 3 && put_prefix(t, "Ввод", &args[0], "из") && put_inputs(t, args + 2, n - 2);
    else if (token_is(name, "gets"))
        ok = n == 1 && put_prefix(t, "Ввод", NULL, "из") && put_inputs(t, args, 1);
    else if (token_is(name, "fgets"))
        ok = n == 3 && put_prefix(t, "Ввод", &args[2], "из") && put_inputs(t, args, 1);
    return ok;
}

static bool put_input_assignment(Text *t, const Span *target, const Token *name,
                                 const Span *args, size_t n)
{
    bool ok = false;

    if (token_is(name, "getchar"))
        ok = n == 0 && put_prefix(t, "Ввод", NULL, "из");
    else if (token_is(name, "getc") || token_is(name, "fgetc"))
        ok = n == 1 && put_prefix(t, "Ввод", &args[0], "из");

    return ok && put_expr(t, target->begin, target->end);
}

static bool put_io(Text *t, const Token *begin, const Token *end)
{
    const Token *eq = find_top(begin, end, "=");
    Span         target;
    Span         args[MAX_ARGS];
    size_t       n  = 0;
    bool         ok = false;

    if (eq == NULL)
        ok = split_call(begin, end, args, &n) && put_io_call(t, begin, args, n);
    else
        ok = find_target(begin, eq, true, &target) && split_call(eq + 1, end, args, &n)
             && put_input_assignment(t, &target, eq + 1, args, n);
    return ok;
}

// --------------------------------
// Подписи для парсера
// --------------------------------

int label_statement(const Token *begin, const Token *end, NodeKind kind, char **out)
{
    Text t  = { NULL, 0, 0, false };
    bool ok = kind == NODE_IO
              ? put_io(&t, begin, end)
              : put_simple(&t, begin, end, kind);

    if (!ok && !t.no_memory && contains_null(begin, end))
    {
        const Token *eq = find_top(begin, end, "=");
        t.length = 0;
        if (eq != NULL)
        {
            put_tokens(&t, begin, eq);
            text_put(&t, " := ");
            put_tokens(&t, eq + 1, end);
        }
        else put_tokens(&t, begin, end);
        ok = true;
    }
    return text_finish(&t, ok, out);
}

int label_memory_initializer(const Token *begin, const Token *end, char **out)
{
    Text t = { NULL, 0, 0, false };
    const Token *eq   = find_top(begin, end, "=");
    const Token *name = eq == NULL ? NULL : declaration_name(begin, eq, true);

    if (name != NULL)
    {
        text_put_token(&t, name);
        text_put(&t, " := 0");
    }
    return text_finish(&t, name != NULL, out);
}

static const Token *parameter_name(const Token *begin, const Token *end)
{
    const Token *suffix = begin;
    const Token *name   = NULL;

    while (suffix < end && !is_open(suffix))
        suffix++;

    if (end - suffix >= 2 && is_punct(suffix, "(") && is_punct(suffix + 1, "*"))
    {
        const Token *close = find_close(suffix, end);

        if (close != NULL) name = declaration_name(suffix + 1, close, false);
    }
    else
        name = declaration_name(begin, suffix, true);

    return name;
}

int label_function_start(const Token *name, const Token *begin, const Token *end, char **out)
{
    Text t = { NULL, 0, 0, false };
    bool ok = true;
    const Token *part = begin;

    text_put_token(&t, name);
    text_put(&t, "(");
    if (end - begin == 1 && token_is(begin, "void")) part = end;
    while (part < end && ok)
    {
        const Token *comma    = find_top(part, end, ",");
        const Token *part_end = comma != NULL ? comma : end;
        const Token *param    = part_end - part == 1 && token_is(part, "...")
                                ? part
                                : parameter_name(part, part_end);

        ok = param != NULL;
        if (ok)
        {
            if (part != begin) text_put(&t, ", ");
            text_put_token(&t, param);
        }
        part = comma != NULL ? comma + 1 : end;
    }
    text_put(&t, ")");
    return text_finish(&t, ok, out);
}

int label_expression(const Token *begin, const Token *end, char **out)
{
    Text t  = { NULL, 0, 0, false };
    bool ok = put_expr(&t, begin, end);

    if (!ok && !t.no_memory && contains_null(begin, end))
    {
        t.length = 0;
        put_tokens(&t, begin, end);
        ok = true;
    }

    return text_finish(&t, ok, out);
}

// --------------------------------
// Цикл for
// --------------------------------

// Ведущий ноль в C означает восьмеричную запись
static bool decimal_value(const Token *begin, const Token *end, long long *value)
{
    bool ok = end - begin == 1 && begin->kind == TOK_NUMBER && begin->length <= 18
              && (begin->length == 1 || begin->start[0] != '0');

    *value = 0;
    for (size_t i = 0; i < begin->length && ok; i++)
    {
        ok     = is_digit(begin->start[i]);
        *value = *value * 10 + (begin->start[i] - '0');
    }
    return ok;
}

static int step_direction(const Token *v, const Token *begin, const Token *end, const Token **k)
{
    int       direction = 0;
    long long value     = 0;

    *k = NULL;
    if (end - begin == 2 && same_text(begin, v) && is_step(begin + 1))
        direction = is_punct(begin + 1, "++") ? 1 : -1;
    else if (end - begin == 2 && same_text(begin + 1, v) && is_step(begin))
        direction = is_punct(begin, "++") ? 1 : -1;
    else if (end - begin == 3 && same_text(begin, v)
             && (is_punct(begin + 1, "+=") || is_punct(begin + 1, "-="))
             && (begin[2].kind == TOK_IDENT || decimal_value(begin + 2, end, &value)))
    {
        direction = is_punct(begin + 1, "+=") ? 1 : -1;
        *k        = begin + 2;
    }
    return direction;
}

// Для строгого сравнения сдвигаем границу на единицу
static bool put_range_end(Text *t, const Token *cmp, const Token *begin, const Token *end)
{
    bool      strict = is_punct(cmp, "<") || is_punct(cmp, ">");
    int       shift  = is_punct(cmp, "<") ? -1 : 1;
    long long value  = 0;
    bool      ok     = true;

    if (!strict)
        ok = put_expr(t, begin, end);
    else if (decimal_value(begin, end, &value))
    {
        char buf[32];

        snprintf(buf, sizeof buf, "%lld", value + shift);
        text_put(t, buf);
    }
    else
    {
        ok = put_operand(t, begin, end);
        text_put(t, shift < 0 ? " - 1" : " + 1");
    }
    return ok;
}

int label_for(const Token *init_begin, const Token *init_end,
              const Token *cond_begin, const Token *cond_end,
              const Token *step_begin, const Token *step_end,
              ForRange *out, char **out_label)
{
    Text         var  = { NULL, 0, 0, false };
    Text         from = { NULL, 0, 0, false };
    Text         to   = { NULL, 0, 0, false };
    Text         step = { NULL, 0, 0, false };
    const Token *eq   = find_top(init_begin, init_end, "=");
    const Token *v    = eq != NULL ? eq - 1 : NULL;
    const Token *cmp  = cond_begin + 1;
    const Token *k    = NULL;
    int          rc   = 0;
    bool         ok   = eq != NULL && names_only(init_begin, eq, 1) && eq + 1 < init_end;

    ok = ok && cond_end - cond_begin >= 3 && same_text(cond_begin, v)
         && (is_punct(cmp, "<") || is_punct(cmp, "<=") || is_punct(cmp, ">") || is_punct(cmp, ">="))
         && find_top_in(cmp + 1, cond_end, CONDITIONS, COUNT(CONDITIONS)) == NULL;

    if (ok)
    {
        int direction = step_direction(v, step_begin, step_end, &k);
        int expected  = is_punct(cmp, "<") || is_punct(cmp, "<=") ? 1 : -1;

        ok = direction == expected;
    }

    if (ok)
    {
        text_put_token(&var, v);
        ok = put_expr(&from, eq + 1, init_end) && put_range_end(&to, cmp, cmp + 1, cond_end);

        if (is_punct(cmp, ">") || is_punct(cmp, ">=")) text_put(&step, "-");
        if (k != NULL)
            text_put_token(&step, k);
        else
            text_put(&step, "1");
    }

    if (var.no_memory || from.no_memory || to.no_memory || step.no_memory) rc = -1;
    ok = ok && rc == 0;
    *out = (ForRange){ ok ? var.data  : NULL, ok ? from.data : NULL,
                       ok ? to.data   : NULL, ok ? step.data : NULL };
    *out_label = NULL;
    if (!ok)
    {
        free(var.data);
        free(from.data);
        free(to.data);
        free(step.data);

        if (rc == 0 && contains_null(init_begin, step_end))
        {
            Text label = { NULL, 0, 0, false };

            put_tokens(&label, init_begin, step_end);
            rc = text_finish(&label, true, out_label);
        }
    }
    return rc;
}
