/* тесты classifier. Токены получаются лексером*/

#include <string.h>

#include "classifier.h"
#include "lexer.h"
#include "test.h"

static TokenArray toks;

static int split(const char *statement)
{
    Diagnostic err;

    token_array_free(&toks);
    return lexer_tokenize(statement, strlen(statement), &toks, &err) == 0 && toks.count >= 2;
}

static const Token *first_token(void)
{
    return &toks.items[0];
}

static const Token *last_token(void)
{
    return &toks.items[toks.count - 2];
}

static void check_kind(const char *statement, NodeKind expected)
{
    if (split(statement))
    {
        NodeKind kind = classify_statement(first_token(), last_token());

        if (kind != expected) printf("    statement: %s\n", statement);
        CHECK_INT(kind, expected);
    }
    else
    {
        printf("    lexer failed: %s\n", statement);
        CHECK(0);
    }
}

static int unknown_type(const char *statement)
{
    return split(statement) && classifier_unknown_type(first_token(), last_token());
}

static int has_ternary(const char *statement)
{
    return split(statement) && classifier_has_ternary(first_token(), last_token());
}

static void test_declarations(void)
{
    check_kind("int s = 0;", NODE_DECL);
    check_kind("int x;", NODE_DECL);
    check_kind("unsigned long n = 10;", NODE_DECL);
    check_kind("int *p = &a;", NODE_DECL);
    check_kind("const char *name = \"sum\";", NODE_DECL);
    check_kind("static int count = 0;", NODE_DECL);
    check_kind("int t[3] = {1, 2, 3};", NODE_DECL);
    check_kind("double a = 1.5, b = 2.5;", NODE_DECL);
}

static void test_processes(void)
{
    check_kind("s += i;", NODE_PROCESS);
    check_kind("i++;", NODE_PROCESS);
    check_kind("x = a + b;", NODE_PROCESS);
    check_kind("y = f(a) + g(b);", NODE_PROCESS);
    // check_kind("x = (int)f(y);", NODE_PROCESS);
    check_kind("s += next(i);", NODE_PROCESS);
    check_kind("c = getchar() - '0';", NODE_PROCESS);
    check_kind("ok = a == b;", NODE_PROCESS);
    check_kind("f(a)(b);", NODE_PROCESS);
}

static void test_calls(void)
{
    check_kind("foo(a, b);", NODE_CALL);
    check_kind("x = foo(y);", NODE_CALL);
    check_kind("a[i] = f(x);", NODE_CALL);
    check_kind("int n = strlen(s);", NODE_CALL);
    check_kind("sprintf(buf, \"%d\", n);", NODE_CALL);
    check_kind("x = f(g(y), (a + b));", NODE_CALL);
    check_kind("swap();", NODE_CALL);
}

static void test_io(void)
{
    check_kind("printf(\"%d\\n\", s);", NODE_IO);
    check_kind("scanf(\"%d\", &n);", NODE_IO);
    check_kind("int c = getchar();", NODE_IO);
    check_kind("fprintf(stderr, \"ошибка\\n\");", NODE_IO);
    check_kind("puts(\"a = b\");", NODE_IO);
}

static void test_sizeof_is_not_call(void)
{
    check_kind("n = sizeof(a);", NODE_PROCESS);
    check_kind("size_t n = sizeof(a);", NODE_DECL);
}

static void test_without_semicolon(void)
{
    if (split("i++"))
        CHECK_INT(classify_statement(first_token(), last_token()), NODE_PROCESS);
    if (split("foo(x)"))
        CHECK_INT(classify_statement(first_token(), last_token()), NODE_CALL);
}

static void test_unknown_type(void)
{
    check_kind("myint x = 5;", NODE_PROCESS);
    CHECK(unknown_type("myint x = 5;"));

    check_kind("myint x = foo();", NODE_CALL);
    CHECK(unknown_type("myint x = foo();"));

    CHECK(!unknown_type("int x = 5;"));
    CHECK(!unknown_type("unsigned int x;"));
    CHECK(!unknown_type("x = 5;"));
    CHECK(!unknown_type("i++;"));
    CHECK(!unknown_type("foo(a);"));
}

static void test_ternary(void)
{
    check_kind("m = a > b ? a : b;", NODE_PROCESS);
    CHECK(has_ternary("m = a > b ? a : b;"));
    CHECK(has_ternary("printf(\"%d\", x ? 1 : 0);"));
    CHECK(!has_ternary("printf(\"?\");"));
    CHECK(!has_ternary("x = a + b;"));
}

int main(void)
{
    RUN_TEST(test_declarations);
    RUN_TEST(test_processes);
    RUN_TEST(test_calls);
    RUN_TEST(test_io);
    RUN_TEST(test_sizeof_is_not_call);
    RUN_TEST(test_without_semicolon);
    RUN_TEST(test_unknown_type);
    RUN_TEST(test_ternary);
    token_array_free(&toks);
    return TEST_REPORT();
}
