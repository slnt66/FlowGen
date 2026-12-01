/* тесты  lexer */

#include <stdlib.h>
#include <string.h>

#include "lexer.h"
#include "test.h"

static TokenArray toks;
static Diagnostic err;

static int tokenize_n(const char *text, size_t length)
{
    token_array_free(&toks);
    diag_clear(&err);
    return lexer_tokenize(text, length, &toks, &err);
}

static int tokenize(const char *text)
{
    return tokenize_n(text, strlen(text));
}

static const char *tok_text(size_t i)
{
    static char buf[256];
    size_t      n = toks.items[i].length < sizeof buf - 1 ? toks.items[i].length : sizeof buf - 1;

    memcpy(buf, toks.items[i].start, n);
    buf[n] = '\0';
    return buf;
}

#define CHECK_TOKEN(i, kind_, text_, line_)          \
    do                                               \
    {                                                \
        REQUIRE((i) < toks.count);                   \
        CHECK_INT(toks.items[i].kind, kind_);        \
        CHECK_STR(tok_text(i), text_);               \
        CHECK_INT(toks.items[i].line, line_);        \
    } while (0)

static void check_error(const char *text, int line, const char *message)
{
    CHECK_INT(tokenize(text), -1);
    CHECK_INT(err.line, line);
    CHECK_STR(err.message, message);
    CHECK(toks.items == NULL);
    CHECK_INT(toks.count, 0);
}

static void test_simple_statement(void)
{
    REQUIRE(tokenize("while (i <= n) { s += i; }") == 0);
    CHECK_INT(toks.count, 13);
    CHECK_TOKEN(0, TOK_IDENT, "while", 1);
    CHECK_TOKEN(1, TOK_PUNCT, "(", 1);
    CHECK_TOKEN(3, TOK_PUNCT, "<=", 1);
    CHECK_TOKEN(8, TOK_PUNCT, "+=", 1);
    CHECK_TOKEN(11, TOK_PUNCT, "}", 1);
    CHECK_TOKEN(12, TOK_EOF, "", 1);
}

static void test_longest_match(void)
{
    const char *expected[] = { "a", "<<=", "b", ">>=", "c", "...", "d", "->", "e",
                               "++", "+", "f", "--", "-", "g", "!=", "&&", "||", "%=" };
    size_t      n          = sizeof expected / sizeof expected[0];

    REQUIRE(tokenize("a<<=b>>=c...d->e+++f---g!=&&||%=") == 0);
    REQUIRE(toks.count == n + 1);
    for (size_t i = 0; i < n; i++)
        CHECK_STR(tok_text(i), expected[i]);
}

static void test_numbers(void)
{
    const char *expected[] = { "0", "42", "0x1F", "1.5e-3", "10UL", ".5", "1e+10", "3.14f" };
    size_t      n          = sizeof expected / sizeof expected[0];

    REQUIRE(tokenize("0 42 0x1F 1.5e-3 10UL .5 1e+10 3.14f") == 0);
    REQUIRE(toks.count == n + 1);
    for (size_t i = 0; i < n; i++)
    {
        CHECK_INT(toks.items[i].kind, TOK_NUMBER);
        CHECK_STR(tok_text(i), expected[i]);
    }
}

static void test_strings_and_chars(void)
{
    REQUIRE(tokenize("\"a\\\"b\" \"\\\\\" '\\n' '\\'' \"%d\\n\"") == 0);
    CHECK_TOKEN(0, TOK_STRING, "\"a\\\"b\"", 1);
    CHECK_TOKEN(1, TOK_STRING, "\"\\\\\"", 1);
    CHECK_TOKEN(2, TOK_CHAR, "'\\n'", 1);
    CHECK_TOKEN(3, TOK_CHAR, "'\\''", 1);
    CHECK_TOKEN(4, TOK_STRING, "\"%d\\n\"", 1);
}

static void test_string_prefixes(void)
{
    REQUIRE(tokenize("L\"x\" u8\"y\" U'z' u8x \"кириллица в строке\"") == 0);
    CHECK_TOKEN(0, TOK_STRING, "L\"x\"", 1);
    CHECK_TOKEN(1, TOK_STRING, "u8\"y\"", 1);
    CHECK_TOKEN(2, TOK_CHAR, "U'z'", 1);
    CHECK_TOKEN(3, TOK_IDENT, "u8x", 1);
    CHECK_TOKEN(4, TOK_STRING, "\"кириллица в строке\"", 1);
}

static void test_comments(void)
{
    REQUIRE(tokenize("a // строка\nb /* блок\n\nна три строки */ c /**/d") == 0);
    CHECK_INT(toks.count, 5);
    CHECK_TOKEN(0, TOK_IDENT, "a", 1);
    CHECK_TOKEN(1, TOK_IDENT, "b", 2);
    CHECK_TOKEN(2, TOK_IDENT, "c", 4);
    CHECK_TOKEN(3, TOK_IDENT, "d", 4);
    CHECK_TOKEN(4, TOK_EOF, "", 4);

    REQUIRE(tokenize("x /*/ всё ещё комментарий */ y") == 0);
    CHECK_INT(toks.count, 3);
}

static void test_directives(void)
{
    REQUIRE(tokenize("#include <stdio.h>\n  #define N 10\nint a;") == 0);
    CHECK_TOKEN(0, TOK_IDENT, "int", 3);

    REQUIRE(tokenize("#define M(a) \\\n    ((a) + 1)\nint b;") == 0);
    CHECK_TOKEN(0, TOK_IDENT, "int", 3);

    REQUIRE(tokenize("#define M(a) \\\r\n    ((a) + 1)\r\nint c;") == 0);
    CHECK_TOKEN(0, TOK_IDENT, "int", 3);

    REQUIRE(tokenize("/* шапка */\n#include <x.h>\nint d;") == 0);
    CHECK_TOKEN(0, TOK_IDENT, "int", 3);
}

static void test_bom_and_crlf(void)
{
    const char *text = "\xEF\xBB\xBFint a;\r\nint b;\r\n";

    REQUIRE(tokenize(text) == 0);
    CHECK(toks.items[0].start == text + 3);
    CHECK_TOKEN(0, TOK_IDENT, "int", 1);
    CHECK_TOKEN(3, TOK_IDENT, "int", 2);
    CHECK_TOKEN(6, TOK_EOF, "", 3);
}

static void test_line_splice_in_string(void)
{
    REQUIRE(tokenize("\"ab\\\ncd\" x") == 0);
    CHECK_INT(toks.count, 3);
    CHECK_INT(toks.items[0].kind, TOK_STRING);
    CHECK_TOKEN(1, TOK_IDENT, "x", 2);
}

static void test_eof_always_last(void)
{
    REQUIRE(tokenize("") == 0);
    CHECK_INT(toks.count, 1);
    CHECK_TOKEN(0, TOK_EOF, "", 1);

    REQUIRE(tokenize("// только комментарий") == 0);
    CHECK_INT(toks.count, 1);
    CHECK_INT(toks.items[0].kind, TOK_EOF);

    REQUIRE(tokenize("a\n\n") == 0);
    CHECK_TOKEN(1, TOK_EOF, "", 3);
}

static void test_errors(void)
{
    check_error("int a;\n/* не закрыт\n\n", 2, "незакрытый комментарий");
    check_error("x = \"не закрыта;", 1, "незакрытая строка");
    check_error("x = \"обрыв\nна строке\";", 1, "незакрытая строка");
    check_error("c = 'a;", 1, "незакрытый символьный литерал");
    check_error("a\nb @ c", 2, "недопустимый символ '@'");
    check_error("int x = 1; # не в начале", 1, "недопустимый символ '#'");
    check_error("int я = 1;", 1,
                "недопустимый символ вне строки или комментария (например, русская буква в имени)");
    check_error("a \x01 b", 1, "недопустимый символ с кодом 0x01");
}

// Байт '\0' внутри текста - не конец: граница текста задаётся длиной.
static void test_nul_inside_text(void)
{
    const char text[] = "a\0b";

    CHECK_INT(tokenize_n(text, 3), -1);
    CHECK_STR(err.message, "недопустимый символ с кодом 0x00");
}

static void test_many_tokens(void)
{
    size_t n    = 5000;
    char  *text = malloc(n * 2 + 1);

    REQUIRE(text != NULL);
    for (size_t i = 0; i < n; i++)
    {
        text[2 * i]     = 'x';
        text[2 * i + 1] = '\n';
    }
    text[2 * n] = '\0';

    if (tokenize(text) == 0)
    {
        CHECK_INT(toks.count, n + 1);
        CHECK_INT(toks.items[n - 1].line, (int)n);
        CHECK_INT(toks.items[n].kind, TOK_EOF);
    }
    else
    {
        CHECK(0);
    }
    token_array_free(&toks);
    free(text);
}

static void test_token_is(void)
{
    REQUIRE(tokenize("if int i") == 0);
    CHECK(token_is(&toks.items[0], "if"));
    CHECK(!token_is(&toks.items[0], "i"));
    CHECK(!token_is(&toks.items[0], "ifx"));
    CHECK(token_is(&toks.items[1], "int"));
    CHECK(!token_is(&toks.items[1], "in"));
    CHECK(token_is(&toks.items[2], "i"));
    CHECK(token_is(&toks.items[3], ""));
}

static void check_range_text(const char *code, size_t first, size_t last, const char *expected)
{
    char *text = NULL;

    REQUIRE(tokenize(code) == 0);
    REQUIRE(last < toks.count);
    text = token_range_text(&toks.items[first], &toks.items[last]);
    CHECK_STR(text, expected);
    free(text);
}

static void test_range_text(void)
{
    check_range_text("s += i;", 0, 3, "s += i;");
    check_range_text("printf(\"%d\\n\",   s);", 0, 6, "printf(\"%d\\n\", s);");
    check_range_text("x = a /* старое: b */ + c;", 0, 5, "x = a + c;");
    check_range_text("printf(\"%d %d\\n\",\n       a, b);", 0, 8, "printf(\"%d %d\\n\", a, b);");
    check_range_text("for (int i = 1; i <= n; i++)", 2, 5, "int i = 1");
    check_range_text("  return   s  ;", 1, 1, "s");
}

static void test_free_twice(void)
{
    REQUIRE(tokenize("a b c") == 0);
    token_array_free(&toks);
    CHECK(toks.items == NULL);
    CHECK_INT(toks.count, 0);
    CHECK_INT(toks.capacity, 0);
    token_array_free(&toks);
    CHECK(toks.items == NULL);
}

int main(void)
{
    RUN_TEST(test_simple_statement);
    RUN_TEST(test_longest_match);
    RUN_TEST(test_numbers);
    RUN_TEST(test_strings_and_chars);
    RUN_TEST(test_string_prefixes);
    RUN_TEST(test_comments);
    RUN_TEST(test_directives);
    RUN_TEST(test_bom_and_crlf);
    RUN_TEST(test_line_splice_in_string);
    RUN_TEST(test_eof_always_last);
    RUN_TEST(test_errors);
    RUN_TEST(test_nul_inside_text);
    RUN_TEST(test_many_tokens);
    RUN_TEST(test_token_is);
    RUN_TEST(test_range_text);
    RUN_TEST(test_free_twice);
    token_array_free(&toks);
    return TEST_REPORT();
}
