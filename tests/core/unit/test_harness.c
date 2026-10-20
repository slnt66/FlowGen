/*
    проверка макросов test.h
*/

#include <stddef.h>

#include "test.h"

static int calls = 0;

static int next_value(void)
{
    calls++;
    return calls;
}

static void test_check_and_int(void)
{
    CHECK(1 + 1 == 2);
    CHECK_INT(2 * 21, 42);
    CHECK_INT(-1, -1);
}

static void test_check_str(void)
{
    const char *none = NULL;

    CHECK_STR("abc", "abc");
    CHECK_STR(none, NULL);  
    CHECK("abc" != NULL);
}

static void test_args_evaluated_once(void)
{
    calls = 0;
    CHECK_INT(next_value(), 1); 
    CHECK_INT(calls, 1);
}

static void test_require(void)
{
    int  value = 7;
    int *p     = &value;

    REQUIRE(p != NULL);
    CHECK_INT(*p, 7);
}

int main(void)
{
    RUN_TEST(test_check_and_int);
    RUN_TEST(test_check_str);
    RUN_TEST(test_args_evaluated_once);
    RUN_TEST(test_require);
    return TEST_REPORT();
}
