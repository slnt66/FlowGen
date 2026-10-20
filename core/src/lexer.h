#ifndef LEXER_H
#define LEXER_H

/*
 * lexer — преобразование текста в массив токенов.
 * Пропускает пробельные символы, комментарии, директивы препроцессора и BOM;
 * поддерживает окончания строк \n и \r\n.
 * Не знает ключевых слов C: if, int, printf — всё это TOK_IDENT.
 */

#include <stddef.h>
#include "diagnostics.h"

typedef enum {
    TOK_IDENT,    /* имя или ключевое слово: sum, if, int, printf      */
    TOK_NUMBER,   /* числовая константа: 0, 42, 0x1F, 1.5e-3, 10UL      */
    TOK_STRING,   /* строковый литерал вместе с кавычками: "%d\n"       */
    TOK_CHAR,     /* символьный литерал вместе с кавычками: 'a', '\n'   */
    TOK_PUNCT,    /* знак или оператор: { ; ( <= ++ += ...              */
    TOK_EOF       /* конец текста: всегда последний элемент массива     */
} TokenKind;

/* Токен не копирует текст: start указывает в исходный буфер.
 * Текст токена НЕ завершён '\0' — сравнивать через token_is. */
typedef struct {
    TokenKind   kind;
    const char *start;    /* первый символ токена в исходном тексте */
    size_t      length;   /* длина токена в байтах                  */
    int         line;     /* строка начала токена (с 1)              */
} Token;

/* Динамический массив токенов (растёт через realloc). */
typedef struct {
    Token  *items;
    size_t  count;
    size_t  capacity;
} TokenArray;

/* Разбивает text (length байт) на токены; массив завершается токеном TOK_EOF.
 * 0 — успех; -1 — ошибка уровня файла (незакрытый комментарий, строка или символ,
 * недопустимый символ, нехватка памяти), причина записана в err, out пуст.
 * Токены ссылаются на text: буфер должен жить дольше массива токенов. */
int  lexer_tokenize(const char *text, size_t length, TokenArray *out, Diagnostic *err);
void token_array_free(TokenArray *arr);

/* 1 — текст токена в точности равен строке s; иначе 0. */
int  token_is(const Token *t, const char *s);

/* Исходный текст от first до last включительно (оба — из одного массива):
 * между токенами ставится один пробел, если в исходнике между ними был пробел,
 * перевод строки или комментарий, иначе ничего.
 *   "printf(\"%d\\n\",   s);"  ->  "printf(\"%d\\n\", s);"
 * Возвращает новую строку (освобождает вызывающий через free) или NULL при нехватке памяти. */
char *token_range_text(const Token *first, const Token *last);

#endif /* LEXER_H */
