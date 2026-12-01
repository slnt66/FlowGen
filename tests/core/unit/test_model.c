/* тесты модуля model. Утечки и двойное освобождение ловит -fsanitize=address */

#include <stdlib.h>
#include <string.h>

#include "model.h"
#include "test.h"

static void test_simple_node_copies_text(void)
{
    char  text[] = "int s = 0;";
    Node *node   = node_new_simple(NODE_DECL, 2, text);

    REQUIRE(node != NULL);
    CHECK_INT(node->kind, NODE_DECL);
    CHECK_INT(node->line, 2);
    CHECK(node->next == NULL);
    CHECK(node->as.simple.text != text);
    text[0] = '?';
    CHECK_STR(node->as.simple.text, "int s = 0;");
    node_free(node);
}

static void test_all_simple_kinds(void)
{
    NodeKind kinds[] = { NODE_PROCESS, NODE_DECL, NODE_CALL, NODE_IO };

    for (size_t i = 0; i < sizeof kinds / sizeof kinds[0]; i++)
    {
        Node *node = node_new_simple(kinds[i], 1, "x;");

        REQUIRE(node != NULL);
        CHECK_INT(node->kind, kinds[i]);
        node_free(node);
    }
}

static void test_if_node(void)
{
    Node *node = node_new_if(4, "i % 2 == 0");

    REQUIRE(node != NULL);
    CHECK_INT(node->kind, NODE_IF);
    CHECK_STR(node->as.if_node.cond, "i % 2 == 0");
    CHECK(node->as.if_node.then_branch.head == NULL);
    CHECK(node->as.if_node.then_branch.tail == NULL);
    CHECK_INT(node->as.if_node.then_branch.count, 0);
    CHECK(node->as.if_node.else_branch.head == NULL);
    CHECK_INT(node->as.if_node.else_branch.count, 0);
    node_free(node);
}

static void test_while_node(void)
{
    Node *node = node_new_while(7, "x > 0");

    REQUIRE(node != NULL);
    CHECK_INT(node->kind, NODE_WHILE);
    CHECK_STR(node->as.while_node.cond, "x > 0");
    CHECK(node->as.while_node.body.head == NULL);
    CHECK_INT(node->as.while_node.body.count, 0);
    node_free(node);
}

static void test_for_node_with_empty_parts(void)
{
    Node *node = node_new_for(3, "int i = 1", "i <= n", "i++");

    REQUIRE(node != NULL);
    CHECK_INT(node->kind, NODE_FOR);
    CHECK_STR(node->as.for_node.init, "int i = 1");
    CHECK_STR(node->as.for_node.cond, "i <= n");
    CHECK_STR(node->as.for_node.step, "i++");
    CHECK_INT(node->as.for_node.body.count, 0);
    node_free(node);

    node = node_new_for(5, "", "", "");
    REQUIRE(node != NULL);
    CHECK_STR(node->as.for_node.init, "");
    CHECK_STR(node->as.for_node.cond, "");
    CHECK_STR(node->as.for_node.step, "");
    node_free(node);
}

static void test_list_append_order(void)
{
    NodeList list;
    Node    *a = node_new_simple(NODE_PROCESS, 1, "a;");
    Node    *b = node_new_simple(NODE_PROCESS, 2, "b;");
    Node    *c = node_new_simple(NODE_PROCESS, 3, "c;");

    node_list_init(&list);
    CHECK(list.head == NULL);
    CHECK(list.tail == NULL);
    CHECK_INT(list.count, 0);

    REQUIRE(a != NULL && b != NULL && c != NULL);
    node_list_append(&list, a);
    CHECK(list.head == a);
    CHECK(list.tail == a);

    node_list_append(&list, b);
    node_list_append(&list, c);
    CHECK_INT(list.count, 3);
    CHECK(list.head == a);
    CHECK(list.tail == c);
    CHECK(a->next == b);
    CHECK(b->next == c);
    CHECK(c->next == NULL);

    node_list_free(&list);
    CHECK(list.head == NULL);
    CHECK(list.tail == NULL);
    CHECK_INT(list.count, 0);
}

static void test_list_reuse_after_free(void)
{
    NodeList list;

    node_list_init(&list);
    node_list_append(&list, node_new_simple(NODE_IO, 1, "puts(s);"));
    node_list_free(&list);
    node_list_free(&list);

    node_list_append(&list, node_new_simple(NODE_IO, 2, "puts(t);"));
    REQUIRE(list.head != NULL);
    CHECK_INT(list.count, 1);
    CHECK_STR(list.head->as.simple.text, "puts(t);");
    node_list_free(&list);
}

static void test_free_null(void)
{
    node_free(NULL);
    function_free(NULL);
    program_free(NULL);
    CHECK(1);
}

static void test_nested_tree(void)
{
    Node *loop  = node_new_for(3, "int i = 1", "i <= n", "i++");
    Node *check = node_new_if(4, "i % 2 == 0");
    Node *add   = node_new_simple(NODE_PROCESS, 5, "s += i;");
    Node *other = node_new_simple(NODE_PROCESS, 6, "s -= i;");

    REQUIRE(loop != NULL && check != NULL && add != NULL && other != NULL);
    node_list_append(&check->as.if_node.then_branch, add);
    node_list_append(&check->as.if_node.else_branch, other);
    node_list_append(&loop->as.for_node.body, check);

    CHECK_INT(loop->as.for_node.body.count, 1);
    CHECK(loop->as.for_node.body.head == check);
    CHECK(check->as.if_node.then_branch.head == add);
    CHECK(check->as.if_node.else_branch.head == other);
    node_free(loop);
}

// node_free освобождает один узел и не трогает следующие за ним
static void test_node_free_keeps_next(void)
{
    Node *a = node_new_simple(NODE_PROCESS, 1, "a;");
    Node *b = node_new_simple(NODE_PROCESS, 2, "b;");

    REQUIRE(a != NULL && b != NULL);
    a->next = b;
    node_free(a);
    CHECK_STR(b->as.simple.text, "b;");
    node_free(b);
}

static void test_function_new(void)
{
    Function *f = function_new("sum", "int sum(int n)", 1);

    REQUIRE(f != NULL);
    CHECK_STR(f->name, "sum");
    CHECK_STR(f->signature, "int sum(int n)");
    CHECK_INT(f->line, 1);
    CHECK_INT(f->status, FUNC_OK);
    CHECK(f->return_expr == NULL);
    CHECK(f->body.head == NULL);
    CHECK_INT(f->body.count, 0);
    CHECK(f->error_message == NULL);
    CHECK(f->next == NULL);
    function_free(f);
}

static void test_function_set_return(void)
{
    Function *f = function_new("sum", "int sum(int n)", 1);

    REQUIRE(f != NULL);
    CHECK_INT(function_set_return(f, "s"), 0);
    CHECK_STR(f->return_expr, "s");
    CHECK_INT(function_set_return(f, "s + 1"), 0);
    CHECK_STR(f->return_expr, "s + 1");
    CHECK_INT(function_set_return(f, NULL), 0);
    CHECK(f->return_expr == NULL);
    function_free(f);
}

static void test_function_set_error_frees_body(void)
{
    Function *f = function_new("find", "int find(int x)", 12);
    Node     *w = node_new_while(13, "x > 0");

    REQUIRE(f != NULL && w != NULL);
    node_list_append(&w->as.while_node.body, node_new_simple(NODE_PROCESS, 14, "x--;"));
    node_list_append(&f->body, node_new_simple(NODE_DECL, 13, "int y = x;"));
    node_list_append(&f->body, w);
    REQUIRE(function_set_return(f, "x") == 0);

    CHECK_INT(function_set_error(f, 13, "конструкция 'do-while' пока не поддерживается"), 0);
    CHECK_INT(f->status, FUNC_ERROR);
    CHECK_INT(f->error_line, 13);
    CHECK_STR(f->error_message, "конструкция 'do-while' пока не поддерживается");
    CHECK(f->body.head == NULL);
    CHECK_INT(f->body.count, 0);
    CHECK(f->return_expr == NULL);

    CHECK_INT(function_set_error(f, 20, "другая ошибка"), 0);
    CHECK_INT(f->error_line, 20);
    CHECK_STR(f->error_message, "другая ошибка");
    function_free(f);
}

static void test_program(void)
{
    Program  *p = program_new("sum.c");
    Function *a = function_new("a", "void a(void)", 1);
    Function *b = function_new("b", "void b(void)", 5);

    REQUIRE(p != NULL && a != NULL && b != NULL);
    CHECK_STR(p->source_name, "sum.c");
    CHECK(p->head == NULL);
    CHECK_INT(p->count, 0);

    program_add_function(p, a);
    program_add_function(p, b);
    CHECK_INT(p->count, 2);
    CHECK(p->head == a);
    CHECK(p->tail == b);
    CHECK(a->next == b);
    CHECK(b->next == NULL);
    program_free(p);
}

static void test_example_max(void)
{
    Program  *p    = program_new("max.c");
    Function *f    = function_new("max", "int max(int a, int b)", 1);
    Node     *cond = node_new_if(3, "b > a");

    REQUIRE(p != NULL && f != NULL && cond != NULL);
    REQUIRE(function_set_return(f, "m") == 0);
    node_list_append(&f->body, node_new_simple(NODE_DECL, 2, "int m = a;"));
    node_list_append(&cond->as.if_node.then_branch, node_new_simple(NODE_PROCESS, 4, "m = b;"));
    node_list_append(&f->body, cond);
    program_add_function(p, f);

    REQUIRE(p->head == f);
    REQUIRE(f->body.count == 2);
    CHECK_INT(f->body.head->kind, NODE_DECL);
    CHECK_INT(f->body.tail->kind, NODE_IF);
    CHECK_STR(f->body.tail->as.if_node.then_branch.head->as.simple.text, "m = b;");
    CHECK_INT(f->body.tail->as.if_node.else_branch.count, 0);
    program_free(p);
}

// В2: конструкторы заполняют новые поля значениями "нет данных"
static void test_v2_constructor_defaults(void)
{
    Node     *simple = node_new_simple(NODE_PROCESS, 3, "x++;");
    Node     *cond   = node_new_if(4, "a");
    Node     *loop   = node_new_while(5, "b");
    Node     *head   = node_new_for(6, "", "", "");
    Function *f      = function_new("f", "void f(void)", 1);

    REQUIRE(simple != NULL && cond != NULL && loop != NULL && head != NULL && f != NULL);
    CHECK_INT(simple->end_line, 3);
    CHECK_INT(cond->end_line, 4);
    CHECK_INT(loop->end_line, 5);
    CHECK_INT(head->end_line, 6);
    CHECK(simple->label == NULL && cond->label == NULL);
    CHECK(loop->label == NULL && head->label == NULL);
    CHECK(head->as.for_node.range.var == NULL);
    CHECK(head->as.for_node.range.from == NULL);
    CHECK(head->as.for_node.range.to == NULL);
    CHECK(head->as.for_node.range.step == NULL);
    CHECK(f->return_label == NULL);
    CHECK_INT(f->return_line, 0);
    CHECK_INT(f->end_line, 0);

    node_free(simple);
    node_free(cond);
    node_free(loop);
    node_free(head);
    function_free(f);
}

static void test_node_set_label(void)
{
    char  label[] = "s := s + i";
    Node *node    = node_new_simple(NODE_PROCESS, 5, "s += i;");

    REQUIRE(node != NULL);
    CHECK_INT(node_set_label(node, label), 0);
    CHECK(node->label != label);
    label[0] = '?';
    CHECK_STR(node->label, "s := s + i");

    CHECK_INT(node_set_label(node, "Вывод s"), 0);
    CHECK_STR(node->label, "Вывод s");

    CHECK_INT(node_set_label(node, NULL), 0);
    CHECK(node->label == NULL);
    CHECK_INT(node_set_label(node, NULL), 0);
    CHECK(node->label == NULL);

    CHECK_INT(node_set_label(node, "i mod 2 = 0"), 0);
    node_free(node);
}

static void test_node_set_for_range(void)
{
    char     to[]  = "n";
    ForRange range = { "i", "1", to, "1" };
    Node    *node  = node_new_for(3, "int i = 1", "i <= n", "i++");

    REQUIRE(node != NULL);
    CHECK_INT(node_set_for_range(node, &range), 0);
    CHECK(node->as.for_node.range.to != to);
    to[0] = '?';
    CHECK_STR(node->as.for_node.range.var, "i");
    CHECK_STR(node->as.for_node.range.from, "1");
    CHECK_STR(node->as.for_node.range.to, "n");
    CHECK_STR(node->as.for_node.range.step, "1");

    range = (ForRange){ "k", "n", "1", "-1" };
    CHECK_INT(node_set_for_range(node, &range), 0);
    CHECK_STR(node->as.for_node.range.var, "k");
    CHECK_STR(node->as.for_node.range.step, "-1");

    CHECK_INT(node_set_for_range(node, NULL), 0);
    CHECK(node->as.for_node.range.var == NULL);
    CHECK(node->as.for_node.range.from == NULL);
    CHECK(node->as.for_node.range.to == NULL);
    CHECK(node->as.for_node.range.step == NULL);

    range = (ForRange){ "i", "0", "9", "1" };
    CHECK_INT(node_set_for_range(node, &range), 0);
    node_free(node);
}

static char *dup(const char *s)
{
    char *copy = malloc(strlen(s) + 1);

    if (copy != NULL) strcpy(copy, s);
    return copy;
}

static void test_for_range_clear(void)
{
    ForRange range = { dup("i"), dup("0"), dup("n - 1"), dup("2") };

    REQUIRE(range.var != NULL && range.from != NULL && range.to != NULL && range.step != NULL);
    for_range_clear(&range);
    CHECK(range.var == NULL && range.from == NULL);
    CHECK(range.to == NULL && range.step == NULL);
    for_range_clear(&range);  
    CHECK(range.var == NULL);
}

static void test_function_return_label_and_lines(void)
{
    Function *f = function_new("sum", "int sum(int n)", 1);

    REQUIRE(f != NULL);
    REQUIRE(function_set_return(f, "s") == 0);
    CHECK_INT(function_set_return_label(f, "s"), 0);
    CHECK_STR(f->return_label, "s");
    CHECK_INT(function_set_return_label(f, "a mod b"), 0);
    CHECK_STR(f->return_label, "a mod b");
    CHECK_INT(function_set_return_label(f, NULL), 0);
    CHECK(f->return_label == NULL);

    CHECK_INT(function_set_return_label(f, "s"), 0);
    f->return_line = 9;
    f->end_line    = 10;
    function_free(f);   // return_label освобождается вместе с функцией
}

static void test_function_set_error_clears_v2(void)
{
    Function *f    = function_new("find", "int find(int x)", 12);
    Node     *node = node_new_simple(NODE_PROCESS, 13, "x--;");

    REQUIRE(f != NULL && node != NULL);
    REQUIRE(node_set_label(node, "x := x - 1") == 0);
    node_list_append(&f->body, node);
    REQUIRE(function_set_return(f, "x") == 0);
    REQUIRE(function_set_return_label(f, "x") == 0);
    f->return_line = 14;
    f->end_line    = 15;

    CHECK_INT(function_set_error(f, 13, "ошибка"), 0);
    CHECK(f->return_label == NULL);
    CHECK_INT(f->return_line, 0);
    CHECK_INT(f->end_line, 0);
    CHECK_INT(f->body.count, 0);
    function_free(f);
}

int main(void)
{
    RUN_TEST(test_simple_node_copies_text);
    RUN_TEST(test_all_simple_kinds);
    RUN_TEST(test_if_node);
    RUN_TEST(test_while_node);
    RUN_TEST(test_for_node_with_empty_parts);
    RUN_TEST(test_list_append_order);
    RUN_TEST(test_list_reuse_after_free);
    RUN_TEST(test_free_null);
    RUN_TEST(test_nested_tree);
    RUN_TEST(test_node_free_keeps_next);
    RUN_TEST(test_function_new);
    RUN_TEST(test_function_set_return);
    RUN_TEST(test_function_set_error_frees_body);
    RUN_TEST(test_program);
    RUN_TEST(test_example_max);
    RUN_TEST(test_v2_constructor_defaults);
    RUN_TEST(test_node_set_label);
    RUN_TEST(test_node_set_for_range);
    RUN_TEST(test_for_range_clear);
    RUN_TEST(test_function_return_label_and_lines);
    RUN_TEST(test_function_set_error_clears_v2);
    return TEST_REPORT();
}
