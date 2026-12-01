/* Тесты модуля diagnostics. */

#include <stdio.h>
#include <string.h>

#include "../../../core/src/diagnostics.h"
#include "test.h"

// Вывод diag_print сравнивается через файл в build/: tmpfile() в MinGW
// создаёт файл в корне диска и может не сработать без прав администратора.
#define PRINT_FILE "build/tests/diag_print.txt"

static char printed[512];

static void print_to_buffer(DiagLevel level, const char *source, const char *function,
                            int line, const char *message)
{
    FILE  *f    = fopen(PRINT_FILE, "w+b");
    size_t size = 0;

    printed[0] = '\0';
    if (f != NULL)
    {
        diag_print(f, level, source, function, line, message);
        rewind(f);
        size = fread(printed, 1, sizeof printed - 1, f);
        printed[size] = '\0';
        fclose(f);
        remove(PRINT_FILE);
    }
}

// Строка из count копий символа ch (ch — строка с одним символом UTF-8).
static char *repeat(char *buf, const char *ch, int count)
{
    buf[0] = '\0';
    for (int i = 0; i < count; i++)
        strcat(buf, ch);
    return buf;
}

// 1 — в строке нет оборванного в конце символа UTF-8.
static int utf8_tail_complete(const char *s)
{
    size_t len  = strlen(s);
    size_t lead = len;
    size_t need = 1;
    int    ok   = len == 0;

    while (lead > 0 && ((unsigned char)s[lead - 1] & 0xC0) == 0x80)
        lead--;

    if (lead > 0)
    {
        unsigned char c = (unsigned char)s[lead - 1];

        if ((c & 0xE0) == 0xC0) need = 2;
        if ((c & 0xF0) == 0xE0) need = 3;
        if ((c & 0xF8) == 0xF0) need = 4;
        ok = len - (lead - 1) == need;
    }
    return ok;
}

static void test_clear(void)
{
    Diagnostic d;

    diag_set(&d, 7, "что-то");
    diag_clear(&d);
    CHECK_INT(d.line, 0);
    CHECK_STR(d.message, "");
}

static void test_set_formats_message(void)
{
    Diagnostic d;

    diag_set(&d, 13, "конструкция '%s' пока не поддерживается", "do-while");
    CHECK_INT(d.line, 13);
    CHECK_STR(d.message, "конструкция 'do-while' пока не поддерживается");

    diag_set(&d, 0, "превышена допустимая глубина вложенности (%d)", 64);
    CHECK_INT(d.line, 0);
    CHECK_STR(d.message, "превышена допустимая глубина вложенности (64)");
}

static void test_set_truncates_ascii(void)
{
    Diagnostic d;
    char       text[400];

    diag_set(&d, 1, "%s", repeat(text, "a", 300));
    CHECK_INT(strlen(d.message), DIAG_MESSAGE_MAX - 1);
}

static void test_set_exact_fit_kept(void)
{
    Diagnostic d;
    char       text[400];

    // 127 символов по 2 байта + 1 байт = 255 байт: помещается целиком.
    repeat(text, "я", 127);
    strcat(text, "a");
    diag_set(&d, 1, "%s", text);
    CHECK_STR(d.message, text);
}

static void test_set_truncates_on_utf8_boundary(void)
{
    Diagnostic d;
    char       text[1200];

    // 2-байтовые: в 255 байт входят 127 символов и половина 128-го.
    diag_set(&d, 1, "%s", repeat(text, "я", 200));
    CHECK_INT(strlen(d.message), 254);
    CHECK(utf8_tail_complete(d.message));

    // 3-байтовые: "a" + 84 символа = 253 байта, от 85-го остаются 2 байта.
    strcpy(text, "a");
    for (int i = 0; i < 100; i++)
        strcat(text, "€");
    diag_set(&d, 1, "%s", text);
    CHECK_INT(strlen(d.message), 253);
    CHECK(utf8_tail_complete(d.message));

    // 4-байтовые: 63 символа = 252 байта, от 64-го остаются 3 байта.
    diag_set(&d, 1, "%s", repeat(text, "\xF0\x9F\x98\x80", 100));
    CHECK_INT(strlen(d.message), 252);
    CHECK(utf8_tail_complete(d.message));
}

static void test_warning_add(void)
{
    static WarningList list;

    warning_list_init(&list);
    CHECK_INT(list.count, 0);
    CHECK_INT(list.dropped, 0);

    warning_add(&list, "norm", 7, "тип не распознан, оператор показан как %s", "процесс");
    REQUIRE(list.count == 1);
    CHECK_INT(list.items[0].line, 7);
    CHECK_STR(list.items[0].function, "norm");
    CHECK_STR(list.items[0].message, "тип не распознан, оператор показан как процесс");

    warning_add(&list, NULL, 3, "без функции");
    REQUIRE(list.count == 2);
    CHECK_STR(list.items[1].function, "");
}

static void test_warning_add_null_list(void)
{
    warning_add(NULL, "f", 1, "ничего не происходит");
    CHECK(1);
}

static void test_warning_overflow(void)
{
    static WarningList list;

    warning_list_init(&list);
    for (int i = 0; i < DIAG_WARNINGS_MAX + 3; i++)
        warning_add(&list, "f", i + 1, "предупреждение %d", i + 1);

    CHECK_INT(list.count, DIAG_WARNINGS_MAX);
    CHECK_INT(list.dropped, 3);
    CHECK_INT(list.items[DIAG_WARNINGS_MAX - 1].line, DIAG_WARNINGS_MAX);
    CHECK_STR(list.items[0].message, "предупреждение 1");
}

static void test_warning_long_function_name(void)
{
    static WarningList list;
    char               name[200];

    warning_list_init(&list);
    warning_add(&list, repeat(name, "ф", 50), 1, "x");
    REQUIRE(list.count == 1);
    CHECK_INT(strlen(list.items[0].function), 62);
    CHECK(utf8_tail_complete(list.items[0].function));
}

static void test_print_formats(void)
{
    print_to_buffer(DIAG_ERROR, "sum.c", "find", 13,
                    "конструкция 'do-while' пока не поддерживается");
    CHECK_STR(printed,
              "sum.c:13: ошибка в функции find: конструкция 'do-while' пока не поддерживается\n");

    print_to_buffer(DIAG_WARNING, "sum.c", "norm", 7, "тип не распознан");
    CHECK_STR(printed, "sum.c:7: предупреждение в функции norm: тип не распознан\n");

    print_to_buffer(DIAG_ERROR, "sum.c", NULL, 0, "не удалось открыть файл");
    CHECK_STR(printed, "sum.c: ошибка: не удалось открыть файл\n");

    print_to_buffer(DIAG_ERROR, "dir/a.c", NULL, 5, "недопустимый символ '@'");
    CHECK_STR(printed, "dir/a.c:5: ошибка: недопустимый символ '@'\n");
}

int main(void)
{
    RUN_TEST(test_clear);
    RUN_TEST(test_set_formats_message);
    RUN_TEST(test_set_truncates_ascii);
    RUN_TEST(test_set_exact_fit_kept);
    RUN_TEST(test_set_truncates_on_utf8_boundary);
    RUN_TEST(test_warning_add);
    RUN_TEST(test_warning_add_null_list);
    RUN_TEST(test_warning_overflow);
    RUN_TEST(test_warning_long_function_name);
    RUN_TEST(test_print_formats);
    return TEST_REPORT();
}
