#include <stdio.h>
#include <string.h>

#include "json_writer.h"
#include "model.h"
#include "test.h"

#define OUT_FILE "build/tests/json_out.json"

static char written[8192];

static int capture(const char *s, const Program *program)
{
    FILE  *f    = fopen(OUT_FILE, "w+b");
    int    rc   = -2;
    size_t size = 0;

    written[0] = '\0';
    if (f != NULL)
    {
        rc = program != NULL
             ? json_write_program(f, program)
             : json_write_string(f, s);
        rewind(f);
        size = fread(written, 1, sizeof written - 1, f);
        written[size] = '\0';
        fclose(f);
        remove(OUT_FILE);
    }
    return rc;
}

static void check_escaped(const char *s, const char *expected)
{
    CHECK_INT(capture(s, NULL), 0);
    CHECK_STR(written, expected);
}

static void test_string_escaping(void)
{
    check_escaped("s += i;", "\"s += i;\"");
    check_escaped("printf(\"%d\\n\", s);", "\"printf(\\\"%d\\\\n\\\", s);\"");
    check_escaped("a\nb\tc\rd\be\ff", "\"a\\nb\\tc\\rd\\be\\ff\"");
    check_escaped("\x01\x1f", "\"\\u0001\\u001f\"");
    check_escaped("кириллица", "\"кириллица\"");
    check_escaped("", "\"\"");
}

static void test_string_null(void)
{
    CHECK_INT(capture(NULL, NULL), 0);
    CHECK_STR(written, "null");
}

static void test_empty_program(void)
{
    Program *p = program_new("empty.c");

    REQUIRE(p != NULL);
    CHECK_INT(capture(NULL, p), 0);
    CHECK_STR(written,
              "{\n"
              "  \"format\": \"flowchart-ir\",\n"
              "  \"version\": 2,\n"
              "  \"source\": \"empty.c\",\n"
              "  \"functions\": []\n"
              "}\n");
    program_free(p);
}

// Сверяем вывод с интеграционным эталоном
static void test_spec_example(void)
{
    const char *expected =
        "{\n"
        "  \"format\": \"flowchart-ir\",\n"
        "  \"version\": 2,\n"
        "  \"source\": \"sum.c\",\n"
        "  \"functions\": [\n"
        "    {\n"
        "      \"name\": \"sum\",\n"
        "      \"signature\": \"int sum(int n)\",\n"
        "      \"line\": 1,\n"
        "      \"end_line\": 10,\n"
        "      \"status\": \"ok\",\n"
        "      \"return\": \"s\",\n"
        "      \"return_line\": 9,\n"
        "      \"start_label\": \"sum(n)\",\n"
        "      \"return_label\": \"s\",\n"
        "      \"body\": [\n"
        "        {\n"
        "          \"kind\": \"decl\",\n"
        "          \"line\": 2,\n"
        "          \"end_line\": 2,\n"
        "          \"text\": \"int s = 0;\",\n"
        "          \"label\": \"s := 0\"\n"
        "        },\n"
        "        {\n"
        "          \"kind\": \"for\",\n"
        "          \"line\": 3,\n"
        "          \"end_line\": 7,\n"
        "          \"init\": \"int i = 1\",\n"
        "          \"cond\": \"i <= n\",\n"
        "          \"step\": \"i++\",\n"
        "          \"range\": {\n"
        "            \"var\": \"i\",\n"
        "            \"from\": \"1\",\n"
        "            \"to\": \"n\",\n"
        "            \"step\": \"1\"\n"
        "          },\n"
        "          \"body\": [\n"
        "            {\n"
        "              \"kind\": \"if\",\n"
        "              \"line\": 4,\n"
        "              \"end_line\": 6,\n"
        "              \"cond\": \"i % 2 == 0\",\n"
        "              \"then\": [\n"
        "                {\n"
        "                  \"kind\": \"process\",\n"
        "                  \"line\": 5,\n"
        "                  \"end_line\": 5,\n"
        "                  \"text\": \"s += i;\",\n"
        "                  \"label\": \"s := s + i\"\n"
        "                }\n"
        "              ],\n"
        "              \"else\": [],\n"
        "              \"label\": \"i mod 2 = 0\"\n"
        "            }\n"
        "          ]\n"
        "        },\n"
        "        {\n"
        "          \"kind\": \"io\",\n"
        "          \"line\": 8,\n"
        "          \"end_line\": 8,\n"
        "          \"text\": \"printf(\\\"%d\\\\n\\\", s);\",\n"
        "          \"label\": \"Вывод s\"\n"
        "        }\n"
        "      ]\n"
        "    },\n"
        "    {\n"
        "      \"name\": \"find\",\n"
        "      \"signature\": \"int find(int x)\",\n"
        "      \"line\": 12,\n"
        "      \"status\": \"error\",\n"
        "      \"error\": {\n"
        "        \"line\": 13,\n"
        "        \"message\": \"конструкция 'do-while' пока не поддерживается\"\n"
        "      }\n"
        "    }\n"
        "  ]\n"
        "}\n";
    ForRange  range = { "i", "1", "n", "1" };
    Program  *p     = program_new("sum.c");
    Function *sum   = function_new("sum", "int sum(int n)", 1);
    Function *find  = function_new("find", "int find(int x)", 12);
    Node     *decl  = node_new_simple(NODE_DECL, 2, "int s = 0;");
    Node     *loop  = node_new_for(3, "int i = 1", "i <= n", "i++");
    Node     *check = node_new_if(4, "i % 2 == 0");
    Node     *add   = node_new_simple(NODE_PROCESS, 5, "s += i;");
    Node     *out   = node_new_simple(NODE_IO, 8, "printf(\"%d\\n\", s);");

    REQUIRE(p != NULL && sum != NULL && find != NULL && decl != NULL);
    REQUIRE(loop != NULL && check != NULL && add != NULL && out != NULL);
    REQUIRE(node_set_label(decl, "s := 0") == 0);
    REQUIRE(node_set_label(add, "s := s + i") == 0);
    REQUIRE(node_set_label(check, "i mod 2 = 0") == 0);
    REQUIRE(node_set_label(out, "Вывод s") == 0);
    REQUIRE(node_set_for_range(loop, &range) == 0);
    loop->end_line  = 7;
    check->end_line = 6;

    REQUIRE(function_set_return(sum, "s") == 0);
    REQUIRE(function_set_start_label(sum, "sum(n)") == 0);
    REQUIRE(function_set_return_label(sum, "s") == 0);
    sum->return_line = 9;
    sum->end_line    = 10;

    node_list_append(&check->as.if_node.then_branch, add);
    node_list_append(&loop->as.for_node.body, check);
    node_list_append(&sum->body, decl);
    node_list_append(&sum->body, loop);
    node_list_append(&sum->body, out);
    REQUIRE(function_set_error(find, 13, "конструкция 'do-while' пока не поддерживается") == 0);
    program_add_function(p, sum);
    program_add_function(p, find);

    CHECK_INT(capture(NULL, p), 0);
    CHECK_STR(written, expected);
    program_free(p);
}

static void test_all_kinds_and_empty_parts(void)
{
    const char *expected =
        "{\n"
        "  \"format\": \"flowchart-ir\",\n"
        "  \"version\": 2,\n"
        "  \"source\": \"k.c\",\n"
        "  \"functions\": [\n"
        "    {\n"
        "      \"name\": \"f\",\n"
        "      \"signature\": \"void f(void)\",\n"
        "      \"line\": 1,\n"
        "      \"end_line\": 7,\n"
        "      \"status\": \"ok\",\n"
        "      \"return\": null,\n"
        "      \"return_line\": 6,\n"
        "      \"body\": [\n"
        "        {\n"
        "          \"kind\": \"call\",\n"
        "          \"line\": 2,\n"
        "          \"end_line\": 2,\n"
        "          \"text\": \"g();\"\n"
        "        },\n"
        "        {\n"
        "          \"kind\": \"while\",\n"
        "          \"line\": 3,\n"
        "          \"end_line\": 3,\n"
        "          \"cond\": \"x\",\n"
        "          \"body\": [],\n"
        "          \"label\": \"x\"\n"
        "        },\n"
        "        {\n"
        "          \"kind\": \"for\",\n"
        "          \"line\": 4,\n"
        "          \"end_line\": 4,\n"
        "          \"init\": \"\",\n"
        "          \"cond\": \"\",\n"
        "          \"step\": \"\",\n"
        "          \"body\": []\n"
        "        },\n"
        "        {\n"
        "          \"kind\": \"for\",\n"
        "          \"line\": 5,\n"
        "          \"end_line\": 5,\n"
        "          \"init\": \"\",\n"
        "          \"cond\": \"p != NULL\",\n"
        "          \"step\": \"p = p->next\",\n"
        "          \"body\": [],\n"
        "          \"label\": \"; p != ПУСТО; p = p->next\"\n"
        "        }\n"
        "      ]\n"
        "    },\n"
        "    {\n"
        "      \"name\": \"e\",\n"
        "      \"signature\": \"void e(void)\",\n"
        "      \"line\": 8,\n"
        "      \"end_line\": 8,\n"
        "      \"status\": \"ok\",\n"
        "      \"return\": null,\n"
        "      \"body\": []\n"
        "    }\n"
        "  ]\n"
        "}\n";
    Program  *p        = program_new("k.c");
    Function *f        = function_new("f", "void f(void)", 1);
    Function *e        = function_new("e", "void e(void)", 8);
    Node     *loop     = node_new_while(3, "x");
    Node     *fallback = node_new_for(5, "", "p != NULL", "p = p->next");

    REQUIRE(p != NULL && f != NULL && e != NULL && loop != NULL && fallback != NULL);
    REQUIRE(node_set_label(loop, "x") == 0);
    REQUIRE(node_set_label(fallback, "; p != ПУСТО; p = p->next") == 0);
    f->end_line    = 7;
    f->return_line = 6;
    e->end_line    = 8;
    node_list_append(&f->body, node_new_simple(NODE_CALL, 2, "g();"));
    node_list_append(&f->body, loop);
    node_list_append(&f->body, node_new_for(4, "", "", ""));
    node_list_append(&f->body, fallback);
    program_add_function(p, f);
    program_add_function(p, e);

    CHECK_INT(capture(NULL, p), 0);
    CHECK_STR(written, expected);
    program_free(p);
}

static void test_write_error(void)
{
    FILE    *f = NULL;
    Program *p = program_new("x.c");

    REQUIRE(p != NULL);
    f = fopen(OUT_FILE, "wb");
    REQUIRE(f != NULL);
    fclose(f);

    f = fopen(OUT_FILE, "rb");
    REQUIRE(f != NULL);
    CHECK_INT(json_write_program(f, p), -1);
    // Сбрасываем ошибку перед отдельной проверкой json_write_string
    clearerr(f);
    CHECK_INT(json_write_string(f, "x"), -1);
    fclose(f);
    remove(OUT_FILE);
    program_free(p);
}

int main(void)
{
    RUN_TEST(test_string_escaping);
    RUN_TEST(test_string_null);
    RUN_TEST(test_empty_program);
    RUN_TEST(test_spec_example);
    RUN_TEST(test_all_kinds_and_empty_parts);
    RUN_TEST(test_write_error);
    return TEST_REPORT();
}
