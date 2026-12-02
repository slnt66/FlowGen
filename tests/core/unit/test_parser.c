#include <stdio.h>
#include <string.h>

#include "lexer.h"
#include "parser.h"
#include "test.h"

static TokenArray  toks;
static Program    *prog;
static WarningList warnings;
static Diagnostic  err;

// Подготовка входа и проверки узлов

static int parse(const char *code)
{
    int rc = -2;

    program_free(prog);
    token_array_free(&toks);
    prog = program_new("test.c");
    warning_list_init(&warnings);
    diag_clear(&err);

    if (prog != NULL && lexer_tokenize(code, strlen(code), &toks, &err) == 0)
        rc = parse_program(&toks, prog, &warnings, &err);
    return rc;
}

static Function *func_at(size_t index)
{
    Function *f = prog->head;

    for (size_t i = 0; i < index && f != NULL; i++)
        f = f->next;
    return f;
}

static Node *node_at(const NodeList *list, size_t index)
{
    Node *n = list->head;

    for (size_t i = 0; i < index && n != NULL; i++)
        n = n->next;
    return n;
}

static void check_simple(const Node *n, NodeKind kind, int line, const char *text)
{
    if (n == NULL)
    {
        CHECK(n != NULL);
    }
    else
    {
        CHECK_INT(n->kind, kind);
        CHECK_INT(n->line, line);
        CHECK_STR(n->as.simple.text, text);
    }
}

static void check_func_error(const char *code, int line, const char *message)
{
    Function *f = NULL;

    CHECK_INT(parse(code), 0);
    f = func_at(0);
    if (f == NULL)
    {
        CHECK(f != NULL);
    }
    else
    {
        CHECK_INT(f->status, FUNC_ERROR);
        CHECK_INT(f->error_line, line);
        CHECK_STR(f->error_message, message);
        CHECK_INT(f->body.count, 0);
    }
}

// Конструкции и ошибки разбора

static void test_spec_example(void)
{
    const char *code =
        "int sum(int n) {\n"
        "    int s = 0;\n"
        "    for (int i = 1; i <= n; i++) {\n"
        "        if (i % 2 == 0) {\n"
        "            s += i;\n"
        "        }\n"
        "    }\n"
        "    printf(\"%d\\n\", s);\n"
        "    return s;\n"
        "}\n"
        "\n"
        "int find(int x) {\n"
        "    do { x--; } while (x > 0);\n"
        "    return x;\n"
        "}\n";
    Function *f = NULL;
    Node     *loop = NULL;
    Node     *check = NULL;

    REQUIRE(parse(code) == 0);
    REQUIRE(prog->count == 2);

    f = func_at(0);
    CHECK_STR(f->name, "sum");
    CHECK_STR(f->signature, "int sum(int n)");
    CHECK_INT(f->line, 1);
    CHECK_INT(f->status, FUNC_OK);
    CHECK_STR(f->return_expr, "s");
    REQUIRE(f->body.count == 3);

    check_simple(node_at(&f->body, 0), NODE_DECL, 2, "int s = 0;");

    loop = node_at(&f->body, 1);
    REQUIRE(loop->kind == NODE_FOR);
    CHECK_INT(loop->line, 3);
    CHECK_STR(loop->as.for_node.init, "int i = 1");
    CHECK_STR(loop->as.for_node.cond, "i <= n");
    CHECK_STR(loop->as.for_node.step, "i++");
    REQUIRE(loop->as.for_node.body.count == 1);

    check = loop->as.for_node.body.head;
    REQUIRE(check->kind == NODE_IF);
    CHECK_INT(check->line, 4);
    CHECK_STR(check->as.if_node.cond, "i % 2 == 0");
    CHECK_INT(check->as.if_node.else_branch.count, 0);
    check_simple(check->as.if_node.then_branch.head, NODE_PROCESS, 5, "s += i;");

    check_simple(node_at(&f->body, 2), NODE_IO, 8, "printf(\"%d\\n\", s);");

    f = func_at(1);
    CHECK_STR(f->name, "find");
    CHECK_INT(f->line, 12);
    CHECK_INT(f->status, FUNC_ERROR);
    CHECK_INT(f->error_line, 13);
    CHECK_STR(f->error_message, "конструкция 'do-while' пока не поддерживается");
    CHECK(f->return_expr == NULL);
    CHECK_INT(f->body.count, 0);
}

static void test_while_and_if_else(void)
{
    const char *code =
        "void f(int x) {\n"
        "    while (x > 0) {\n"
        "        if (x % 2) {\n"
        "            puts(\"odd\");\n"
        "        } else {\n"
        "            x = x / 2;\n"
        "        }\n"
        "    }\n"
        "}\n";
    Function *f = NULL;
    Node     *loop = NULL;
    Node     *check = NULL;

    REQUIRE(parse(code) == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK(f->return_expr == NULL);
    REQUIRE(f->body.count == 1);

    loop = f->body.head;
    REQUIRE(loop->kind == NODE_WHILE);
    CHECK_STR(loop->as.while_node.cond, "x > 0");
    REQUIRE(loop->as.while_node.body.count == 1);

    check = loop->as.while_node.body.head;
    REQUIRE(check->kind == NODE_IF);
    check_simple(check->as.if_node.then_branch.head, NODE_IO, 4, "puts(\"odd\");");
    check_simple(check->as.if_node.else_branch.head, NODE_PROCESS, 6, "x = x / 2;");
}

static void test_bodies_without_braces(void)
{
    const char *code =
        "void f(int n) {\n"
        "    if (n > 0) n--; else n++;\n"
        "    while (n < 10) n += 2;\n"
        "    for (int i = 0; i < n; i++) total(i);\n"
        "}\n";
    Function *f = NULL;
    Node     *n = NULL;

    REQUIRE(parse(code) == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    REQUIRE(f->body.count == 3);

    n = node_at(&f->body, 0);
    REQUIRE(n->kind == NODE_IF);
    check_simple(n->as.if_node.then_branch.head, NODE_PROCESS, 2, "n--;");
    check_simple(n->as.if_node.else_branch.head, NODE_PROCESS, 2, "n++;");

    n = node_at(&f->body, 1);
    REQUIRE(n->kind == NODE_WHILE);
    check_simple(n->as.while_node.body.head, NODE_PROCESS, 3, "n += 2;");

    n = node_at(&f->body, 2);
    REQUIRE(n->kind == NODE_FOR);
    check_simple(n->as.for_node.body.head, NODE_CALL, 4, "total(i);");
}

static void test_else_if(void)
{
    const char *code =
        "void f(int x) {\n"
        "    if (x < 0) a();\n"
        "    else if (x == 0) b();\n"
        "    else c();\n"
        "}\n";
    Node *outer = NULL;
    Node *inner = NULL;

    REQUIRE(parse(code) == 0);
    REQUIRE(func_at(0)->body.count == 1);

    outer = func_at(0)->body.head;
    REQUIRE(outer->kind == NODE_IF);
    CHECK_STR(outer->as.if_node.cond, "x < 0");
    REQUIRE(outer->as.if_node.else_branch.count == 1);

    inner = outer->as.if_node.else_branch.head;
    REQUIRE(inner->kind == NODE_IF);
    CHECK_INT(inner->line, 3);
    CHECK_STR(inner->as.if_node.cond, "x == 0");
    check_simple(inner->as.if_node.then_branch.head, NODE_CALL, 3, "b();");
    check_simple(inner->as.if_node.else_branch.head, NODE_CALL, 4, "c();");
}

static void test_for_empty_parts(void)
{
    const char *code =
        "void f(void) {\n"
        "    for (;;) tick();\n"
        "    for (i = g(1, 2); ; ) step();\n"
        "}\n";
    Node *n = NULL;

    REQUIRE(parse(code) == 0);
    REQUIRE(func_at(0)->body.count == 2);

    n = node_at(&func_at(0)->body, 0);
    CHECK_STR(n->as.for_node.init, "");
    CHECK_STR(n->as.for_node.cond, "");
    CHECK_STR(n->as.for_node.step, "");

    n = node_at(&func_at(0)->body, 1);
    CHECK_STR(n->as.for_node.init, "i = g(1, 2)");
    CHECK_STR(n->as.for_node.cond, "");
    CHECK_STR(n->as.for_node.step, "");
}

static void test_for_null_header(void)
{
    const char *code =
        "void f(void) {\n"
        "    for (; p != NULL; p = next(p)) g();\n"
        "    for (int *p = NULL; p < end; p++) g();\n"
        "}\n";
    Function *f = NULL;
    Node     *n = NULL;

    REQUIRE(parse(code) == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    REQUIRE(f->body.count == 2);

    n = node_at(&f->body, 0);
    REQUIRE(n != NULL && n->kind == NODE_FOR);
    CHECK_STR(n->as.for_node.init, "");
    CHECK_STR(n->as.for_node.cond, "p != NULL");
    CHECK_STR(n->as.for_node.step, "p = next(p)");
    CHECK(n->as.for_node.range.var == NULL && n->as.for_node.range.from == NULL
          && n->as.for_node.range.to == NULL && n->as.for_node.range.step == NULL);
    CHECK_STR(n->label, "; p != ПУСТО; p = next(p)");
    REQUIRE(n->as.for_node.body.head != NULL);
    CHECK_STR(n->as.for_node.body.head->label, "g()");

    n = node_at(&f->body, 1);
    REQUIRE(n != NULL && n->kind == NODE_FOR);
    CHECK_STR(n->as.for_node.init, "int *p = NULL");
    CHECK_STR(n->as.for_node.cond, "p < end");
    CHECK_STR(n->as.for_node.step, "p++");
    CHECK(n->as.for_node.range.var == NULL && n->as.for_node.range.from == NULL
          && n->as.for_node.range.to == NULL && n->as.for_node.range.step == NULL);
    CHECK_STR(n->label, "int *p = ПУСТО; p < end; p++");
}

static void test_nested_block(void)
{
    const char *code =
        "int f(int x) {\n"
        "    int s = 0;\n"
        "    {\n"
        "        int t = x * 2;\n"
        "        s = t + 1;\n"
        "    }\n"
        "    ;\n"
        "    return s;\n"
        "}\n";
    Function *f = NULL;

    REQUIRE(parse(code) == 0);
    f = func_at(0);
    REQUIRE(f->status == FUNC_OK);
    REQUIRE(f->body.count == 3);
    check_simple(node_at(&f->body, 0), NODE_DECL, 2, "int s = 0;");
    check_simple(node_at(&f->body, 1), NODE_DECL, 4, "int t = x * 2;");
    check_simple(node_at(&f->body, 2), NODE_PROCESS, 5, "s = t + 1;");
    CHECK_STR(f->return_expr, "s");
}

static void test_return_variants(void)
{
    REQUIRE(parse("void f(void) { a(); return; }") == 0);
    CHECK_INT(func_at(0)->status, FUNC_OK);
    CHECK(func_at(0)->return_expr == NULL);

    REQUIRE(parse("int f(int a, int b) { return (a + b) * 2; }") == 0);
    CHECK_STR(func_at(0)->return_expr, "(a + b) * 2");
    CHECK_INT(func_at(0)->body.count, 0);

    check_func_error("int f(int x) {\n    return x;\n    x++;\n}", 2,
                     "'return' допустим только последним оператором функции");
    check_func_error("int f(int x) {\n    if (x) {\n        return 1;\n    }\n    return 0;\n}", 3,
                     "'return' допустим только последним оператором функции");
    check_func_error("int f(int x) {\n    while (x) return x;\n    return 0;\n}", 2,
                     "'return' допустим только последним оператором функции");
}

static void test_forbidden_words(void)
{
    check_func_error("void f(void) {\n  while (1) {\n    break;\n  }\n}", 3,
                     "'break' не поддерживается: код должен быть структурным");
    check_func_error("void f(void) {\n  for (;;) continue;\n}", 2,
                     "'continue' не поддерживается: код должен быть структурным");
    check_func_error("void f(void) {\n  goto end;\n}", 2,
                     "'goto' не поддерживается: код должен быть структурным");
    check_func_error("void f(int x) {\n  switch (x) { case 1: a(); }\n}", 2,
                     "конструкция 'switch' пока не поддерживается");
}

static void test_nesting_limit(void)
{
    static char code[4096];
    size_t      len = 0;

    len += (size_t)sprintf(code + len, "void deep(void) {\n");
    for (int i = 0; i < MAX_NESTING; i++)
        len += (size_t)sprintf(code + len, "if (x) {\n");
    len += (size_t)sprintf(code + len, "a();\n");
    for (int i = 0; i < MAX_NESTING; i++)
        len += (size_t)sprintf(code + len, "}\n");
    len += (size_t)sprintf(code + len, "}\n");

    REQUIRE(parse(code) == 0);
    CHECK_INT(func_at(0)->status, FUNC_OK);

    len = 0;
    len += (size_t)sprintf(code + len, "void deeper(void) {\n");
    for (int i = 0; i <= MAX_NESTING; i++)
        len += (size_t)sprintf(code + len, "while (x)\n");
    len += (size_t)sprintf(code + len, "a();\n}\nvoid next(void) { b(); }\n");

    REQUIRE(parse(code) == 0);
    REQUIRE(prog->count == 2);
    CHECK_INT(func_at(0)->status, FUNC_ERROR);
    CHECK_INT(func_at(0)->error_line, MAX_NESTING + 2);
    CHECK_STR(func_at(0)->error_message, "превышена допустимая глубина вложенности (64)");
    CHECK_INT(func_at(1)->status, FUNC_OK);
    CHECK_INT(func_at(1)->body.count, 1);
}

static void test_skip_bad_function(void)
{
    const char *code =
        "void bad(int x) {\n"
        "    if (x) {\n"
        "        while (x) { x--; goto out; }\n"
        "    }\n"
        "}\n"
        "int good(void) {\n"
        "    int y = 1;\n"
        "    return y;\n"
        "}\n";

    REQUIRE(parse(code) == 0);
    REQUIRE(prog->count == 2);
    CHECK_INT(func_at(0)->status, FUNC_ERROR);
    CHECK_INT(func_at(0)->error_line, 3);
    CHECK_INT(func_at(1)->status, FUNC_OK);
    CHECK_STR(func_at(1)->name, "good");
    CHECK_INT(func_at(1)->line, 6);
    CHECK_INT(func_at(1)->body.count, 1);
    CHECK_STR(func_at(1)->return_expr, "y");
}

static void test_top_level_skipped(void)
{
    const char *code =
        "#include <stdio.h>\n"
        "int sum(int n);\n"
        "static int count = 0;\n"
        "int table[3] = {1, 2, 3};\n"
        "struct point { int x; int y; };\n"
        "int (*handler)(int);\n"
        "void run(void) { count++; }\n";
    Function *f = NULL;

    REQUIRE(parse(code) == 0);
    REQUIRE(prog->count == 1);
    f = func_at(0);
    CHECK_STR(f->name, "run");
    CHECK_STR(f->signature, "void run(void)");
    CHECK_INT(f->line, 7);
    check_simple(f->body.head, NODE_PROCESS, 7, "count++;");
}

static void test_signature_forms(void)
{
    const char *code =
        "static const char *\n"
        "name_of(int kind,\n"
        "        int fallback)\n"
        "{\n"
        "    return \"x\";\n"
        "}\n"
        "void empty(void) {}\n";

    REQUIRE(parse(code) == 0);
    REQUIRE(prog->count == 2);
    CHECK_STR(func_at(0)->name, "name_of");
    CHECK_STR(func_at(0)->signature, "static const char * name_of(int kind, int fallback)");
    CHECK_STR(func_at(0)->start_label, "name_of(kind, fallback)");
    CHECK_INT(func_at(0)->line, 1);
    CHECK_STR(func_at(0)->return_expr, "\"x\"");
    CHECK_STR(func_at(1)->name, "empty");
    CHECK_STR(func_at(1)->start_label, "empty()");
    CHECK_STR(func_at(1)->return_label, "ПУСТО");
    CHECK_INT(func_at(1)->status, FUNC_OK);
    CHECK_INT(func_at(1)->body.count, 0);
}

static void test_statement_with_initializer(void)
{
    REQUIRE(parse("void f(void) { int t[2] = {1, 2}; g(t); }") == 0);
    REQUIRE(func_at(0)->body.count == 2);
    check_simple(node_at(&func_at(0)->body, 0), NODE_DECL, 1, "int t[2] = {1, 2};");
    check_simple(node_at(&func_at(0)->body, 1), NODE_CALL, 1, "g(t);");
}

static void test_unclosed_function(void)
{
    REQUIRE(parse("void ok(void) { a(); }\nvoid broken(void)\n{\n    a();\n") == 0);
    REQUIRE(prog->count == 2);
    CHECK_INT(func_at(0)->status, FUNC_OK);
    CHECK_INT(func_at(1)->status, FUNC_ERROR);
    CHECK_INT(func_at(1)->error_line, 3);
    CHECK_STR(func_at(1)->error_message, "не найдена закрывающая скобка функции");
}

static void test_warnings(void)
{
    const char *code =
        "void norm(void) {\n"
        "    myint x = 5;\n"
        "    myint y = foo();\n"
        "    m = a > b ? a : b;\n"
        "}\n";

    REQUIRE(parse(code) == 0);
    REQUIRE(warnings.count == 2);
    CHECK_INT(warnings.items[0].line, 2);
    CHECK_STR(warnings.items[0].function, "norm");
    CHECK_STR(warnings.items[0].message, "тип не распознан, оператор показан как процесс");
    CHECK_INT(warnings.items[1].line, 4);
    CHECK_STR(warnings.items[1].message,
              "тернарный оператор не развёрнут, оператор показан одним блоком");
}

static void test_warnings_disabled(void)
{
    const char *code = "void f(void) { myint x = 5; }";
    Diagnostic  e;

    program_free(prog);
    token_array_free(&toks);
    prog = program_new("test.c");
    REQUIRE(prog != NULL);
    REQUIRE(lexer_tokenize(code, strlen(code), &toks, &e) == 0);
    CHECK_INT(parse_program(&toks, prog, NULL, &e), 0);
    REQUIRE(prog->count == 1);
    CHECK_INT(func_at(0)->body.count, 1);
}

static void test_empty_input(void)
{
    CHECK_INT(parse(""), 0);
    CHECK_INT(prog->count, 0);
    CHECK_INT(parse("int x; // только глобальные\n"), 0);
    CHECK_INT(prog->count, 0);
}

// Подписи и номера строк

static void test_labels(void)
{
    Function *f    = NULL;
    Node     *loop = NULL;
    Node     *cond = NULL;

    REQUIRE(parse("int sum(int n) {\n"
                  "    int s = 0;\n"
                  "    for (int i = 1; i <= n; i++) {\n"
                  "        if (i % 2 == 0) {\n"
                  "            s += i;\n"
                  "        }\n"
                  "    }\n"
                  "    printf(\"%d\\n\", s);\n"
                  "    return s;\n"
                  "}\n") == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK_STR(f->return_label, "s");
    CHECK_STR(node_at(&f->body, 0)->label, "s := 0");
    CHECK_STR(node_at(&f->body, 2)->label, "Вывод s");

    loop = node_at(&f->body, 1);
    REQUIRE(loop != NULL && loop->kind == NODE_FOR);
    CHECK(loop->label == NULL);
    CHECK_STR(loop->as.for_node.range.var, "i");
    CHECK_STR(loop->as.for_node.range.from, "1");
    CHECK_STR(loop->as.for_node.range.to, "n");
    CHECK_STR(loop->as.for_node.range.step, "1");

    cond = node_at(&loop->as.for_node.body, 0);
    REQUIRE(cond != NULL && cond->kind == NODE_IF);
    CHECK_STR(cond->label, "i mod 2 = 0");
    CHECK_STR(node_at(&cond->as.if_node.then_branch, 0)->label, "s := s + i");
}

static void test_address_initializer_label(void)
{
    Function *f = NULL;
    Node     *n = NULL;

    REQUIRE(parse("int f(int n) { int *p = &n; return n; }") == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    n = f->body.head;
    REQUIRE(n != NULL && n->kind == NODE_DECL);
    CHECK_STR(n->as.simple.text, "int *p = &n;");
    CHECK_STR(n->label, "p := &n");
}

static void test_label_refusals(void)
{
    Function *f     = NULL;
    Node     *check = NULL;
    Node     *loop  = NULL;

    REQUIRE(parse("int f(int n) {\n"
                  "    while (x = next()) n--;\n"
                  "    for (;;) g();\n"
                  "    return n > 0 ? 1 : 0;\n"
                  "}\n") == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    REQUIRE(f->body.count == 2);
    check = f->body.head;
    REQUIRE(check != NULL && check->kind == NODE_WHILE);
    CHECK(check->label == NULL);
    CHECK_STR(check->as.while_node.cond, "x = next()");
    REQUIRE(check->as.while_node.body.head != NULL);
    CHECK_STR(check->as.while_node.body.head->label, "n := n - 1");
    loop = node_at(&f->body, 1);
    REQUIRE(loop != NULL && loop->kind == NODE_FOR);
    CHECK(loop->label == NULL);
    CHECK(loop->as.for_node.range.var == NULL && loop->as.for_node.range.from == NULL
          && loop->as.for_node.range.to == NULL && loop->as.for_node.range.step == NULL);
    REQUIRE(loop->as.for_node.body.head != NULL);
    CHECK_STR(loop->as.for_node.body.head->label, "g()");
    CHECK_STR(f->return_expr, "n > 0 ? 1 : 0");
    CHECK(f->return_label == NULL);
    CHECK_INT(f->return_line, 4);
}

static void test_end_lines(void)
{
    Function *f   = NULL;
    Node     *one = NULL;
    Node     *two = NULL;

    REQUIRE(parse("void f(int a)\n"        // 1
                  "{\n"                    // 2
                  "    a =\n"              // 3
                  "        a + 1;\n"       // 4
                  "    if (a)\n"           // 5
                  "        g();\n"         // 6
                  "    else {\n"           // 7
                  "        h();\n"         // 8
                  "    }\n"                // 9
                  "    if (a) { g(); }\n"  // 10
                  "    while (a)\n"        // 11
                  "        a--;\n"         // 12
                  "    for (;;)\n"         // 13
                  "        ;\n"            // 14
                  "    if (a) g(); else if (a) h(); else\n"  // 15
                  "        k();\n"         // 16
                  "}\n") == 0);            // 17
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK_INT(f->end_line, 17);
    CHECK_INT(f->return_line, 0);
    CHECK_STR(f->return_label, "ПУСТО");

    CHECK_INT(node_at(&f->body, 0)->line, 3);
    CHECK_INT(node_at(&f->body, 0)->end_line, 4);
    CHECK_INT(node_at(&f->body, 1)->end_line, 9);
    CHECK_INT(node_at(&node_at(&f->body, 1)->as.if_node.then_branch, 0)->end_line, 6);
    CHECK_INT(node_at(&f->body, 2)->end_line, 10);
    CHECK_INT(node_at(&f->body, 3)->end_line, 12);
    CHECK_INT(node_at(&f->body, 4)->end_line, 14);

    one = node_at(&f->body, 5);
    REQUIRE(one != NULL && one->kind == NODE_IF);
    CHECK_INT(one->end_line, 16);
    two = node_at(&one->as.if_node.else_branch, 0);
    REQUIRE(two != NULL && two->kind == NODE_IF);
    CHECK_INT(two->line, 15);
    CHECK_INT(two->end_line, 16);
}

static void test_return_line(void)
{
    Function *f = NULL;

    REQUIRE(parse("void f(void)\n{\n    g();\n    return;\n}\n"
                  "int e(int x)\n{\n    do { x--; } while (x);\n    return x;\n}\n") == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK(f->return_expr == NULL);
    CHECK_STR(f->return_label, "ПУСТО");
    CHECK_INT(f->return_line, 4);
    CHECK_INT(f->end_line, 5);

    f = func_at(1);
    REQUIRE(f != NULL && f->status == FUNC_ERROR);
    CHECK_INT(f->end_line, 0);
    CHECK_INT(f->return_line, 0);
    CHECK(f->return_label == NULL);
}

static void test_memory_statements(void)
{
    const char *code =
        "void work(int n, int a[n], int (*cb)(int)) {\n"
        "    int r;\n"
        "    int *p = malloc(sizeof(int));\n"
        "    int *q = (int *)calloc(n, sizeof(int));\n"
        "    Item *item = malloc(sizeof(Item));\n"
        "    p = realloc(p, 2 * sizeof(int));\n"
        "    (void)malloc(4);\n"
        "    if (n) free(p);\n"
        "    p = NULL;\n"
        "    free(q);\n"
        "    consume(p, item);\n"
        "    configure(malloc(4));\n"
        "}\n"
        "void *result(void) { return NULL; }\n";
    Function *f = NULL;
    const Node *node = NULL;

    REQUIRE(parse(code) == 0);
    f = func_at(0);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK_STR(f->start_label, "work(n, a, cb)");
    CHECK_STR(f->return_label, "ПУСТО");
    REQUIRE(f->body.count == 8);
    CHECK_STR(node_at(&f->body, 0)->label, "r := 0");
    node = node_at(&f->body, 1);
    CHECK_INT(node->kind, NODE_DECL);
    CHECK_STR(node->label, "p := 0");
    CHECK_STR(node_at(&f->body, 2)->label, "q := 0");
    CHECK_STR(node_at(&f->body, 3)->label, "item := 0");
    node = node_at(&f->body, 4);
    REQUIRE(node->kind == NODE_IF);
    CHECK_INT(node->as.if_node.then_branch.count, 0);
    CHECK_INT(node->end_line, 8);
    CHECK_STR(node_at(&f->body, 5)->label, "p := ПУСТО");
    CHECK_STR(node_at(&f->body, 6)->label, "consume(p, item)");
    CHECK_STR(node_at(&f->body, 7)->label, "configure(malloc(4))");

    f = func_at(1);
    REQUIRE(f != NULL && f->status == FUNC_OK);
    CHECK_STR(f->return_expr, "NULL");
    CHECK_STR(f->return_label, "ПУСТО");
}

int main(void)
{
    RUN_TEST(test_spec_example);
    RUN_TEST(test_while_and_if_else);
    RUN_TEST(test_bodies_without_braces);
    RUN_TEST(test_else_if);
    RUN_TEST(test_for_empty_parts);
    RUN_TEST(test_for_null_header);
    RUN_TEST(test_nested_block);
    RUN_TEST(test_return_variants);
    RUN_TEST(test_forbidden_words);
    RUN_TEST(test_nesting_limit);
    RUN_TEST(test_skip_bad_function);
    RUN_TEST(test_top_level_skipped);
    RUN_TEST(test_signature_forms);
    RUN_TEST(test_statement_with_initializer);
    RUN_TEST(test_unclosed_function);
    RUN_TEST(test_warnings);
    RUN_TEST(test_warnings_disabled);
    RUN_TEST(test_empty_input);
    RUN_TEST(test_labels);
    RUN_TEST(test_address_initializer_label);
    RUN_TEST(test_label_refusals);
    RUN_TEST(test_end_lines);
    RUN_TEST(test_return_line);
    RUN_TEST(test_memory_statements);
    program_free(prog);
    token_array_free(&toks);
    return TEST_REPORT();
}
