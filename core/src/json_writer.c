/*
 * Прототип: запись дерева в JSON.
 * Формат фиксирован до байта, чтобы результат можно было сравнивать с эталоном.
 */

#include "json_writer.h"

static const char *kind_name(NodeKind k)
{
    const char *name = "unknown";

    switch (k)
    {
        case NODE_PROCESS: name = "process"; break;
        case NODE_DECL:    name = "decl";    break;
        case NODE_CALL:    name = "call";    break;
        case NODE_IO:      name = "io";      break;
        case NODE_IF:      name = "if";      break;
        case NODE_WHILE:   name = "while";   break;
        case NODE_FOR:     name = "for";     break;
    }
    return name;
}

static void indent(FILE *out, int level)
{
    for (int i = 0; i < level; i++)
    {
        fputs("  ", out);
    }
}

// Начало поля: перевод строки, отступ, "ключ": ; перед всеми полями, кроме первого, — запятая
static void key(FILE *out, int level, const char *name, int first)
{
    fputs(first ? "\n" : ",\n", out);
    indent(out, level);
    fprintf(out, "\"%s\": ", name);
}

static void close_bracket(FILE *out, int level, char bracket)
{
    fputc('\n', out);
    indent(out, level);
    fputc(bracket, out);
}

static void write_escaped_char(FILE *out, unsigned char c)
{
    switch (c)
    {
        case '"':  fputs("\\\"", out); break;
        case '\\': fputs("\\\\", out); break;
        case '\n': fputs("\\n", out);  break;
        case '\t': fputs("\\t", out);  break;
        case '\r': fputs("\\r", out);  break;
        case '\b': fputs("\\b", out);  break;
        case '\f': fputs("\\f", out);  break;
        default:
            if (c < 0x20)
                fprintf(out, "\\u%04x", c);
            else
                fputc(c, out);   // байты UTF-8 (>= 0x80) — как есть
            break;
    }
}

// Ошибка записи проверяется один раз, через ferror: поток запоминает её сам
int json_write_string(FILE *out, const char *s)
{
    if (s == NULL)
    {
        fputs("null", out);
    }
    else
    {
        fputc('"', out);
        for (const unsigned char *c = (const unsigned char *)s; *c != '\0'; c++)
        {
            write_escaped_char(out, *c);
        }
        fputc('"', out);
    }
    return ferror(out) ? -1 : 0;
}

static void write_list(FILE *out, const NodeList *list, int level);

static void write_node(FILE *out, const Node *n, int level)
{
    int in = level + 1;

    fputc('{', out);
    key(out, in, "kind", 1);  json_write_string(out, kind_name(n->kind));
    key(out, in, "line", 0);  fprintf(out, "%d", n->line);

    switch (n->kind)
    {
        case NODE_PROCESS:
        case NODE_DECL:
        case NODE_CALL:
        case NODE_IO:
            key(out, in, "text", 0);  json_write_string(out, n->as.simple.text);
            break;

        case NODE_IF:
            key(out, in, "cond", 0);  json_write_string(out, n->as.if_node.cond);
            key(out, in, "then", 0);  write_list(out, &n->as.if_node.then_branch, in);
            key(out, in, "else", 0);  write_list(out, &n->as.if_node.else_branch, in);
            break;

        case NODE_WHILE:
            key(out, in, "cond", 0);  json_write_string(out, n->as.while_node.cond);
            key(out, in, "body", 0);  write_list(out, &n->as.while_node.body, in);
            break;

        case NODE_FOR:
            key(out, in, "init", 0);  json_write_string(out, n->as.for_node.init);
            key(out, in, "cond", 0);  json_write_string(out, n->as.for_node.cond);
            key(out, in, "step", 0);  json_write_string(out, n->as.for_node.step);
            key(out, in, "body", 0);  write_list(out, &n->as.for_node.body, in);
            break;
    }
    close_bracket(out, level, '}');
}

static void write_list(FILE *out, const NodeList *list, int level)
{
    if (list->head == NULL)
    {
        fputs("[]", out);
    }
    else
    {
        fputc('[', out);
        for (const Node *n = list->head; n != NULL; n = n->next)
        {
            fputs(n == list->head ? "\n" : ",\n", out);
            indent(out, level + 1);
            write_node(out, n, level + 1);
        }
        close_bracket(out, level, ']');
    }
}

static void write_function(FILE *out, const Function *f, int level)
{
    int in = level + 1;

    fputc('{', out);
    key(out, in, "name", 1);       json_write_string(out, f->name);
    key(out, in, "signature", 0);  json_write_string(out, f->signature);
    key(out, in, "line", 0);       fprintf(out, "%d", f->line);
    key(out, in, "status", 0);

    if (f->status == FUNC_OK)
    {
        json_write_string(out, "ok");
        key(out, in, "return", 0);  json_write_string(out, f->return_expr);
        key(out, in, "body", 0);    write_list(out, &f->body, in);
    }
    else
    {
        json_write_string(out, "error");
        key(out, in, "error", 0);
        fputc('{', out);
        key(out, in + 1, "line", 1);     fprintf(out, "%d", f->error_line);
        key(out, in + 1, "message", 0);  json_write_string(out, f->error_message);
        close_bracket(out, in, '}');
    }
    close_bracket(out, level, '}');
}

int json_write_program(FILE *out, const Program *program)
{
    fputc('{', out);
    key(out, 1, "format", 1);   json_write_string(out, JSON_FORMAT_NAME);
    key(out, 1, "version", 0);  fprintf(out, "%d", JSON_FORMAT_VERSION);
    key(out, 1, "source", 0);   json_write_string(out, program->source_name);
    key(out, 1, "functions", 0);

    if (program->head == NULL)
    {
        fputs("[]", out);
    }
    else
    {
        fputc('[', out);
        for (const Function *f = program->head; f != NULL; f = f->next)
        {
            fputs(f == program->head ? "\n" : ",\n", out);
            indent(out, 2);
            write_function(out, f, 2);
        }
        close_bracket(out, 1, ']');
    }
    fputs("\n}\n", out);
    return ferror(out) ? -1 : 0;
}
