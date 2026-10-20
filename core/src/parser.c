/*
 * Прототип: построение дерева рекурсивным спуском — одна функция на конструкцию.
 * Упрощения: прочее на верхнем уровне пропускается до ';' вне скобок;
 * указатели на функции в заголовке не поддерживаются.
 */

#include "parser.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#include "classifier.h"

// Ошибка функции не прерывает разбор файла, нехватка памяти — прерывает
typedef enum { PARSE_OK, PARSE_FUNC_ERROR, PARSE_NOMEM } ParseResult;

typedef struct
{
    const Token *tok;
    size_t       pos;
    size_t       eof;        // индекс TOK_EOF
    size_t       func_end;   // индекс закрывающей '}' текущей функции
    int          depth;
    Function    *func;
    WarningList *warnings;
    Diagnostic   ferr;       // ошибка текущей функции: записывается один раз, где обнаружена
} Parser;

// Положение определения функции в массиве токенов
typedef struct
{
    size_t first;    // первый токен заголовка
    size_t lparen;   // скобки параметров
    size_t rparen;
    size_t lbrace;   // '{' тела
} FuncHeader;

static ParseResult parse_statement(Parser *p, NodeList *list);

static const Token *cur(const Parser *p)                 { return &p->tok[p->pos]; }
static bool         at (const Parser *p, const char *s)  { return token_is(cur(p), s); }

static ParseResult func_error(Parser *p, int line, const char *message)
{
    diag_set(&p->ferr, line, "%s", message);
    return PARSE_FUNC_ERROR;
}

// Текст токенов [a, b); для пустого диапазона — "" (так передаются пустые части for)
static char *range_text(const Parser *p, size_t a, size_t b)
{
    char *s = NULL;

    if (a < b)
    {
        s = token_range_text(&p->tok[a], &p->tok[b - 1]);
    }
    else
    {
        s = malloc(1);
        if (s != NULL) s[0] = '\0';
    }
    return s;
}

// Индекс скобки close, парной open в позиции i; limit — если пары нет до limit
static size_t match(const Parser *p, size_t i, const char *open, const char *close, size_t limit)
{
    size_t found = limit;
    int    depth = 0;

    for (; i < limit && found == limit; i++)
    {
        if (token_is(&p->tok[i], open))
            depth++;
        else if (token_is(&p->tok[i], close) && --depth == 0)
            found = i;
    }
    return found;
}

// Конец простого оператора: ';' вне скобок; func_end — если не найден
static size_t find_semicolon(const Parser *p, size_t i)
{
    size_t found = p->func_end;
    int    depth = 0;

    for (; i < p->func_end && found == p->func_end; i++)
    {
        const Token *t = &p->tok[i];

        if (token_is(t, "(") || token_is(t, "[") || token_is(t, "{"))
            depth++;
        else if (token_is(t, ")") || token_is(t, "]") || token_is(t, "}"))
            depth--;
        else if (depth == 0 && token_is(t, ";"))
            found = i;
    }
    return found;
}

// "( … )" в текущей позиции; [*a, *b) — токены внутри скобок
static ParseResult paren_group(Parser *p, size_t *a, size_t *b)
{
    ParseResult r     = PARSE_OK;
    size_t      close = p->func_end;

    if (!at(p, "("))
        r = func_error(p, cur(p)->line, "ожидалась '('");
    else
        close = match(p, p->pos, "(", ")", p->func_end);

    if (r == PARSE_OK && close == p->func_end)
        r = func_error(p, cur(p)->line, "не найдена парная ')'");

    if (r == PARSE_OK)
    {
        *a     = p->pos + 1;
        *b     = close;
        p->pos = close + 1;
    }
    return r;
}

static ParseResult enter_construct(Parser *p, int line)
{
    ParseResult r = PARSE_OK;

    if (++p->depth > MAX_NESTING)
    {
        diag_set(&p->ferr, line, "превышена допустимая глубина вложенности (%d)", MAX_NESTING);
        r = PARSE_FUNC_ERROR;
    }
    return r;
}

// Узел if или while с условием из токенов [a, b)
static ParseResult make_cond_node(const Parser *p, NodeKind kind, int line,
                                  size_t a, size_t b, Node **node)
{
    char *cond = range_text(p, a, b);

    *node = NULL;
    if (cond != NULL)
    {
        *node = kind == NODE_IF
                ? node_new_if(line, cond)
                : node_new_while(line, cond);
        free(cond);
    }
    return *node != NULL ? PARSE_OK : PARSE_NOMEM;
}

// Части заголовка for разделены двумя ';' вне вложенных скобок; true — обе найдены
static bool split_for_header(const Parser *p, size_t a, size_t b, size_t cut[2])
{
    size_t ncut  = 0;
    int    depth = 0;

    for (size_t i = a; i < b; i++)
    {
        const Token *t = &p->tok[i];

        if (token_is(t, "("))
            depth++;
        else if (token_is(t, ")"))
            depth--;
        else if (depth == 0 && token_is(t, ";") && ncut < 2)
            cut[ncut++] = i;
    }
    return ncut == 2;
}

static ParseResult make_for_node(const Parser *p, int line, size_t a, size_t b,
                                 const size_t cut[2], Node **node)
{
    char *init = range_text(p, a, cut[0]);
    char *cond = range_text(p, cut[0] + 1, cut[1]);
    char *step = range_text(p, cut[1] + 1, b);

    *node = init != NULL && cond != NULL && step != NULL
            ? node_new_for(line, init, cond, step)
            : NULL;

    free(init);
    free(cond);
    free(step);
    return *node != NULL ? PARSE_OK : PARSE_NOMEM;
}

// Узел, ещё не добавленный в список, освобождает тот, кто его создал
static ParseResult finish_construct(Parser *p, NodeList *list, Node *node, ParseResult r)
{
    if (r == PARSE_OK)
    {
        p->depth--;
        node_list_append(list, node);
    }
    else
    {
        node_free(node);
    }
    return r;
}

static ParseResult parse_if(Parser *p, NodeList *list)
{
    int    line = cur(p)->line;
    size_t a    = 0;
    size_t b    = 0;
    Node  *node = NULL;

    p->pos++;
    ParseResult r = paren_group(p, &a, &b);

    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_cond_node(p, NODE_IF, line, a, b, &node);

    // Ветка — блок или один оператор; else if — обычный if внутри ветки else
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
    int    line = cur(p)->line;
    size_t a    = 0;
    size_t b    = 0;
    Node  *node = NULL;

    p->pos++;
    ParseResult r = paren_group(p, &a, &b);

    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_cond_node(p, NODE_WHILE, line, a, b, &node);
    if (r == PARSE_OK) r = parse_statement(p, &node->as.while_node.body);

    return finish_construct(p, list, node, r);
}

static ParseResult parse_for(Parser *p, NodeList *list)
{
    int    line   = cur(p)->line;
    size_t a      = 0;
    size_t b      = 0;
    size_t cut[2] = { 0, 0 };
    Node  *node   = NULL;

    p->pos++;
    ParseResult r = paren_group(p, &a, &b);

    if (r == PARSE_OK && !split_for_header(p, a, b, cut))
        r = func_error(p, line, "неверный заголовок цикла 'for'");

    if (r == PARSE_OK) r = enter_construct(p, line);
    if (r == PARSE_OK) r = make_for_node(p, line, a, b, cut, &node);
    if (r == PARSE_OK) r = parse_statement(p, &node->as.for_node.body);

    return finish_construct(p, list, node, r);
}

// return допустим только на верхнем уровне и только прямо перед '}' функции
static ParseResult parse_return(Parser *p)
{
    int         line  = cur(p)->line;
    size_t      start = p->pos + 1;
    size_t      semi  = find_semicolon(p, start);
    char       *expr  = NULL;   // для "return;" выражения нет
    ParseResult r     = PARSE_OK;

    if (p->depth != 0 || semi + 1 != p->func_end)
        r = func_error(p, line, "'return' допустим только последним оператором функции");

    if (r == PARSE_OK && semi > start)
    {
        expr = range_text(p, start, semi);
        if (expr == NULL) r = PARSE_NOMEM;
    }

    if (r == PARSE_OK && function_set_return(p->func, expr) != 0) r = PARSE_NOMEM;
    if (r == PARSE_OK) p->pos = semi + 1;

    free(expr);
    return r;
}

// Все предупреждения собраны здесь: их отключение или удаление не затрагивает остальной разбор
static void statement_warnings(Parser *p, const Token *first, const Token *last, NodeKind kind)
{
    if (p->warnings != NULL)
    {
        // Для вызова и ввода/вывода блок определён верно, предупреждать не о чем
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
    const Token *first = cur(p);
    size_t       semi  = find_semicolon(p, p->pos);
    ParseResult  r     = PARSE_OK;

    if (semi == p->func_end)
    {
        r = func_error(p, first->line, "не найден конец оператора ';'");
    }
    else
    {
        const Token *last = &p->tok[semi];
        NodeKind     kind = classify_statement(first, last);
        char        *text = token_range_text(first, last);
        Node        *node = text != NULL ? node_new_simple(kind, first->line, text) : NULL;

        statement_warnings(p, first, last, kind);
        free(text);

        if (node == NULL)
        {
            r = PARSE_NOMEM;
        }
        else
        {
            node_list_append(list, node);
            p->pos = semi + 1;
        }
    }
    return r;
}

// Блок без конструкции узла не образует: его операторы идут в окружающий список
static ParseResult parse_block(Parser *p, NodeList *list)
{
    size_t      close = match(p, p->pos, "{", "}", p->func_end);
    ParseResult r     = PARSE_OK;

    p->pos++;
    while (r == PARSE_OK && p->pos < close) r = parse_statement(p, list);

    if (r == PARSE_OK) p->pos = close + 1;
    return r;
}

// Слово, с которого начинается неподдерживаемая конструкция; NULL — такого нет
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
    int line = cur(p)->line;

    if (strcmp(word, "do") == 0)
        diag_set(&p->ferr, line, "конструкция 'do-while' пока не поддерживается");
    else if (strcmp(word, "switch") == 0)
        diag_set(&p->ferr, line, "конструкция 'switch' пока не поддерживается");
    else
        diag_set(&p->ferr, line, "'%s' не поддерживается: код должен быть структурным", word);

    return PARSE_FUNC_ERROR;
}

static ParseResult parse_statement(Parser *p, NodeList *list)
{
    ParseResult r         = PARSE_OK;
    const char *forbidden = forbidden_word(p);

    if (p->pos >= p->func_end)
        r = func_error(p, cur(p)->line, "неожиданный конец функции");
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
        p->pos++;   // пустой оператор
    else
        r = parse_simple(p, list);

    return r;
}

static ParseResult new_function(Parser *p, Program *program, const FuncHeader *h)
{
    char *sig  = token_range_text(&p->tok[h->first], &p->tok[h->rparen]);
    char *name = h->lparen > h->first
                 ? token_range_text(&p->tok[h->lparen - 1], &p->tok[h->lparen - 1])
                 : NULL;

    p->func = sig != NULL && name != NULL
              ? function_new(name, sig, p->tok[h->first].line)
              : NULL;

    free(sig);
    free(name);

    if (p->func != NULL) program_add_function(program, p->func);
    return p->func != NULL ? PARSE_OK : PARSE_NOMEM;
}

/* Определение функции по заголовку h. *next — индекс, с которого продолжается разбор
 * файла. 0 — успех (в том числе функция с ошибкой разбора); -1 — нехватка памяти. */
static int parse_function(Parser *p, Program *program, const FuncHeader *h,
                          Diagnostic *err, size_t *next)
{
    // Конец функции ищется заранее: при ошибке разбор продолжается сразу за ним
    p->func_end = match(p, h->lbrace, "{", "}", p->eof);
    *next       = p->func_end < p->eof ? p->func_end + 1 : p->eof;

    ParseResult r = new_function(p, program, h);

    if (r == PARSE_OK && p->func_end == p->eof)
    {
        r = func_error(p, p->tok[h->lbrace].line, "не найдена закрывающая скобка функции");
    }
    else if (r == PARSE_OK)
    {
        p->depth = 0;
        p->pos   = h->lbrace + 1;
        diag_clear(&p->ferr);

        while (r == PARSE_OK && p->pos < p->func_end) r = parse_statement(p, &p->func->body);
    }

    // function_set_error освобождает уже построенную часть тела
    if (r == PARSE_FUNC_ERROR && function_set_error(p->func, p->ferr.line, p->ferr.message) != 0)
        r = PARSE_NOMEM;

    if (r == PARSE_NOMEM) diag_set(err, 0, "недостаточно памяти");
    return r == PARSE_NOMEM ? -1 : 0;
}

/* Элемент верхнего уровня, начиная с first, тянется до ';' вне скобок (прототип или
 * глобальное объявление) или до '{' сразу после ')' (определение функции).
 * Возвращает индекс за ';' или индекс '{'; *is_function — что найдено. */
static size_t scan_element(const Parser *p, size_t first, FuncHeader *h, bool *is_function)
{
    size_t i          = first;
    int    depth      = 0;
    bool   have_paren = false;
    bool   done       = false;

    h->first     = first;
    h->rparen    = 0;
    *is_function = false;

    while (i < p->eof && !done)
    {
        const Token *t = &p->tok[i];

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
            if (--depth == 0) h->rparen = i;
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
            // Инициализатор вида int t[] = {1, 2}; — фигурные скобки пропускаются
            size_t close = match(p, i, "{", "}", p->eof);
            i = close < p->eof ? close + 1 : p->eof;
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
    memset(&p, 0, sizeof p);
    p.tok      = tokens->items;
    p.eof      = tokens->count - 1;
    p.warnings = warnings;

    size_t i  = 0;
    int    rc = 0;

    while (rc == 0 && i < p.eof)
    {
        FuncHeader h;
        bool       is_function = false;

        i = scan_element(&p, i, &h, &is_function);
        if (is_function) rc = parse_function(&p, program, &h, err, &i);
    }
    return rc;
}
