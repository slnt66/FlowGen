#include <stdio.h>
#include <string.h>

#include "source.h"
#include "test.h"

#define TEST_FILE "build/tests/source_input.bin"

static int write_file(const char *path, const char *data, size_t size)
{
    FILE *f  = fopen(path, "wb");
    int   ok = f != NULL;

    if (ok)
    {
        ok = fwrite(data, 1, size, f) == size;
        fclose(f);
    }
    return ok;
}

static void check_empty(const SourceFile *src)
{
    CHECK(src->name == NULL);
    CHECK(src->text == NULL);
    CHECK_INT(src->length, 0);
}

static void test_load_text(void)
{
    const char *code = "int main(void)\n{\n    return 0;\n}\n";
    SourceFile  src;
    Diagnostic  err;

    REQUIRE(write_file(TEST_FILE, code, strlen(code)));
    diag_clear(&err);

    CHECK_INT(source_load(&src, TEST_FILE, &err), 0);
    CHECK_STR(src.name, TEST_FILE);
    CHECK_STR(src.text, code);
    CHECK_INT(src.length, strlen(code));
    CHECK_STR(err.message, "");

    source_free(&src);
    remove(TEST_FILE);
}

static void test_name_is_copy(void)
{
    char       path[] = TEST_FILE;
    SourceFile src;
    Diagnostic err;

    REQUIRE(write_file(TEST_FILE, "x", 1));
    REQUIRE(source_load(&src, path, &err) == 0);
    CHECK(src.name != path);
    path[0] = '?';
    CHECK_STR(src.name, TEST_FILE);

    source_free(&src);
    remove(TEST_FILE);
}

// BOM, \r\n, 0x1A, '\0' 
static void test_bytes_unchanged(void)
{
    const char data[] = "\xEF\xBB\xBFint a;\r\n\x1A" "b\0c\r\n";
    size_t     size   = sizeof data - 1;
    SourceFile src;
    Diagnostic err;

    REQUIRE(write_file(TEST_FILE, data, size));
    REQUIRE(source_load(&src, TEST_FILE, &err) == 0);
    CHECK_INT(src.length, size);
    CHECK(memcmp(src.text, data, size) == 0);
    CHECK_INT(src.text[size], '\0');

    source_free(&src);
    remove(TEST_FILE);
}

static void test_empty_file(void)
{
    SourceFile src;
    Diagnostic err;

    REQUIRE(write_file(TEST_FILE, "", 0));
    CHECK_INT(source_load(&src, TEST_FILE, &err), 0);
    CHECK_INT(src.length, 0);
    REQUIRE(src.text != NULL);
    CHECK_STR(src.text, "");

    source_free(&src);
    remove(TEST_FILE);
}

static void test_large_files(void)
{
    static char data[20000];
    size_t      sizes[] = { 4095, 4096, 4097, 8191, 8192, 20000 };

    for (size_t i = 0; i < sizeof data; i++)
        data[i] = (char)('a' + i % 26);

    for (size_t k = 0; k < sizeof sizes / sizeof sizes[0]; k++)
    {
        SourceFile src;
        Diagnostic err;

        REQUIRE(write_file(TEST_FILE, data, sizes[k]));
        REQUIRE(source_load(&src, TEST_FILE, &err) == 0);
        CHECK_INT(src.length, sizes[k]);
        CHECK(memcmp(src.text, data, sizes[k]) == 0);
        CHECK_INT(src.text[sizes[k]], '\0');
        source_free(&src);
    }
    remove(TEST_FILE);
}

static void test_missing_file(void)
{
    SourceFile src;
    Diagnostic err;

    diag_clear(&err);
    CHECK_INT(source_load(&src, "build/tests/no_such_file.c", &err), -1);
    check_empty(&src);
    CHECK_INT(err.line, 0);
    CHECK_STR(err.message, "не удалось открыть файл");
}

// под linux каталог открывается и не читается; под windows не открывается
static void test_directory(void)
{
    SourceFile src;
    Diagnostic err;

    diag_clear(&err);
    CHECK_INT(source_load(&src, "build/tests", &err), -1);
    check_empty(&src);
    CHECK(strcmp(err.message, "не удалось открыть файл") == 0
          || strcmp(err.message, "не удалось прочитать файл") == 0);
}

static void test_free_twice(void)
{
    SourceFile src;
    Diagnostic err;

    REQUIRE(write_file(TEST_FILE, "x", 1));
    REQUIRE(source_load(&src, TEST_FILE, &err) == 0);
    source_free(&src);
    check_empty(&src);
    source_free(&src);
    check_empty(&src);
    remove(TEST_FILE);
}

int main(void)
{
    RUN_TEST(test_load_text);
    RUN_TEST(test_name_is_copy);
    RUN_TEST(test_bytes_unchanged);
    RUN_TEST(test_empty_file);
    RUN_TEST(test_large_files);
    RUN_TEST(test_missing_file);
    RUN_TEST(test_directory);
    RUN_TEST(test_free_twice);
    return TEST_REPORT();
}
