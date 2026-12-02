#include "json_writer.h"

#include <string.h>

// Порядок имён совпадает с NodeKind
static const char *const KIND_NAMES[] = { "process", "decl", "call", "io", "if", "while", "for" };

_Static_assert(sizeof KIND_NAMES / sizeof KIND_NAMES[0] == NODE_FOR + 1,
               "KIND_NAMES должен содержать имя для каждого NodeKind");

// Индекс в ESCAPED даёт символ после обратной косой черты
static const char ESCAPED[]        = "\"\\\n\t\r\b\f";
static const char ESCAPE_LETTERS[] = "\"\\ntrbf";

static void write_indent(FILE *out, int level)
{
    for (int i = 0; i < level; i++)
        fputs("  ", out);
}

// Запятая перед новым полем завершает строку предыдущего
static void write_key(FILE *out, int level, const char *name, int first)
{
    fputs(first ? "\n" : ",\n", out);
    write_indent(out, level);
    fprintf(out, "\"%s\": ", name);
}

static void write_close(FILE *out, int level, char bracket)
{
    fputc('\n', out);
    write_indent(out, level);
    fputc(bracket, out);
}

static void write_escaped_char(FILE *out, unsigned char c)
{
    const char *short_form = c != '\0' ? strchr(ESCAPED, c) : NULL;

    if (short_form != NULL)
    {
        fputc('\\', out);
        fputc(ESCAPE_LETTERS[short_form - ESCAPED], out);
    }
    else if (c < 0x20)
        fprintf(out, "\\u%04x", (unsigned)c);
    else
        fputc(c, out);
}

int json_write_string(FILE *out, const char *s)
{
    if (s == NULL)
        fputs("null", out);
    else
    {
        fputc('"', out);
        for (const unsigned char *c = (const unsigned char *)s; *c != '\0'; c++)
            write_escaped_char(out, *c);
        fputc('"', out);
    }
    return ferror(out) ? -1 : 0;
}

static void write_list(FILE *out, const NodeList *list, int level);

static void write_range(FILE *out, const ForRange *range, int level)
{
    fputc('{', out);
    write_key(out, level + 1, "var", 1);
    json_write_string(out, range->var);
    write_key(out, level + 1, "from", 0);
    json_write_string(out, range->from);
    write_key(out, level + 1, "to", 0);
    json_write_string(out, range->to);
    write_key(out, level + 1, "step", 0);
    json_write_string(out, range->step);
    write_close(out, level, '}');
}

static void write_node(FILE *out, const Node *n, int level)
{
    int inner = level + 1;

    fputc('{', out);
    write_key(out, inner, "kind", 1);
    json_write_string(out, KIND_NAMES[n->kind]);
    write_key(out, inner, "line", 0);
    fprintf(out, "%d", n->line);
    write_key(out, inner, "end_line", 0);
    fprintf(out, "%d", n->end_line);

    switch (n->kind)
    {
        case NODE_PROCESS:
        case NODE_DECL:
        case NODE_CALL:
        case NODE_IO:
            write_key(out, inner, "text", 0);
            json_write_string(out, n->as.simple.text);
            break;

        case NODE_IF:
            write_key(out, inner, "cond", 0);
            json_write_string(out, n->as.if_node.cond);
            write_key(out, inner, "then", 0);
            write_list(out, &n->as.if_node.then_branch, inner);
            write_key(out, inner, "else", 0);
            write_list(out, &n->as.if_node.else_branch, inner);
            break;

        case NODE_WHILE:
            write_key(out, inner, "cond", 0);
            json_write_string(out, n->as.while_node.cond);
            write_key(out, inner, "body", 0);
            write_list(out, &n->as.while_node.body, inner);
            break;

        case NODE_FOR:
            write_key(out, inner, "init", 0);
            json_write_string(out, n->as.for_node.init);
            write_key(out, inner, "cond", 0);
            json_write_string(out, n->as.for_node.cond);
            write_key(out, inner, "step", 0);
            json_write_string(out, n->as.for_node.step);
            if (n->as.for_node.range.var != NULL)
            {
                write_key(out, inner, "range", 0);
                write_range(out, &n->as.for_node.range, inner);
            }
            write_key(out, inner, "body", 0);
            write_list(out, &n->as.for_node.body, inner);
            break;
    }

    if (n->label != NULL)
    {
        write_key(out, inner, "label", 0);
        json_write_string(out, n->label);
    }
    write_close(out, level, '}');
}

static void write_list(FILE *out, const NodeList *list, int level)
{
    if (list->head == NULL)
        fputs("[]", out);
    else
    {
        fputc('[', out);
        for (const Node *n = list->head; n != NULL; n = n->next)
        {
            fputs(n == list->head ? "\n" : ",\n", out);
            write_indent(out, level + 1);
            write_node(out, n, level + 1);
        }
        write_close(out, level, ']');
    }
}

static void write_error(FILE *out, const Function *f, int level)
{
    fputc('{', out);
    write_key(out, level + 1, "line", 1);
    fprintf(out, "%d", f->error_line);
    write_key(out, level + 1, "message", 0);
    json_write_string(out, f->error_message);
    write_close(out, level, '}');
}

static void write_function(FILE *out, const Function *f, int level)
{
    int inner = level + 1;

    fputc('{', out);
    write_key(out, inner, "name", 1);
    json_write_string(out, f->name);
    write_key(out, inner, "signature", 0);
    json_write_string(out, f->signature);
    write_key(out, inner, "line", 0);
    fprintf(out, "%d", f->line);

    if (f->status == FUNC_OK)
    {
        write_key(out, inner, "end_line", 0);
        fprintf(out, "%d", f->end_line);
        write_key(out, inner, "status", 0);
        json_write_string(out, "ok");
        write_key(out, inner, "return", 0);
        json_write_string(out, f->return_expr);
        if (f->return_line != 0)
        {
            write_key(out, inner, "return_line", 0);
            fprintf(out, "%d", f->return_line);
        }
        if (f->start_label != NULL)
        {
            write_key(out, inner, "start_label", 0);
            json_write_string(out, f->start_label);
        }
        if (f->return_label != NULL)
        {
            write_key(out, inner, "return_label", 0);
            json_write_string(out, f->return_label);
        }
        write_key(out, inner, "body", 0);
        write_list(out, &f->body, inner);
    }
    else
    {
        write_key(out, inner, "status", 0);
        json_write_string(out, "error");
        write_key(out, inner, "error", 0);
        write_error(out, f, inner);
    }
    write_close(out, level, '}');
}

int json_write_program(FILE *out, const Program *program)
{
    fputc('{', out);
    write_key(out, 1, "format", 1);
    json_write_string(out, JSON_FORMAT_NAME);
    write_key(out, 1, "version", 0);
    fprintf(out, "%d", JSON_FORMAT_VERSION);
    write_key(out, 1, "source", 0);
    json_write_string(out, program->source_name);
    write_key(out, 1, "functions", 0);

    if (program->head == NULL)
        fputs("[]", out);
    else
    {
        fputc('[', out);
        for (const Function *f = program->head; f != NULL; f = f->next)
        {
            fputs(f == program->head ? "\n" : ",\n", out);
            write_indent(out, 2);
            write_function(out, f, 2);
        }
        write_close(out, 1, ']');
    }
    fputs("\n}\n", out);
    return ferror(out) ? -1 : 0;
}
