/* Нейтральные подписи: ввод/вывод, разные заголовки for, отказы перевода. */
#include <stdio.h>

void table(int n)
{
    int a, b;

    printf("Введите a и b: ");
    scanf("%d %d", &a, &b);
    for (int i = n; i >= 1; i--)
        printf("%d * %d = %d\n", i, a, i * a);
    for (int k = 0; k < 10; k += 2)
        b *= k + 1;
    for (int j = 1; j < n && b > 0; j++)
        b /= 2;
    if (!(a == b) || a % 3 != 0)
        puts("разные");
    b <<= 1;
    return;
}

int count_chars(FILE *f)
{
    int count = 0;
    int c = fgetc(f);

    while (c != EOF)
    {
        count++;
        c = fgetc(f);
    }
    fprintf(f, "Всего: %d\n", count);
    return count >= 0 && count <= 100;
}
