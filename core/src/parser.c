#include "parser.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#include "classifier.h"
#include "labeler.h"

typedef enum { PARSE_OK, PARSE_FUNC_ERROR, PARSE_NO_MEMORY } ParseResult;

typedef struct
{
    const Token *toks;
    size_t       pos;
    size_t       eof;
    size_t       func_end;   // индекс закрывающей скобки функции
    int          depth;      // вложенность if, while и for
    Function    *func;
    WarningList *warnings;
    Diagnostic   func_err;
} Parser;

typedef struct
{
    size_t first;
    size_t lparen;
    size_t rparen;
    size_t lbrace;
} FuncHeader;

static ParseResult parse_statement(Parser *p, NodeList *list);

static const Token *current(const Parser *p)
{
    return &p->toks[p->pos];
}

static bool at(const Parser *p, const char *s)
{
    return token_is(current(p), s);
}

static ParseResult func_error(Parser *p, int line, const char *message)
{
    diag_set(&p->func_err, line, "%s", message);
    return PARSE_FUNC_ERROR;
}

// Границы токенов

// Правая граница b не входит в диапазон
static char *range_text(const Parser *p, size_t a, size_t b)
{
    char *s = NULL;

    if (a < b)
        s = token_range_text(&p->toks[a], &p->toks[b - 1]);
    else
    {
        s = malloc(1);
        if (s != NULL) s[0] = '\0';
    }
    return s;
}

// Если пары до limit нет, возвращаем limit
static size_t find_match(const Parser *p, size_t i, const char *open, const char *close,
                         size_t limit)
{
    size_t found = limit;
    int    depth = 0;

    while (i < limit && found == limit)
    {
        if (token_is(&p->toks[i], open))
            depth++;
        else if (token_is(&p->toks[i], close))
        {
            depth--;
            if (depth == 0) found = i;
        }
        i++;
    }
    return found;
}

// Фигурные скобки учитываем для инициализаторов массивов и структур
static size_t find_semicolon(const Parser *p, size_t i)
{
    size_t found = p->func_end;
    int    depth = 0;

    while (i < p->func_end && found == p->func_end)
    {
        const Token *t = &p->toks[i];

        if (token_is(t, "(") || token_is(t, "[") || token_is(t, "{"))
            depth++;
        else if (token_is(t, ")") || token_is(t, "]") || token_is(t, "}"))
            depth--;
        else if (depth == 0 && token_is(t, ";"))
            found = i;
        i++;
    }
    return found;
}

// Берём токены внутри скобок и ставим pos сразу за закрывающей
static ParseResult take_parens(Parser *p, size_t *a, size_t *b)
{
    ParseResult r     = PARSE_OK;
    size_t      close = p->func_end;

    if (!at(p, "("))
        r = func_error(p, current(p)->line, "ожидалась '('");
    else
        close = find_match(p, p->pos, "(", ")", p->func_end);

    if (r == PARSE_OK && close == p->func_end)
        r = func_error(p, current(p)->line, "не найдена парная ')'");

    if (r == PARSE_OK)
    {
        *a     = p->pos + 1;
        *b     = close;
        p->pos = close + 1;
    }
    return r;
}

// Создание узлов

static ParseResult enter_construct(Parser *p, int line)
{
    ParseResult r = PARSE_OK;

    p->depth++;
    if (p->depth > MAX_NESTING)
    {
        diag_set(&p->func_err, line, "превышена допустимая глубина вложенности (%d)", MAX_NESTING);
        r = PARSE_FUNC_ERROR;
    }
    return r;
}

// При ошибке освобождаем узел вместе с уже разобранным телом
static ParseResult finish_construct(Parser *p, NodeList *list, Node *node, ParseResult r)
{
    if (r == PARSE_OK)
    {
        p->depth--;
        node->end_line = p->toks[p->pos - 1].line;
        node_list_append(list, node);
    }
    else
    {
        node_free(node);
    }
    return r;
}

static ParseResult set_label(Node *node, int rc, char *label)
{
    ParseResult r = rc == 0 && node_set_label(node, label) == 0
                    ? PARSE_OK
                    : PARSE_NO_MEMORY;

    free(label);
    return r;
}

static ParseResult make_cond_node(const Parser *p, NodeKind kind, int line,
                                  size_t a, size_t b, Node **node)
{
    ParseResult r    = PARSE_NO_MEMORY;
    char       *cond = range_text(p, a, b);

    *node = NULL;
    if (cond != NULL)
    {
        *node = kind == NODE_IF
                ? node_new_if(line, cond)
                : node_new_while(line, cond);
        free(cond);
    }

    if (*node != NULL)
    {
        char *label = NULL;
        int   rc    = label_expression(&p->toks[a], &p->toks[b], &label);

        r = set_label(*node, rc, label);
    }
    return r;
}

// Берём первые два разделителя вне вложенных круглых скобок
static bool split_for_header(const Parser *p, size_t a, size_t b, size_t cut[2])
{
    size_t count = 0;
    int    depth = 0;

    for (size_t i = a; i < b; i++)
    {
        const Token *t = &p->toks[i];

        if (token_is(t, "("))
            depth++;
        else if (token_is(t, ")"))
            depth--;
        else if (depth == 0 && token_is(t, ";") && count < 2)
        {
            cut[count] = i;
            count++;
        }
    }
    return count == 2;
}

static ParseResult make_for_node(const Parser *p, int line, size_t a, size_t b,
                                 const size_t cut[2], Node **node)
{
    char       *init = range_text(p, a, cut[0]);
    char       *cond = range_text(p, cut[0] + 1, cut[1]);
    char       *step = range_text(p, cut[1] + 1, b);

    ParseResult r    = PARSE_NO_MEMORY;

    *node = NULL;
    if (init != NULL && cond != NULL && step != NULL) *node = node_new_for(line, init, cond, step);

    free(init);
    free(cond);
    free(step);

    if (*node != NULL)
    {
        ForRange range;
        char    *label = NULL;
        int      rc    = label_for(&p->toks[a], &p->toks[cut[0]],
                                   &p->toks[cut[0] + 1], &p->toks[cut[1]],
                                   &p->toks[cut[1] + 1], &p->toks[b], &range, &label);

        if (rc == 0 && node_set_for_range(*node, &range) != 0)
            rc = -1;
        r = set_label(*node, rc, label);
        for_range_clear(&range);
    }
    return r;
}

// Управляющие конструкции

// Ветка может быть одним оператором или блоком
static ParseResult parse_if(Parser *p, NodeList *list)
{
    int         line = current(p)->line;
    size_t      a    = 0;
    size_t      b    = 0;
    Node       *node = NULL;
    ParseResult r    = PARSE_OK;

    p->pos++;
    r = take_parens(p, &a, &b);
    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_cond_node(p, NODE_IF, line, a, b, &node);
    if (r == PARSE_OK) r = parse_statement(p, &node->as.if_node.then_branch);

    if (r == PARSE_OK && at(p, "else"))
    {
        p->pos++;
        r = parse_statement(p, &node->as.if_node.else_branch);
    }
    return finish_construct(p, list, node, r);
}

static ParseResult parse_while(Parser *p, NodeList *list)
{
    int         line = current(p)->line;
    size_t      a    = 0;
    size_t      b    = 0;
    Node       *node = NULL;
    ParseResult r    = PARSE_OK;

    p->pos++;
    r = take_parens(p, &a, &b);
    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_cond_node(p, NODE_WHILE, line, a, b, &node);
    if (r == PARSE_OK) r = parse_statement(p, &node->as.while_node.body);

    return finish_construct(p, list, node, r);
}

static ParseResult parse_for(Parser *p, NodeList *list)
{
    int         line   = current(p)->line;
    size_t      a      = 0;
    size_t      b      = 0;
    size_t      cut[2] = { 0, 0 };
    Node       *node   = NULL;
    ParseResult r      = PARSE_OK;

    p->pos++;
    r = take_parens(p, &a, &b);
    if (r == PARSE_OK && !split_for_header(p, a, b, cut))
        r = func_error(p, line, "неверный заголовок цикла 'for'");

    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_for_node(p, line, a, b, cut, &node);
    if (r == PARSE_OK) r = parse_statement(p, &node->as.for_node.body);

    return finish_construct(p, list, node, r);
}

// return допускается только перед закрывающей скобкой функции и при depth == 0
static ParseResult parse_return(Parser *p)
{
    int         line  = current(p)->line;
    size_t      start = p->pos + 1;
    size_t      semi  = find_semicolon(p, start);
    char       *expr  = NULL;
    char       *label = NULL;
    ParseResult r     = PARSE_OK;

    if (p->depth != 0 || semi + 1 != p->func_end)
        r = func_error(p, line, "'return' допустим только последним оператором функции");

    if (r == PARSE_OK && semi > start)
    {
        expr = range_text(p, start, semi);
        if (expr == NULL
            || label_expression(&p->toks[start], &p->toks[semi], &label) != 0
            || function_set_return_label(p->func, label) != 0)
            r = PARSE_NO_MEMORY;
    }

    if (r == PARSE_OK && function_set_return(p->func, expr) != 0) r = PARSE_NO_MEMORY;
    if (r == PARSE_OK)
    {
        p->func->return_line = line;
        p->pos               = semi + 1;
    }

    free(expr);
    free(label);
    return r;
}

// Простые операторы

static void statement_warnings(Parser *p, const Token *first, const Token *last, NodeKind kind)
{
    if (p->warnings != NULL)
    {
        if (kind == NODE_PROCESS && classifier_unknown_type(first, last))
            warning_add(p->warnings, p->func->name, first->line,
                        "тип не распознан, оператор показан как процесс");

        if (classifier_has_ternary(first, last))
            warning_add(p->warnings, p->func->name, first->line,
                        "тернарный оператор не развёрнут, оператор показан одним блоком");
    }
}

static ParseResult parse_simple(Parser *p, NodeList *list)
{
    const Token     *first  = current(p);
    size_t           semi   = find_semicolon(p, p->pos);
    const Token     *last   = &p->toks[semi];
    MemoryStatement  memory = semi == p->func_end ? MEMORY_NONE
                               : classifier_memory_statement(first, last);
    ParseResult      r      = PARSE_OK;

    if (semi == p->func_end)
        r = func_error(p, first->line, "не найден конец оператора ';'");
    else if (memory == MEMORY_SKIP)
        p->pos = semi + 1;
    else
    {
        NodeKind     kind = memory == MEMORY_INITIALIZER ? NODE_DECL
                            : classify_statement(first, last);
        char        *text = token_range_text(first, last);
        Node        *node = NULL;

        if (text != NULL) node = node_new_simple(kind, first->line, text);
        free(text);

        if (node != NULL)
        {
            char *label = NULL;
            int   rc    = memory == MEMORY_INITIALIZER
                          ? label_memory_initializer(first, last, &label)
                          : label_statement(first, last, kind, &label);

            node->end_line = last->line;
            r = set_label(node, rc, label);
            if (r != PARSE_OK)
            {
                node_free(node);
                node = NULL;
            }
        }

        if (node == NULL)
            r = PARSE_NO_MEMORY;
        else
        {
            statement_warnings(p, first, last, kind);
            node_list_append(list, node);
            p->pos = semi + 1;
        }
    }
    return r;
}

// Разбор тела

// Операторы блока идут прямо в переданный список
static ParseResult parse_block(Parser *p, NodeList *list)
{
    size_t      close = find_match(p, p->pos, "{", "}", p->func_end);
    ParseResult r     = PARSE_OK;

    p->pos++;
    while (r == PARSE_OK && p->pos < close)
        r = parse_statement(p, list);

    if (r == PARSE_OK) p->pos = close + 1;
    return r;
}

static const char *forbidden_word(const Parser *p)
{
    static const char *const FORBIDDEN[] = { "break", "continue", "goto", "do", "switch", NULL };
    const char *word = NULL;

    for (size_t i = 0; word == NULL && FORBIDDEN[i] != NULL; i++)
    {
        if (at(p, FORBIDDEN[i])) word = FORBIDDEN[i];
    }
    return word;
}

static ParseResult unsupported(Parser *p, const char *word)
{
    int line = current(p)->line;

    if (strcmp(word, "do") == 0)
        diag_set(&p->func_err, line, "конструкция 'do-while' пока не поддерживается");
    else if (strcmp(word, "switch") == 0)
        diag_set(&p->func_err, line, "конструкция 'switch' пока не поддерживается");
    else
        diag_set(&p->func_err, line, "'%s' не поддерживается: код должен быть структурным", word);

    return PARSE_FUNC_ERROR;
}

static ParseResult parse_statement(Parser *p, NodeList *list)
{
    ParseResult r         = PARSE_OK;
    const char *forbidden = forbidden_word(p);

    if (p->pos >= p->func_end)
        r = func_error(p, current(p)->line, "неожиданный конец функции");
    else if (at(p, "{"))
        r = parse_block(p, list);
    else if (at(p, "if"))
        r = parse_if(p, list);
    else if (at(p, "while"))
        r = parse_while(p, list);
    else if (at(p, "for"))
        r = parse_for(p, list);
    else if (at(p, "return"))
        r = parse_return(p);
    else if (forbidden != NULL)
        r = unsupported(p, forbidden);
    else if (at(p, ";"))
        p->pos++;
    else
        r = parse_simple(p, list);

    return r;
}

// Разбор файла

static bool returns_void(const Parser *p, const FuncHeader *h)
{
    bool has_void = false;
    bool pointer  = false;

    for (size_t i = h->first; i + 1 < h->lparen; i++)
    {
        has_void = has_void || token_is(&p->toks[i], "void");
        pointer  = pointer || token_is(&p->toks[i], "*");
    }
    return has_void && !pointer;
}

static ParseResult new_function(Parser *p, Program *program, const FuncHeader *h)
{
    char *sig  = token_range_text(&p->toks[h->first], &p->toks[h->rparen]);
    char *name = NULL;

    if (h->lparen > h->first) name = range_text(p, h->lparen - 1, h->lparen);

    p->func = NULL;
    if (sig != NULL && name != NULL) p->func = function_new(name, sig, p->toks[h->first].line);

    free(sig);
    free(name);

    if (p->func != NULL) program_add_function(program, p->func);
    return p->func != NULL ? PARSE_OK : PARSE_NO_MEMORY;
}

static int parse_function(Parser *p, Program *program, const FuncHeader *h,
                          Diagnostic *err, size_t *next)
{
    ParseResult r = PARSE_OK;

    // Заранее находим конец функции, чтобы знать, откуда продолжить после ошибки
    p->func_end = find_match(p, h->lbrace, "{", "}", p->eof);
    *next       = p->func_end < p->eof
                  ? p->func_end + 1
                  : p->eof;

    r = new_function(p, program, h);
    if (r == PARSE_OK && p->func_end == p->eof)
        r = func_error(p, p->toks[h->lbrace].line, "не найдена закрывающая скобка функции");
    else if (r == PARSE_OK)
    {
        p->depth = 0;
        p->pos   = h->lbrace + 1;
        diag_clear(&p->func_err);

        while (r == PARSE_OK && p->pos < p->func_end)
            r = parse_statement(p, &p->func->body);
        if (r == PARSE_OK)
        {
            char *label = NULL;

            p->func->end_line = p->toks[p->func_end].line;
            if (!token_is(&p->toks[h->lparen - 1], "main")
                && (label_function_start(&p->toks[h->lparen - 1], &p->toks[h->lparen + 1],
                                         &p->toks[h->rparen], &label) != 0
                    || function_set_start_label(p->func, label) != 0))
                r = PARSE_NO_MEMORY;
            free(label);

            if (r == PARSE_OK && returns_void(p, h) && p->func->return_expr == NULL
                && function_set_return_label(p->func, "ПУСТО") != 0)
                r = PARSE_NO_MEMORY;
        }
    }

    if (r == PARSE_FUNC_ERROR
        && function_set_error(p->func, p->func_err.line, p->func_err.message) != 0)
        r = PARSE_NO_MEMORY;

    if (r == PARSE_NO_MEMORY) diag_set(err, 0, "недостаточно памяти");
    return r == PARSE_NO_MEMORY ? -1 : 0;
}

// На верхнем уровне считаем { после ) началом тела функции
static size_t scan_element(const Parser *p, size_t first, FuncHeader *h, bool *is_function)
{
    size_t i          = first;
    int    depth      = 0;
    bool   have_paren = false;
    bool   done       = false;

    h->first     = first;
    h->lparen    = first;
    h->rparen    = first;
    h->lbrace    = first;
    *is_function = false;

    while (i < p->eof && !done)
    {
        const Token *t = &p->toks[i];

        if (token_is(t, "("))
        {
            if (depth == 0)
            {
                h->lparen  = i;
                have_paren = true;
            }
            depth++;
            i++;
        }
        else if (token_is(t, ")"))
        {
            depth--;
            if (depth == 0) h->rparen = i;
            i++;
        }
        else if (depth == 0 && token_is(t, ";"))
        {
            done = true;
            i++;
        }
        else if (depth == 0 && token_is(t, "{") && have_paren && h->rparen + 1 == i)
        {
            h->lbrace    = i;
            *is_function = true;
            done         = true;
        }
        else if (depth == 0 && token_is(t, "{"))
        {
            // Пропускаем инициализатор или тело структуры
            size_t close = find_match(p, i, "{", "}", p->eof);

            i = close < p->eof
                ? close + 1
                : p->eof;
        }
        else
        {
            i++;
        }
    }
    return i;
}

int parse_program(const TokenArray *tokens, Program *program,
                  WarningList *warnings, Diagnostic *err)
{
    Parser p;
    size_t i  = 0;
    int    rc = 0;

    p.toks     = tokens->items;
    p.pos      = 0;
    p.eof      = tokens->count - 1;
    p.func_end = p.eof;
    p.depth    = 0;
    p.func     = NULL;
    p.warnings = warnings;
    diag_clear(&p.func_err);

    while (rc == 0 && i < p.eof)
    {
        FuncHeader h;
        bool       is_function = false;

        i = scan_element(&p, i, &h, &is_function);
        if (is_function) rc = parse_function(&p, program, &h, err, &i);
    }
    return rc;
}
