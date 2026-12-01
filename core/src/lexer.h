#ifndef LEXER_H
#define LEXER_H

/*
 * преобразование текста в массив токенов
*/

#include <stddef.h>
#include "diagnostics.h"

typedef enum
{
    TOK_IDENT,    //слово
    TOK_NUMBER,   //число
    TOK_STRING,   //строка с кавычками
    TOK_CHAR,     //символ с кавычками
    TOK_PUNCT,    //знак
    TOK_EOF       
} TokenKind;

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

/*
tokenize - разбить текст на токены
token_is - сравнение токена со строкой
range_text - склеивание от токена к токену
*/
int  lexer_tokenize(const char *text, size_t length, TokenArray *out, Diagnostic *err);
void token_array_free(TokenArray *arr); 
int  token_is(const Token *t, const char *s);
char *token_range_text(const Token *first, const Token *last);

#endif
