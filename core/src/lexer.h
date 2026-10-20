#ifndef LEXER_H
#define LEXER_H

/*
 * Преобразование текста в массив токенов.
 * Ключевых слов C не знает: if, int, printf — всё это TOK_IDENT.
 */

#include <stddef.h>
#include "diagnostics.h"

typedef enum
{
    TOK_IDENT,
    TOK_NUMBER,
    TOK_STRING,   // вместе с кавычками
    TOK_CHAR,     // вместе с кавычками
    TOK_PUNCT,
    TOK_EOF       // всегда последний элемент массива
} TokenKind;

// Токен не копирует текст: start указывает в исходный буфер, '\0' в конце нет.
typedef struct
{
    TokenKind   kind;
    const char *start;
    size_t      length;
    int         line;
} Token;

typedef struct
{
    Token  *items;
    size_t  count;
    size_t  capacity;
} TokenArray;

// 0 — успех; -1 — ошибка, причина в err, out пуст.
// Токены ссылаются на text: буфер должен жить дольше массива токенов.
int  lexer_tokenize(const char *text, size_t length, TokenArray *out, Diagnostic *err);
void token_array_free(TokenArray *arr);   // обнуляет поля; повторный вызов безопасен

// 1 — текст токена в точности равен s.
int  token_is(const Token *t, const char *s);

// Текст от first до last включительно; где в исходнике между токенами был
// пробел, перевод строки или комментарий — один пробел.
// Строку освобождает вызывающий (free); NULL — нет памяти.
char *token_range_text(const Token *first, const Token *last);

#endif
