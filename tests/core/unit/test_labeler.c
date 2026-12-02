// Тесты labeler

#include <stdlib.h>
#include <string.h>

#include "labeler.h"
#include "lexer.h"
#include "test.h"

static TokenArray toks;

// Число токенов без TOK_EOF
static long split(const char *code)
{
    Diagnostic err;

    token_array_free(&toks);
    return lexer_tokenize(code, strlen(code), &toks, &err) == 0
           ? (long)toks.count - 1
           : -1;
}

// NULL в expected означает отсутствие подписи
// Завершающий ';' исключаем из диапазона
static void check_statement(const char *code, NodeKind kind, const char *expected)
{
    char *out = NULL;
    long  n   = split(code);

    REQUIRE(n > 0);
    if (token_is(&toks.items[n - 1], ";")) n--;
    CHECK_INT(label_statement(toks.items, toks.items + n, kind, &out), 0);
    if (!(out == NULL ? expected == NULL : expected != NULL && strcmp(out, expected) == 0))
        printf("    statement: %s\n", code);
    CHECK_STR(out, expected);
    free(out);
}

static void check_expr(const char *code, const char *expected)
{
    char *out = NULL;
    long  n   = split(code);

    REQUIRE(n >= 0);
    CHECK_INT(label_expression(toks.items, toks.items + n, &out), 0);
    if (!(out == NULL ? expected == NULL : expected != NULL && strcmp(out, expected) == 0))
        printf("    expression: %s\n", code);
    CHECK_STR(out, expected);
    free(out);
}

// header содержит текст внутри скобок for
static void check_for_with_label(const char *header, const char *var, const char *from,
                                 const char *to, const char *step, const char *label)
{
    ForRange     range     = { NULL, NULL, NULL, NULL };
    char        *out_label = NULL;
    long         n         = split(header);
    const Token *t         = toks.items;
    const Token *semi1     = NULL;
    const Token *semi2     = NULL;

    REQUIRE(n >= 2);
    for (const Token *p = t; p < t + n; p++)
    {
        if (token_is(p, ";") && semi1 == NULL)
            semi1 = p;
        else if (token_is(p, ";"))
            semi2 = p;
    }
    REQUIRE(semi1 != NULL && semi2 != NULL);

    CHECK_INT(label_for(t, semi1, semi1 + 1, semi2, semi2 + 1, t + n, &range, &out_label), 0);
    if (range.to == NULL ? to != NULL : to == NULL || strcmp(range.to, to) != 0)
        printf("    for: %s\n", header);
    CHECK_STR(range.var, var);
    CHECK_STR(range.from, from);
    CHECK_STR(range.to, to);
    CHECK_STR(range.step, step);
    CHECK_STR(out_label, label);
    for_range_clear(&range);
    free(out_label);
}

static void check_for(const char *header, const char *var, const char *from,
                      const char *to, const char *step)
{
    check_for_with_label(header, var, from, to, step, NULL);
}

static void test_expression_operators(void)
{
    check_expr("i % 2 == 0", "i mod 2 = 0");
    check_expr("a != b", "a ≠ b");
    check_expr("i <= n", "i ≤ n");
    check_expr("x >= 0", "x ≥ 0");
    check_expr("a > 0 && b < 0", "a > 0 и b < 0");
    check_expr("a || b", "a или b");
    check_expr("!ok", "не ok");
    check_expr("f(x) + a[i] - 1", "f(x) + a[i] - 1");
    check_expr("a * (b + c) / d", "a * (b + c) / d");
    check_expr("\"текст\"", "\"текст\"");
    check_expr("c == 'a'", "c = 'a'");
}

static void test_expression_spacing(void)
{
    check_expr("i<=n", "i≤n");
    check_expr("i%2==0", "i mod 2=0");
    check_expr("a&&b", "a и b");
    check_expr("a||!b", "a или не b");
    check_expr("(!a)", "(не a)");
    check_expr("!(a == b)", "не (a = b)");
    check_expr("f(!a, b)", "f(не a, b)");
    check_expr("x[!i]", "x[не i]");
    check_expr("a  +\n  b", "a + b");
    check_expr("a /* комментарий */ + b", "a + b");
}

static void test_expression_refusals(void)
{
    check_expr("x = 5", NULL);
    check_expr("x += 1", NULL);
    check_expr("i++ < n", NULL);
    check_expr("--i", NULL);
    check_expr("a > b ? a : b", NULL);
    check_expr("a, b", NULL);
    check_expr("a & b", NULL);
    check_expr("a | b", NULL);
    check_expr("a ^ b", NULL);
    check_expr("~a", NULL);
    check_expr("a << 1", NULL);
    check_expr("a >> 1", NULL);
    check_expr("f(x = 1)", NULL);
    check_expr("", NULL);
}

static void test_expression_not_refused(void)
{
    check_expr("max(a, b) > 0", "max(a, b) > 0");
    check_expr("check(&x)", "check(&x)");
    check_expr("&x", "&x");
    check_expr("*p > 0", "*p > 0");
    check_expr("a & &b", NULL);
}

static void test_process(void)
{
    check_statement("s = a + b;", NODE_PROCESS, "s := a + b");
    check_statement("a[i] = x;", NODE_PROCESS, "a[i] := x");
    check_statement("a[i % 2] = x == y;", NODE_PROCESS, "a[i mod 2] := x = y");
    check_statement("s += i;", NODE_PROCESS, "s := s + i");
    check_statement("x *= a + b;", NODE_PROCESS, "x := x * (a + b)");
    check_statement("k %= 3;", NODE_PROCESS, "k := k mod 3");
    check_statement("s -= i;", NODE_PROCESS, "s := s - i");
    check_statement("s /= 2;", NODE_PROCESS, "s := s / 2");
    check_statement("a[i] += 2;", NODE_PROCESS, "a[i] := a[i] + 2");
    check_statement("i++;", NODE_PROCESS, "i := i + 1");
    check_statement("--i;", NODE_PROCESS, "i := i - 1");
    check_statement("++i;", NODE_PROCESS, "i := i + 1");
    check_statement("i--;", NODE_PROCESS, "i := i - 1");
    check_statement("a[i]++;", NODE_PROCESS, "a[i] := a[i] + 1");
    check_statement("c = getchar() - '0';", NODE_PROCESS, "c := getchar() - '0'");
}

static void test_compound_single_operand(void)
{
    check_statement("s += f(i);", NODE_PROCESS, "s := s + f(i)");
    check_statement("s += a[i];", NODE_PROCESS, "s := s + a[i]");
    check_statement("s *= (a + b);", NODE_PROCESS, "s := s * (a + b)");
    check_statement("x -= -1;", NODE_PROCESS, "x := x - (-1)");
    check_statement("s += next(i);", NODE_PROCESS, "s := s + next(i)");
}

static void test_decl(void)
{
    check_statement("int s = 0;", NODE_DECL, "s := 0");
    check_statement("unsigned long n = 10;", NODE_DECL, "n := 10");
    check_statement("const int n = a % b;", NODE_DECL, "n := a mod b");
    check_statement("size_t n = sizeof(a);", NODE_DECL, "n := sizeof(a)");
    check_statement("int x;", NODE_DECL, "x := 0");
    check_statement("int *p;", NODE_DECL, "p := 0");
    check_statement("int i, *p;", NODE_DECL, "i := 0, p := 0");
    check_statement("p = NULL;", NODE_PROCESS, "p := ПУСТО");
    check_statement("char *p = NULL;", NODE_DECL, "p := ПУСТО");
    check_statement("p = NULL_value;", NODE_PROCESS, "p := NULL_value");
    check_statement("s = \"NULL\";", NODE_PROCESS, "s := \"NULL\"");
    check_statement("a * b;", NODE_PROCESS, NULL);
    check_statement("int a, b;", NODE_DECL, "a := 0, b := 0");
    check_statement("unsigned long a, b, c;", NODE_DECL, "a := 0, b := 0, c := 0");
}

static void test_unknown_type_declaration(void)
{
    check_statement("myint x = 5;", NODE_PROCESS, "x := 5");
    check_statement("myint x;", NODE_PROCESS, "x := 0");
    check_statement("myint x = foo();", NODE_CALL, "x := foo()");
}

static void test_call(void)
{
    check_statement("foo(a, b);", NODE_CALL, "foo(a, b)");
    check_statement("foo();", NODE_CALL, "foo()");
    check_statement("foo(a % 2, !b);", NODE_CALL, "foo(a mod 2, не b)");
    check_statement("swap(&a, &b);", NODE_CALL, "swap(&a, &b)");
    check_statement("x = foo(y);", NODE_CALL, "x := foo(y)");
    check_statement("int n = strlen(s);", NODE_CALL, "n := strlen(s)");
    check_statement("a[i] = f(x);", NODE_CALL, "a[i] := f(x)");
    check_statement("sprintf(buf, \"%d\", n);", NODE_CALL, "sprintf(buf, \"%d\", n)");
}

static void test_io_input(void)
{
    check_statement("scanf(\"%d %d\", &a, &b);", NODE_IO, "Ввод a, b");
    check_statement("scanf(\"%d\", &a[i]);", NODE_IO, "Ввод a[i]");
    check_statement("scanf(\"%s\", buf);", NODE_IO, "Ввод buf");
    check_statement("int c = getchar();", NODE_IO, "Ввод c");
    check_statement("c = getchar();", NODE_IO, "Ввод c");
    check_statement("c = getc(stdin);", NODE_IO, "Ввод c");
    check_statement("c = fgetc(f);", NODE_IO, "Ввод из f: c");
    check_statement("fgets(buf, n, stdin);", NODE_IO, "Ввод buf");
    check_statement("fgets(buf, n, f);", NODE_IO, "Ввод из f: buf");
    check_statement("gets(buf);", NODE_IO, "Ввод buf");
    check_statement("fscanf(f, \"%d\", &x);", NODE_IO, "Ввод из f: x");
    check_statement("fscanf(stdin, \"%d\", &x);", NODE_IO, "Ввод x");
}

static void test_io_output(void)
{
    check_statement("printf(\"%d\\n\", s);", NODE_IO, "Вывод s");
    check_statement("puts(s);", NODE_IO, "Вывод s");
    check_statement("putchar(c);", NODE_IO, "Вывод c");
    check_statement("putchar('a');", NODE_IO, "Вывод 'a'");
    check_statement("printf(\"Сумма: %d\\n\", s);", NODE_IO, "Вывод \"Сумма:\", s");
    check_statement("printf(\"a=%d b=%d\", a, b);", NODE_IO, "Вывод \"a=\", a, \"b=\", b");
    check_statement("puts(\"Привет\");", NODE_IO, "Вывод \"Привет\"");
    check_statement("printf(\"Введите n: \");", NODE_IO, "Вывод \"Введите n:\"");
    check_statement("fprintf(f, \"%d\", x);", NODE_IO, "Вывод в f: x");
    check_statement("fprintf(stdout, \"%d\", x);", NODE_IO, "Вывод x");
    check_statement("fprintf(stderr, \"ошибка\\n\");", NODE_IO, "Вывод \"ошибка\"");
    check_statement("fputs(s, f);", NODE_IO, "Вывод в f: s");
    check_statement("fputs(s, stdout);", NODE_IO, "Вывод s");
    check_statement("fputc(c, f);", NODE_IO, "Вывод в f: c");
    check_statement("putc(c, stdout);", NODE_IO, "Вывод c");
    check_statement("printf(\"%d\", a + b);", NODE_IO, "Вывод a + b");
    check_statement("printf(\"%d mod %d\", a, b);", NODE_IO, "Вывод a, \"mod\", b");
}

static void test_printf_format(void)
{
    check_statement("printf(\"%5.2f%%\\n\", p);", NODE_IO, "Вывод p, \"%\"");
    check_statement("printf(\"%-10s|%lld\", s, n);", NODE_IO, "Вывод s, \"|\", n");
    check_statement("printf(\"%hhu %zu\", c, n);", NODE_IO, "Вывод c, n");
    check_statement("printf(\"\\tИтог:\\t%d\\n\", s);", NODE_IO, "Вывод \"Итог:\", s");
    check_statement("printf(\"Он сказал \\\"да\\\"\");", NODE_IO, "Вывод \"Он сказал \\\"да\\\"\"");
    check_statement("printf(\"100%%\");", NODE_IO, "Вывод \"100%\"");
    check_statement("puts(\"100%\");", NODE_IO, "Вывод \"100%\"");
}

static void test_statement_refusals(void)
{
    check_statement("int *p = &a;", NODE_DECL, "p := &a");
    check_statement("int t[3] = {1, 2, 3};", NODE_DECL, "t[3] := {1, 2, 3}");
    check_statement("int A[TEST_ARR_SIZE];", NODE_DECL, "A[TEST_ARR_SIZE] := 0");
    check_statement("int M[R][C], B[N];", NODE_DECL, "M[R][C] := 0, B[N] := 0");
    check_statement("*matrix = NULL;", NODE_PROCESS, "*matrix := ПУСТО");
    check_statement("a = x ? NULL : NULLABLE;", NODE_PROCESS, "a := x ? ПУСТО : NULLABLE");
    check_statement("int a = 1, b = 2;", NODE_DECL, "a := 1, b := 2");
    check_statement("int a = 1, b;", NODE_DECL, "a := 1, b := 0");
    check_statement("char *p = malloc(n);", NODE_CALL, "p := malloc(n)");
    check_statement("*p = 5;", NODE_PROCESS, NULL);
    check_statement("n = scanf(\"%d\", &x);", NODE_IO, NULL);
    check_statement("r = printf(\"x\");", NODE_IO, NULL);
    check_statement("x &= 1;", NODE_PROCESS, NULL);
    check_statement("x |= 1;", NODE_PROCESS, NULL);
    check_statement("x ^= 1;", NODE_PROCESS, NULL);
    check_statement("x <<= 1;", NODE_PROCESS, NULL);
    check_statement("x >>= 1;", NODE_PROCESS, NULL);
    check_statement("x = y = 0;", NODE_PROCESS, NULL);
    check_statement("x = i++;", NODE_PROCESS, NULL);
    check_statement("m = a > b ? a : b;", NODE_PROCESS, NULL);
    check_statement("y = f(a) + g(b);", NODE_PROCESS, "y := f(a) + g(b)");
    check_statement("f(a) + g(b);", NODE_PROCESS, NULL);
    check_statement("x;", NODE_PROCESS, NULL);
    check_statement("foo(i++);", NODE_CALL, NULL);
}

static void test_io_refusals(void)
{
    check_statement("printf(fmt, x);", NODE_IO, NULL);
    check_statement("printf(\"%d %d\", x);", NODE_IO, NULL);
    check_statement("printf(\"%d\", x, y);", NODE_IO, NULL);
    check_statement("printf(\"\\n\");", NODE_IO, NULL);
    check_statement("printf(\"   \");", NODE_IO, NULL);
    check_statement("printf(\"%*d\", w, x);", NODE_IO, NULL);
    check_statement("printf(\"%.*f\", p, x);", NODE_IO, NULL);
    check_statement("printf(\"a\" \"b\");", NODE_IO, NULL);
    check_statement("printf(\"%d\", i++);", NODE_IO, NULL);
    check_statement("printf(\"%q\", x);", NODE_IO, NULL);
    check_statement("getchar();", NODE_IO, NULL);
    check_statement("getc(f);", NODE_IO, NULL);
    check_statement("perror(\"x\");", NODE_IO, NULL);
    check_statement("putchar('\\n');", NODE_IO, NULL);
    check_statement("fputc('\\n', f);", NODE_IO, NULL);
    check_statement("puts(\"\");", NODE_IO, NULL);
    check_statement("unknown_io(x);", NODE_IO, NULL);
    check_statement("c = scanf_like(x);", NODE_IO, NULL);
}

static void test_for_canonical(void)
{
    check_for("int i = 1; i <= n; i++", "i", "1", "n", "1");
    check_for("i = 0; i < 10; i++", "i", "0", "9", "1");
    check_for("i = 0; i < n; i += 2", "i", "0", "n - 1", "2");
    check_for("i = n; i > 0; i--", "i", "n", "1", "-1");
    check_for("i = n; i >= 1; --i", "i", "n", "1", "-1");
    check_for("i = 0; i < n; ++i", "i", "0", "n - 1", "1");
    check_for("i = 10; i > n; i -= 2", "i", "10", "n + 1", "-2");
    check_for("i = 0; i < n; i += d", "i", "0", "n - 1", "d");
    check_for("i = n; i >= 0; i -= d", "i", "n", "0", "-d");
    check_for("unsigned int i = 0; i < 1; i++", "i", "0", "0", "1");
    check_for("i = 0; i < 0; i++", "i", "0", "-1", "1");
    check_for("i = a % 2; i <= n % 3; i++", "i", "a mod 2", "n mod 3", "1");
}

static void test_for_range_end(void)
{
    check_for("i = 0; i < n + 1; i++", "i", "0", "(n + 1) - 1", "1");
    check_for("i = 0; i < strlen(s); i++", "i", "0", "strlen(s) - 1", "1");
    check_for("i = 0; i < a[k]; i++", "i", "0", "a[k] - 1", "1");
    check_for("i = n; i > m - 1; i--", "i", "n", "(m - 1) + 1", "-1");
    check_for("i = 0; i < 010; i++", "i", "0", "010 - 1", "1");
    check_for("i = 0; i < 0x10; i++", "i", "0", "0x10 - 1", "1");
    check_for("i = 0; i < 10u; i++", "i", "0", "10u - 1", "1");
}

static void test_for_not_canonical(void)
{
    check_for(";;", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n && ok; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n; i *= 2", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n; i--", NULL, NULL, NULL, NULL);
    check_for("i = n; i > 0; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; j < n; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n; j++", NULL, NULL, NULL, NULL);
    check_for("i = 0, j = 0; i < n; i++", NULL, NULL, NULL, NULL);
    check_for("; i < n; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n;", NULL, NULL, NULL, NULL);
    check_for("i = 0; ; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; n > i; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; i != n; i++", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n; i += 2.5", NULL, NULL, NULL, NULL);
    check_for("i = 0; i < n; i += k + 1", NULL, NULL, NULL, NULL);
    check_for("int *p = a; p < end; p++", NULL, NULL, NULL, NULL);
    check_for("i = x++; i < n; i++", NULL, NULL, NULL, NULL);
}

static void test_for_header_label(void)
{
    check_for_with_label("p = head; p != NULL; p = p->next", NULL, NULL, NULL, NULL,
                         "p = head; p != ПУСТО; p = p->next");
    check_for("i = 0; i < count(NULL); i++", "i", "0", "count(ПУСТО) - 1", "1");
    check_for("p = head; p != NULLABLE; p = p->next", NULL, NULL, NULL, NULL);
}

static void test_return_expression(void)
{
    check_expr("s", "s");
    check_expr("a % b", "a mod b");
    check_expr("(a + b)", "(a + b)");
    check_expr("x == y", "x = y");
    check_expr("count++", NULL);
}

int main(void)
{
    RUN_TEST(test_expression_operators);
    RUN_TEST(test_expression_spacing);
    RUN_TEST(test_expression_refusals);
    RUN_TEST(test_expression_not_refused);
    RUN_TEST(test_process);
    RUN_TEST(test_compound_single_operand);
    RUN_TEST(test_decl);
    RUN_TEST(test_unknown_type_declaration);
    RUN_TEST(test_call);
    RUN_TEST(test_io_input);
    RUN_TEST(test_io_output);
    RUN_TEST(test_printf_format);
    RUN_TEST(test_statement_refusals);
    RUN_TEST(test_io_refusals);
    RUN_TEST(test_for_canonical);
    RUN_TEST(test_for_range_end);
    RUN_TEST(test_for_not_canonical);
    RUN_TEST(test_for_header_label);
    RUN_TEST(test_return_expression);
    token_array_free(&toks);
    return TEST_REPORT();
}
