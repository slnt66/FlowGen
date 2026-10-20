#ifndef TEST_H
#define TEST_H

/*
 * набор макросов для модульных тестов

 * CHECK(cond)                 - проверяет условие и продолжает тест при провале
 * REQUIRE(cond)               - проверяет условие и завершает текущую тест-функцию при провале
 * CHECK_INT(actual, expected) - сравнивает целые значения как long long
 * CHECK_STR(actual, expected) - сравнивает строки по содержимому. NULL равен только NULL
 * RUN_TEST(fn)                - запускает тест-функцию и выводит её итог
 * TEST_REPORT()               - печатает сводку и возвращает 0 при успехе или 1 при провале
 * TEST_FAIL_PREFIX_()         - служебный макрос, печатает файл, строку и имя теста при провале
 *
 *   int main(void)
 *   {
 *       RUN_TEST(test_something);
 *       return TEST_REPORT();
 *   }
 */

#include <stdio.h>
#include <string.h>

static int         test_checks_total  = 0;   // выполнено проверок
static int         test_checks_failed = 0;   // провалено проверок
static int         test_funcs_total   = 0;   // запущено тест-функций
static int         test_funcs_failed  = 0;   // тест-функций с провалами
static const char *test_current_name  = "";  // имя текущей тест-функции

#define TEST_FAIL_PREFIX_() \
    printf("    FAIL %s:%d in %s: ", __FILE__, __LINE__, test_current_name)

#define CHECK(cond)                                               \
    do                                                            \
    {                                                             \
        test_checks_total++;                                      \
        if (!(cond))                                              \
        {                                                         \
            test_checks_failed++;                                 \
            TEST_FAIL_PREFIX_();                                  \
            printf("CHECK(%s)\n", #cond);                         \
        }                                                         \
    } while (0)

#define REQUIRE(cond)                                             \
    do                                                            \
    {                                                             \
        test_checks_total++;                                      \
        if (!(cond))                                              \
        {                                                         \
            test_checks_failed++;                                 \
            TEST_FAIL_PREFIX_();                                  \
            printf("REQUIRE(%s) - test stopped\n", #cond);        \
            return;                                               \
        }                                                         \
    } while (0)

#define CHECK_INT(actual, expected)                               \
    do                                                            \
    {                                                             \
        long long test_a_ = (long long)(actual);                  \
        long long test_e_ = (long long)(expected);                \
        test_checks_total++;                                      \
        if (test_a_ != test_e_)                                   \
        {                                                         \
            test_checks_failed++;                                 \
            TEST_FAIL_PREFIX_();                                  \
            printf("%s == %lld, expected %lld\n",                 \
                   #actual, test_a_, test_e_);                    \
        }                                                         \
    } while (0)

#define CHECK_STR(actual, expected)                               \
    do                                                            \
    {                                                             \
        const char *test_a_ = (actual);                           \
        const char *test_e_ = (expected);                         \
        int test_eq_ = (test_a_ == NULL || test_e_ == NULL)       \
                       ? (test_a_ == test_e_)                     \
                       : (strcmp(test_a_, test_e_) == 0);         \
        test_checks_total++;                                      \
        if (!test_eq_)                                            \
        {                                                         \
            const char *test_qa_ = test_a_ ? "\"" : "";           \
            const char *test_qe_ = test_e_ ? "\"" : "";           \
            test_checks_failed++;                                 \
            TEST_FAIL_PREFIX_();                                  \
            printf("%s == %s%s%s, expected %s%s%s\n", #actual,    \
                   test_qa_, test_a_ ? test_a_ : "NULL", test_qa_, \
                   test_qe_, test_e_ ? test_e_ : "NULL", test_qe_); \
        }                                                         \
    } while (0)

#define RUN_TEST(fn)                                              \
    do                                                            \
    {                                                             \
        int test_before_ = test_checks_failed;                    \
        test_current_name = #fn;                                  \
        test_funcs_total++;                                       \
        fn();                                                     \
        if (test_checks_failed == test_before_)                   \
        {                                                         \
            printf("  ok   %s\n", #fn);                           \
        }                                                         \
        else                                                      \
        {                                                         \
            test_funcs_failed++;                                  \
            printf("  FAIL %s\n", #fn);                           \
        }                                                         \
    } while (0)

#define TEST_REPORT()                                             \
    (printf("%s: tests %d, failed %d; checks %d, failed %d\n",    \
            __FILE__, test_funcs_total, test_funcs_failed,        \
            test_checks_total, test_checks_failed),               \
     test_checks_failed == 0                                      \
     ? 0                                                          \
     : 1)

#endif 
