// Лише для перевірки без RTX: записує вхідні картинки у файли й збільшує кадр найближчою точкою, зсунувши кольори.
static bool init() { note("init", 1); return true; }
static bool create(ID3D11DeviceContext *, UINT iw, UINT ih, UINT ow, UINT oh, UINT q) { if (iw==S.iw&&ih==S.ih&&ow==S.ow&&oh==S.oh&&q==quality) return true; S.iw=iw;S.ih=ih;S.ow=ow;S.oh=oh;quality=q; how|=1; note("create",1); return true; }
static ID3D11Texture2D *copyOf(ID3D11DeviceContext *c, ID3D11Resource *r, D3D11_TEXTURE2D_DESC &d) { ID3D11Texture2D *t=(ID3D11Texture2D*)r,*s=0; t->GetDesc(&d); D3D11_TEXTURE2D_DESC x=d; x.MipLevels=x.ArraySize=1; x.Usage=D3D11_USAGE_STAGING; x.BindFlags=0; x.MiscFlags=0; x.CPUAccessFlags=D3D11_CPU_ACCESS_READ; device->CreateTexture2D(&x,0,&s); c->CopySubresourceRegion(s,0,0,0,0,r,0,0); return s; }
static bool evaluate(ID3D11DeviceContext *c, ID3D11Resource *color, ID3D11Resource *depth, ID3D11Resource *moves) {
  static int n = 0; n++;
  ID3D11Resource *all[] = {color, depth, moves}; const int bpp[] = {4, 4, 4};
  const bool dump = n > 4 && n < 60; FILE *f = 0;
  if (dump) { wchar_t p[600]; swprintf(p, 600, L"%ls\\f%02d.bin", logs.c_str(), n); f = _wfopen(p, L"wb"); if (f) { UINT h[8] = {S.iw,S.ih,S.ow,S.oh,how,(UINT)n,0,0}; memcpy(h+6,&jx,4); memcpy(h+7,&jy,4); fwrite(h,4,8,f);} }
  for (int k = 0; k < 3; k++) { if (k && !f) break; D3D11_TEXTURE2D_DESC d; ID3D11Texture2D *s = copyOf(c, all[k], d); D3D11_MAPPED_SUBRESOURCE m; if (FAILED(c->Map(s,0,D3D11_MAP_READ,0,&m))) { note("map",k); return false; }
    if (f) { UINT h[2]={(UINT)d.Format,d.Width}; fwrite(h,4,2,f); int b = d.Format==DXGI_FORMAT_R16G16B16A16_FLOAT?8:bpp[k]; for (UINT y=0;y<d.Height;y++) fwrite((char*)m.pData+y*m.RowPitch,b,d.Width,f); }
    if (!k && d.Format==DXGI_FORMAT_R8G8B8A8_UNORM) { UINT *o=(UINT*)malloc(S.ow*S.oh*4); for (UINT y=0;y<S.oh;y++) for (UINT x=0;x<S.ow;x++) { UINT v=((UINT*)((char*)m.pData+(y*S.ih/S.oh)*m.RowPitch))[x*S.iw/S.ow]; o[y*S.ow+x]=(v&0xff00ff00)|((v&255)<<16)|((v>>16)&255); } c->UpdateSubresource(result,0,0,o,S.ow*4,0); free(o); }
    c->Unmap(s,0); s->Release(); }
  if (f) fclose(f); note("frame", 1); return true; }
