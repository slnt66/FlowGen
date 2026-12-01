#ifndef MODEL_H
#define MODEL_H

/*
    хранение блок-схемы в памяти: олс функций -> дерево узлов(блоков)
*/

#include <stddef.h>

typedef enum
{
    NODE_PROCESS, 
    NODE_DECL,   //обьявление
    NODE_CALL,   //вызов функций
    NODE_IO,     // ввод/вывод
    NODE_IF,     // условный оператор
    NODE_WHILE, 
    NODE_FOR
} NodeKind;

typedef struct Node Node;

typedef struct
{
    char *var;
    char *from;
    char *to;
    char *step;
} ForRange;

typedef struct
{
    Node  *head;
    Node  *tail;
    size_t count;
} NodeList;

struct Node
{
    NodeKind kind;
    int      line;      // диапазон
    int      end_line;  // контента блока
    char    *label;     // для labeler (перевода в псевдокод)
    Node    *next;  

    // поле в зависимсти от kind
    union
    {
        struct { char *text; }           simple;     // PROCESS, DECL, CALL, IO
        struct { 
                 char *cond; 
                 NodeList then_branch; 
                 NodeList else_branch; 
               }                         if_node;
        struct { 
                 char *cond; 
                 NodeList body; 
               }                         while_node;
        struct { 
                 char *init;
                 char *cond; 
                 char *step; 
                 ForRange range; 
                 NodeList body; 
               }                          for_node;
    } as;
};

Node *node_new_simple(NodeKind kind, int line, const char *text);
Node *node_new_if   (int line, const char *cond);
Node *node_new_while(int line, const char *cond);
Node *node_new_for  (int line, const char *init, const char *cond, const char *step);

void node_list_init  (NodeList *list);
void node_list_append(NodeList *list, Node *node);  
void node_list_free  (NodeList *list);              
void node_free       (Node *node);            

int  node_set_label    (Node *node, const char *label);
int  node_set_for_range(Node *node, const ForRange *range);  
void for_range_clear   (ForRange *range);                   

typedef enum { FUNC_OK, FUNC_ERROR } FuncStatus;

typedef struct Function
{
    char      *name;
    char      *signature;
    char      *start_label;    // нейтральная запись имени и параметров; NULL - нет
    int        line;           // строка входа
    FuncStatus status;         // ошибки при генерации
    char      *return_expr;    // текст выражения после return; NULL, если выражения нет
    char      *return_label;   // нейтральная подпись возврата; NULL — нет подписи
    int        return_line;    // 0 - return нет
    int        end_line;       // строка '}' функции; 0 - при FUNC_ERROR
    NodeList   body;           // пуст при FUNC_ERROR
    int        error_line;     // только при FUNC_ERROR
    char      *error_message;  // только при FUNC_ERROR
    struct Function *next;
} Function;

typedef struct
{
    char     *source_name;
    Function *head, 
             *tail;
    size_t    count;
} Program;

Function *function_new(const char *name, const char *signature, int line);
int  function_set_start_label(Function *f, const char *label);        
int  function_set_return(Function *f, const char *expr);
int  function_set_return_label(Function *f, const char *label);       
int  function_set_error (Function *f, int line, const char *message);  
void function_free(Function *f);                                      

Program *program_new(const char *source_name);
void program_add_function(Program *p, Function *f);  
void program_free(Program *p);                    

#endif
