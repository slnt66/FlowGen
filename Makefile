# Сборка прототипа. Один Makefile для Windows (MSYS2 MINGW64) и Linux.

CC      = gcc
AR      = ar
CFLAGS  = -std=c11 -Wall -Wextra -pedantic -O2
LDFLAGS =

# Под Windows исполняемому файлу нужен суффикс .exe
ifeq ($(OS),Windows_NT)
  EXE := .exe
else
  EXE :=
endif

SRC_DIR   = core/src
BUILD     = build
OBJ_DIR   = $(BUILD)/obj

# Все модули ядра, кроме main, собираются в библиотеку libflowcore.a
LIB_SRCS  = $(filter-out $(SRC_DIR)/main.c,$(wildcard $(SRC_DIR)/*.c))
LIB_OBJS  = $(patsubst $(SRC_DIR)/%.c,$(OBJ_DIR)/%.o,$(LIB_SRCS))
MAIN_OBJ  = $(OBJ_DIR)/main.o
LIB       = $(BUILD)/libflowcore.a
BIN       = $(BUILD)/flowgen$(EXE)

.PHONY: all test release clean

all: $(BIN)

$(BIN): $(MAIN_OBJ) $(LIB)
	$(CC) $(LDFLAGS) -o $@ $(MAIN_OBJ) $(LIB)

$(LIB): $(LIB_OBJS)
	$(AR) rcs $@ $^

# -MMD -MP: make запоминает, какие .h использует каждый .c,
# и после правки заголовка пересобирает только нужные файлы
$(OBJ_DIR)/%.o: $(SRC_DIR)/%.c | $(OBJ_DIR)
	$(CC) $(CFLAGS) -MMD -MP -c $< -o $@

$(OBJ_DIR):
	mkdir -p $@

test:
	@echo "в прототипе модульных тестов нет: проверка ручная, запуском flowgen"

# Статическая сборка: exe не зависит от DLL MinGW
release:
	$(MAKE) clean
	$(MAKE) LDFLAGS=-static

clean:
	rm -rf $(BUILD)

-include $(LIB_OBJS:.o=.d) $(MAIN_OBJ:.o=.d)
