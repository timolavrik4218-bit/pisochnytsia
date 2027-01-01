/* Бібліотеку NGX зібрано компілятором Microsoft, а модуль — MinGW. Тут дрібниці, яких тому бракує. */
#include <stdlib.h>
#include <stdint.h>
#include <windows.h>

/* Друге ім'я для функції: у Microsoft воно має знаки, яких C не дозволяє. */
#define ALSO(msvc, mine) __asm__(".globl \"" msvc "\"\n.set \"" msvc "\", " #mine "\n")

__asm__(".data\n.globl \"??_7type_info@@6B@\"\n.balign 16\n\"??_7type_info@@6B@\":\n.space 32\n.text\n");

void *op_new(size_t n) {
  void *p = malloc(n ? n : 1);
  if (!p) abort();
  return p;
}
void op_del(void *p) { free(p); }
void fail(const char *s) { abort(); }
const char *noname(int c) { return 0; }

ALSO("??2@YAPEAX_K@Z", op_new);
ALSO("??3@YAXPEAX@Z", op_del);
ALSO("?_Xout_of_range@std@@YAXPEBD@Z", fail);
ALSO("?_Xlength_error@std@@YAXPEBD@Z", fail);
ALSO("?_Xbad_alloc@std@@YAXXZ", fail);
ALSO("?_Winerror_map@std@@YAPEBDH@Z", noname);
ALSO("?_Syserror_map@std@@YAPEBDH@Z", noname);

/* Захист стека. Перевірка не має чіпати жодного регістра, тому вона мовою асемблера. */
__asm__(
  ".data\n.globl _fltused\n.balign 4\n_fltused:\n.long 0x9875\n"
  ".globl __security_cookie\n.balign 8\n__security_cookie:\n.quad 0x2B992DDFA232\n"
  ".text\n.globl __security_check_cookie\n__security_check_cookie:\n"
  "cmpq __security_cookie(%rip), %rcx\njne 1f\nret\n1: ud2\n");
extern uint64_t __security_cookie;
void glue_start(void) {
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  __security_cookie = ((uint64_t)t.QuadPart * 0x9E3779B97F4A7C15ull ^ GetCurrentProcessId()) >> 16 | 1;
}

/* Розкручування стека під час винятків: те саме, що робить середовище Microsoft. */
EXCEPTION_DISPOSITION guard(PEXCEPTION_RECORD r, void *f, PCONTEXT c, void *d) { return ExceptionContinueSearch; }
ALSO("__GSHandlerCheck", guard);

/* Обробник винятків C++ є в msvcrt.dll — вона входить до самої Windows. */
typedef EXCEPTION_DISPOSITION (*Handler)(PEXCEPTION_RECORD, void *, PCONTEXT, void *);
EXCEPTION_DISPOSITION __CxxFrameHandler3(PEXCEPTION_RECORD r, void *f, PCONTEXT c, void *d) {
  static Handler h;
  if (!h) h = (Handler)(void *)GetProcAddress(GetModuleHandleW(L"msvcrt.dll"), "__CxxFrameHandler3");
  return h ? h(r, f, c, d) : ExceptionContinueSearch;
}
ALSO("__GSHandlerCheck_EH", __CxxFrameHandler3);
