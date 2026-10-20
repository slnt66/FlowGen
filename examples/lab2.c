
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_LEN 256

void matrix_clean(int**matrix, char rows){
    if (matrix != NULL){
        for (size_t row_iter = 0; row_iter < rows; row_iter++) {
            free(matrix[row_iter]);
        }
    }
}
void matrix_output(int** matrix, char rows, char cols){
    for (size_t row_iter = 0; row_iter < rows; row_iter++) {
        for (size_t col_iter = 0; col_iter < cols; col_iter++) {
            printf("%d\t", matrix[row_iter][col_iter]);
        }
        printf("\n");
    }
}
void matrix_multiply(int** matrix_t, int** matrix, char rows, char cols, char* res){ 
    int** result = malloc(rows * sizeof(int*));
    *res = result == NULL;
    if (!*res){
        for (size_t count = 0; count < rows; count++){
            result[count] = malloc(rows * sizeof(int));
            *res = result[count] == NULL;
            size_t row_iter = 0,
                   col_iter = 0;

            while (row_iter < rows && !*res){
                int sum = 0;
                col_iter = 0;
                while (col_iter < cols && !*res){
                    sum += matrix[count][col_iter] * matrix_t[col_iter][row_iter];
                    col_iter++;
                }
                result[count][row_iter] = sum;
                row_iter++;
            }
        }
        printf("result:\n");
        matrix_output(result, rows, rows);
    }
    matrix_clean(result, rows);
    free(result);
}
void martix_reverb(int** matrix, char rows, char cols, char *res){      
    int **matrix_t= malloc(cols * sizeof(int*)); //память под указатели
    *res = matrix_t == NULL;

    size_t row_iter = 0,
           col_iter = 0;

    if (!*res){
        while(row_iter<cols && !*res){
            matrix_t[row_iter]= malloc(rows * sizeof(int)); 
            *res = matrix_t[row_iter] == NULL;
            if (!*res){
                col_iter = 0;
                while(col_iter < rows && !*res){
                    matrix_t[row_iter][col_iter] = matrix[col_iter][row_iter];
                    col_iter++;
                }
            } 
            row_iter++;
        }
    }
    if (!*res){
        printf("transponent matrix:\n");
        matrix_output(matrix_t, cols, rows);
        matrix_multiply(matrix_t, matrix, rows, cols, res);
    }            

    matrix_clean(matrix_t, cols);
    free(matrix_t);
}
void matrix_input(int*** matrix, char* rows, char* cols, char *res){
    char flag = 0;
    char buffer[MAX_LEN];
    char* token;
    const char *delimiters = " ,;";

    *matrix = malloc(sizeof(int*));
    *res = *matrix == NULL;
    (*matrix)[0] = NULL;
    printf("Enter the stroke of numbers (\\ - end)\n");
    fgets(buffer, sizeof(buffer), stdin); 
    token = strtok(buffer, delimiters); 

    while (token != NULL && !*res){
        (*matrix)[0] = realloc((*matrix)[0], (*cols + 1) * sizeof(int));
        *res = (*matrix)[0]==NULL;
        if(!*res){
            (*matrix)[0][*cols] = atoi(token);
            token = strtok(NULL, delimiters);
            (*cols)++;
        }
    }

    *rows = 1;

    while(!flag){
        printf("Enter the stroke of numbers (\\ - end)\n");
        fgets(buffer, sizeof(buffer), stdin);

        flag = (buffer[0] == '\\');

        if (!flag && !*res){
            (*rows)++;
            *matrix = realloc(*matrix, (*rows) * sizeof(int*)); //память под новый указатель
            (*matrix)[*rows-1] = malloc((*cols) * sizeof(int));//память под новую строку
            *res = *matrix == NULL || (*matrix)[*rows-1] == NULL;
            if (!*res){
                token = strtok(buffer, delimiters);
                for (size_t count = 0; count<(*cols); count++){
                    (*matrix)[*rows-1][count] = token != NULL 
                            ? atoi(token)
                            :0;
                    token = strtok(NULL, delimiters); 
                }
            }
        }
    }
    if (!*res){
        printf("matrix:\n");
        matrix_output(*matrix, *rows, *cols);
        martix_reverb(*matrix, *rows, *cols, res);
    }

    matrix_clean(*matrix, *rows);
    free(*matrix);
}
int main(){
    int** matrix;
    char rows = 0,
         cols = 0,
         res;
    
    matrix_input(&matrix, &rows, &cols, &res);
    if (res == 1) printf("Memory error");
}