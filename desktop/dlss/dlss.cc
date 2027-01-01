// DLSS для гри в exe. Гра малює через WebGL, який на Windows працює поверх Direct3D 11.
// Модуль живе в тому самому процесі (--in-process-gpu) і стежить за викликами Draw:
// гра подає знак малюванням із неможливою кількістю вершин, а останнє з них замінюємо на DLSS.
// Якщо DLSS не спрацював, виконується звичайне малювання, тож картинка є завжди.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <d3d11.h>
#include <dxgi.h>
#include <stdio.h>
#include <stdint.h>
#include <string>
#include "MinHook.h"
#ifndef FAKE
#include "nvsdk_ngx.h"
#include "nvsdk_ngx_helpers.h"
#endif

// Числа з src/render/dlss.js. Кількість вершин = 3 · (MARK + вид · 65536 + значення).
enum { MARK = 1 << 26, JX = 0, JY = 1, HOW = 2, GO = 3, KINDS = 4 };

static const char PROJECT[] = "5f0c7d3e-94b1-4a86-8e0d-2b7a61c9d4f8"; // лише для цієї гри

typedef void(STDMETHODCALLTYPE *DrawFn)(ID3D11DeviceContext *, UINT, UINT);
typedef HRESULT(WINAPI *CreateFn)(IDXGIAdapter *, D3D_DRIVER_TYPE, HMODULE, UINT, const D3D_FEATURE_LEVEL *, UINT, UINT, ID3D11Device **, D3D_FEATURE_LEVEL *, ID3D11DeviceContext **);

struct State {
  const char *step = "start"; // що робили останнім
  unsigned code = 0;          // і чим це скінчилося
  int devices = 0, frames = 0, bad = 0, driver = 0;
  UINT iw = 0, ih = 0, ow = 0, oh = 0;
  bool live = false;
  char card[128] = "";
};

static State S;
static CRITICAL_SECTION lock;
static std::wstring home, logs;
static CreateFn realCreate = nullptr;

// Таблиця функцій контексту може змінитися, коли ввімкнено захист від кількох потоків, тому гачків буває два.
static struct { void *at; DrawFn real; } hooks[4];
static int nHooks = 0;
static ID3D11DeviceContext *seen[8];
static int nSeen = 0;

/* DLSS */

static float jx = 0, jy = 0;
static UINT how = 0;
static ID3D11Device *device = nullptr;
static ID3D11Texture2D *result = nullptr;
static UINT quality = 99, failedFor = 0;

static void note(const char *step, unsigned code) {
  S.step = step;
  S.code = code;
}

static void freeResult() {
  if (result) result->Release();
  result = nullptr;
}

#ifndef FAKE
static NVSDK_NGX_Parameter *params = nullptr;
static NVSDK_NGX_Handle *feature = nullptr;
static int ngx = 0; // 0 — ще не пробували, 1 — працює, −1 — не вийшло

static bool init() {
  if (ngx) return ngx > 0;
  ngx = -1;
  const wchar_t *paths[] = {home.c_str()};
  NVSDK_NGX_FeatureCommonInfo info = {};
  info.PathListInfo.Path = paths;
  info.PathListInfo.Length = 1;
  NVSDK_NGX_Result r = NVSDK_NGX_D3D11_Init_with_ProjectID(PROJECT, NVSDK_NGX_ENGINE_TYPE_CUSTOM, "1.0", logs.c_str(), device, &info);
  note("init", r);
  if (NVSDK_NGX_FAILED(r)) return false;
  r = NVSDK_NGX_D3D11_GetCapabilityParameters(&params);
  note("params", r);
  if (NVSDK_NGX_FAILED(r)) return false;
  int old = 0, can = 0;
  unsigned major = 0;
  if (!NVSDK_NGX_FAILED(NVSDK_NGX_Parameter_GetI(params, NVSDK_NGX_Parameter_SuperSampling_NeedsUpdatedDriver, &old)) && old) {
    NVSDK_NGX_Parameter_GetUI(params, NVSDK_NGX_Parameter_SuperSampling_MinDriverVersionMajor, &major);
    S.driver = major ? major : 1;
    note("driver", major);
    return false;
  }
  r = NVSDK_NGX_Parameter_GetI(params, NVSDK_NGX_Parameter_SuperSampling_Available, &can);
  if (NVSDK_NGX_FAILED(r) || !can) {
    int why = 0;
    NVSDK_NGX_Parameter_GetI(params, NVSDK_NGX_Parameter_SuperSampling_FeatureInitResult, &why);
    note("available", why);
    return false;
  }
  ngx = 1;
  return true;
}

static bool create(ID3D11DeviceContext *c, UINT iw, UINT ih, UINT ow, UINT oh, UINT q) {
  if (feature && iw == S.iw && ih == S.ih && ow == S.ow && oh == S.oh && q == quality) return true;
  const UINT key = (iw * 31 + ih) * 31 * 31 + ow * 31 + oh + q * 7919;
  if (failedFor == key) return false; // з такими розмірами вже не вийшло
  if (feature) NVSDK_NGX_D3D11_ReleaseFeature(feature);
  feature = nullptr;
  // K — «перетворювач», який NVIDIA радить для більшості карток; на RTX 20 і 30 L і M помітно повільніші.
  for (const char *k : {NVSDK_NGX_Parameter_DLSS_Hint_Render_Preset_DLAA, NVSDK_NGX_Parameter_DLSS_Hint_Render_Preset_Quality, NVSDK_NGX_Parameter_DLSS_Hint_Render_Preset_Balanced, NVSDK_NGX_Parameter_DLSS_Hint_Render_Preset_Performance, NVSDK_NGX_Parameter_DLSS_Hint_Render_Preset_UltraPerformance})
    NVSDK_NGX_Parameter_SetUI(params, k, NVSDK_NGX_DLSS_Hint_Render_Preset_K);
  static const NVSDK_NGX_PerfQuality_Value Q[] = {NVSDK_NGX_PerfQuality_Value_DLAA, NVSDK_NGX_PerfQuality_Value_MaxQuality, NVSDK_NGX_PerfQuality_Value_Balanced, NVSDK_NGX_PerfQuality_Value_MaxPerf, NVSDK_NGX_PerfQuality_Value_UltraPerformance};
  NVSDK_NGX_DLSS_Create_Params p = {};
  p.Feature.InWidth = iw;
  p.Feature.InHeight = ih;
  p.Feature.InTargetWidth = ow;
  p.Feature.InTargetHeight = oh;
  p.Feature.InPerfQualityValue = Q[q < 5 ? q : 1];
  p.InFeatureCreateFlags = NVSDK_NGX_DLSS_Feature_Flags_MVLowRes | NVSDK_NGX_DLSS_Feature_Flags_AutoExposure;
  NVSDK_NGX_Result r = NGX_D3D11_CREATE_DLSS_EXT(c, &feature, params, &p);
  note("create", r);
  if (NVSDK_NGX_FAILED(r)) {
    feature = nullptr;
    failedFor = key;
    return false;
  }
  failedFor = 0;
  S.iw = iw;
  S.ih = ih;
  S.ow = ow;
  S.oh = oh;
  quality = q;
  how |= 1;
  return true;
}

static bool evaluate(ID3D11DeviceContext *c, ID3D11Resource *color, ID3D11Resource *depth, ID3D11Resource *moves) {
  NVSDK_NGX_D3D11_DLSS_Eval_Params e = {};
  e.Feature.pInColor = color;
  e.Feature.pInOutput = result;
  e.pInDepth = depth;
  e.pInMotionVectors = moves;
  e.InJitterOffsetX = jx;
  e.InJitterOffsetY = jy;
  e.InReset = how & 1;
  e.InRenderSubrectDimensions.Width = S.iw;
  e.InRenderSubrectDimensions.Height = S.ih;
  NVSDK_NGX_Result r = NGX_D3D11_EVALUATE_DLSS_EXT(c, feature, params, &e);
  note("frame", r);
  return !NVSDK_NGX_FAILED(r);
}
#else
#include "fake.h"
#endif

static void named() {
  IDXGIDevice *d = nullptr;
  IDXGIAdapter *a = nullptr;
  DXGI_ADAPTER_DESC x;
  if (SUCCEEDED(device->QueryInterface(__uuidof(IDXGIDevice), (void **)&d))) {
    if (SUCCEEDED(d->GetAdapter(&a))) {
      if (SUCCEEDED(a->GetDesc(&x))) WideCharToMultiByte(CP_UTF8, 0, x.Description, -1, S.card, sizeof S.card - 1, nullptr, nullptr);
      a->Release();
    }
    d->Release();
  }
}

// Знаходить картинку, глибину й рух серед прив'язаних текстур за їхнім форматом.
static bool upscale(ID3D11DeviceContext *c) {
  ID3D11ShaderResourceView *v[8] = {};
  ID3D11RenderTargetView *t = nullptr;
  ID3D11Resource *color = nullptr, *depth = nullptr, *moves = nullptr, *out = nullptr;
  D3D11_TEXTURE2D_DESC in = {}, od = {};
  bool ok = false;
  c->PSGetShaderResources(0, 8, v);
  c->OMGetRenderTargets(1, &t, nullptr);
  for (auto *x : v) {
    if (!x) continue;
    ID3D11Resource *r = nullptr;
    ID3D11Texture2D *q = nullptr;
    x->GetResource(&r);
    if (r && SUCCEEDED(r->QueryInterface(__uuidof(ID3D11Texture2D), (void **)&q))) {
      D3D11_TEXTURE2D_DESC d;
      D3D11_SHADER_RESOURCE_VIEW_DESC s;
      q->GetDesc(&d);
      x->GetDesc(&s);
      if (s.Format == DXGI_FORMAT_R32_FLOAT && !depth) (depth = r)->AddRef();
      else if (s.Format == DXGI_FORMAT_R16G16_FLOAT && !moves) (moves = r)->AddRef();
      else if (!color && (s.Format == DXGI_FORMAT_R8G8B8A8_UNORM || s.Format == DXGI_FORMAT_R16G16B16A16_FLOAT)) {
        (color = r)->AddRef();
        in = d;
      }
      q->Release();
    }
    if (r) r->Release();
  }
  if (t) {
    ID3D11Texture2D *q = nullptr;
    t->GetResource(&out);
    if (out && SUCCEEDED(out->QueryInterface(__uuidof(ID3D11Texture2D), (void **)&q))) {
      q->GetDesc(&od);
      q->Release();
    }
  }
  if (!color || !depth || !moves || !od.Width) note("textures", (color ? 1 : 0) | (depth ? 2 : 0) | (moves ? 4 : 0) | (od.Width ? 8 : 0));
  else {
    if (!device) {
      c->GetDevice(&device);
      named();
    }
    if (init() && create(c, in.Width, in.Height, od.Width, od.Height, how >> 1)) {
      D3D11_TEXTURE2D_DESC rd = {};
      if (result) result->GetDesc(&rd);
      if (rd.Width != od.Width || rd.Height != od.Height || rd.Format != od.Format) {
        freeResult();
        rd = {};
        rd.Width = od.Width;
        rd.Height = od.Height;
        rd.MipLevels = rd.ArraySize = rd.SampleDesc.Count = 1;
        rd.Format = od.Format;
        rd.BindFlags = D3D11_BIND_UNORDERED_ACCESS | D3D11_BIND_SHADER_RESOURCE;
        HRESULT h = device->CreateTexture2D(&rd, nullptr, &result);
        if (FAILED(h)) note("result", h);
      }
      if (result && evaluate(c, color, depth, moves)) {
        c->CopySubresourceRegion(out, 0, 0, 0, 0, result, 0, nullptr);
        ok = true;
      }
    }
  }
  for (auto *x : v)
    if (x) x->Release();
  for (auto *x : {color, depth, moves, out})
    if (x) x->Release();
  if (t) t->Release();
  return ok;
}

static void onDraw(int hook, ID3D11DeviceContext *c, UINT n, UINT from) {
  if (n < 3u * MARK || n >= 3u * (MARK + KINDS * 65536)) return hooks[hook].real(c, n, from);
  const UINT m = n / 3 - MARK, v = m & 65535;
  EnterCriticalSection(&lock);
  switch (m >> 16) {
  case JX: jx = v / 65535.f - 0.5f; break;
  case JY: jy = v / 65535.f - 0.5f; break;
  case HOW: how = v; break;
  case GO:
    S.live = upscale(c);
    if (S.live) S.frames++, S.bad = 0;
    else {
      S.bad++;
      hooks[hook].real(c, 3, 0);
    }
  }
  LeaveCriticalSection(&lock);
}

template <int I> static void STDMETHODCALLTYPE drawHook(ID3D11DeviceContext *c, UINT n, UINT from) { onDraw(I, c, n, from); }
static const DrawFn detours[4] = {drawHook<0>, drawHook<1>, drawHook<2>, drawHook<3>};

// Чіпляється до Draw усіх відомих контекстів. Повертає, скільки гачків стоїть.
static int arm() {
  EnterCriticalSection(&lock);
  for (int i = 0; i < nSeen; i++) {
    void *at = (*(void ***)seen[i])[13]; // ID3D11DeviceContext::Draw
    bool has = false;
    for (int k = 0; k < nHooks; k++) has |= hooks[k].at == at;
    if (has || nHooks == 4) continue;
    if (MH_CreateHook(at, (void *)detours[nHooks], (void **)&hooks[nHooks].real) != MH_OK) {
      note("hook", 1);
      continue;
    }
    hooks[nHooks].at = at;
    nHooks++;
    MH_STATUS s = MH_EnableHook(at);
    if (s != MH_OK) note("hook", s);
  }
  const int n = nHooks;
  LeaveCriticalSection(&lock);
  return n;
}

static HRESULT WINAPI createHook(IDXGIAdapter *a, D3D_DRIVER_TYPE t, HMODULE m, UINT f, const D3D_FEATURE_LEVEL *l, UINT n, UINT v, ID3D11Device **d, D3D_FEATURE_LEVEL *g, ID3D11DeviceContext **c) {
  HRESULT h = realCreate(a, t, m, f, l, n, v, d, g, c);
  if (SUCCEEDED(h) && d && *d) {
    EnterCriticalSection(&lock);
    S.devices++;
    if (nSeen < 8) (*d)->GetImmediateContext(&seen[nSeen++]); // посилання тримаємо, доки працює програма
    LeaveCriticalSection(&lock);
  }
  return h;
}

static int start() {
  MH_STATUS s = MH_Initialize();
  if (s != MH_OK && s != MH_ERROR_ALREADY_INITIALIZED) return note("hook", s), 0;
  LoadLibraryW(L"d3d11.dll");
  s = MH_CreateHookApi(L"d3d11.dll", "D3D11CreateDevice", (void *)createHook, (void **)&realCreate);
  if (s == MH_OK) s = MH_EnableHook(MH_ALL_HOOKS);
  note("hook", s);
  return s == MH_OK;
}

/* Зв'язок із Node. Функції беремо з самої програми, тож назва exe не має значення. */

typedef struct napi_env__ *napi_env;
typedef struct napi_value__ *napi_value;
typedef struct napi_callback_info__ *napi_callback_info;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);

template <class F> static F node(const char *name) { return (F)(void *)GetProcAddress(GetModuleHandleW(nullptr), name); }

static std::wstring text(napi_env e, napi_value v) {
  char16_t b[1024] = {};
  size_t n = 0;
  node<int (*)(napi_env, napi_value, char16_t *, size_t, size_t *)>("napi_get_value_string_utf16")(e, v, b, 1024, &n);
  return std::wstring((wchar_t *)b, n);
}

static napi_value number(napi_env e, int n) {
  napi_value r = nullptr;
  node<int (*)(napi_env, int32_t, napi_value *)>("napi_create_int32")(e, n, &r);
  return r;
}

// start(тека з nvngx_dlss.dll, тека для журналу): викликати до створення вікна.
static napi_value jsStart(napi_env e, napi_callback_info i) {
  size_t n = 2;
  napi_value a[2] = {};
  node<int (*)(napi_env, napi_callback_info, size_t *, napi_value *, napi_value *, void **)>("napi_get_cb_info")(e, i, &n, a, nullptr, nullptr);
  if (n > 1) home = text(e, a[0]), logs = text(e, a[1]);
  return number(e, start());
}

static napi_value jsArm(napi_env e, napi_callback_info) { return number(e, arm()); }

static napi_value jsState(napi_env e, napi_callback_info) {
  char b[512], card[128];
  EnterCriticalSection(&lock);
  State s = S;
  LeaveCriticalSection(&lock);
  int k = 0;
  for (char *p = s.card; *p && k < 120; p++)
    if (*p != '"' && *p != '\\' && (unsigned char)*p >= 32) card[k++] = *p;
  card[k] = 0;
  snprintf(b, sizeof b, "{\"live\":%s,\"step\":\"%s\",\"code\":%u,\"card\":\"%s\",\"driver\":%d,\"frames\":%d,\"bad\":%d,\"devices\":%d,\"hooks\":%d,\"from\":[%u,%u],\"to\":[%u,%u]}", s.live ? "true" : "false", s.step, s.code, card, s.driver, s.frames, s.bad, s.devices, nHooks, s.iw, s.ih, s.ow, s.oh);
  napi_value r = nullptr;
  node<int (*)(napi_env, const char *, size_t, napi_value *)>("napi_create_string_utf8")(e, b, (size_t)-1, &r);
  return r;
}

extern "C" __declspec(dllexport) int32_t node_api_module_get_api_version_v1() { return 8; }

extern "C" __declspec(dllexport) napi_value napi_register_module_v1(napi_env e, napi_value exports) {
  auto fn = node<int (*)(napi_env, const char *, size_t, napi_callback, void *, napi_value *)>("napi_create_function");
  auto set = node<int (*)(napi_env, napi_value, const char *, napi_value)>("napi_set_named_property");
  const struct { const char *name; napi_callback f; } all[] = {{"start", jsStart}, {"arm", jsArm}, {"state", jsState}};
  for (auto &x : all) {
    napi_value f = nullptr;
    fn(e, x.name, (size_t)-1, x.f, nullptr, &f);
    set(e, exports, x.name, f);
  }
  return exports;
}

#ifndef FAKE
extern "C" void glue_start();
#else
static void glue_start() {}
#endif

BOOL WINAPI DllMain(HINSTANCE me, DWORD why, LPVOID) {
  if (why == DLL_PROCESS_ATTACH) {
    glue_start();
    InitializeCriticalSection(&lock);
    DisableThreadLibraryCalls(me);
  }
  return TRUE;
}
