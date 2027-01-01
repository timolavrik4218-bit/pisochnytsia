// Міст між грою й рушієм PhysX від NVIDIA. Гра й далі тримає предмети в об'єктах cannon,
// а тут вони мають двійників у PhysX: він шукає зіткнення, рахує тертя, з'єднання й рух.
// Обмін іде через спільну пам'ять: щокроку гра записує стан тіл у S, а забирає звідти новий.
#include <new>
#include "PxPhysics.h"
#include "PxScene.h"
#include "PxSceneDesc.h"
#include "PxRigidDynamic.h"
#include "PxRigidStatic.h"
#include "PxMaterial.h"
#include "PxShape.h"
#include "PxContactModifyCallback.h"
#include "PxSimulationEventCallback.h"
#include "common/PxTolerancesScale.h"
#include "cooking/PxCooking.h"
#include "foundation/PxFoundation.h"
#include "foundation/PxPhysicsVersion.h"
#include "foundation/PxAllocatorCallback.h"
#include "foundation/PxErrorCallback.h"
#include "geometry/PxBoxGeometry.h"
#include "geometry/PxConvexMesh.h"
#include "geometry/PxConvexMeshGeometry.h"
#include "geometry/PxCustomGeometry.h"
#include "geometry/PxPlaneGeometry.h"
#include "geometry/PxSphereGeometry.h"
#include "geomutils/PxContactBuffer.h"
#include "extensions/PxConstraintExt.h"
#include "extensions/PxDistanceJoint.h"
#include "extensions/PxFixedJoint.h"
#include "extensions/PxRevoluteJoint.h"
#include "extensions/PxSphericalJoint.h"
#include "task/PxCpuDispatcher.h"
#include "task/PxTask.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

using namespace physx;

#define API extern "C" __attribute__((used, visibility("default")))

/* Спільна пам'ять */

static const int MAX = 8192,   // тіл
  ONE = 24,                    // чисел на тіло
  HITS = 4096,                 // зіткнень за крок
  HIT = 12,                    // чисел на зіткнення
  BITS = 1024,                 // уламків
  KINDS = 64;                  // матеріалів

// 0–2 місце, 3–6 поворот, 7–9 швидкість, 10–12 обертання, 13–15 сила, 16–18 момент,
// 19 і 20 гальмування, 21 сніг під тілом, 22 сон (2 — спить)
static float S[MAX * ONE];
static float H[HITS * HIT]; // номери двох тіл, скільки точок торкнулося, якщо це початок дотику, нахил, місце, швидкість удару, номери форм
static float X[4096];       // усе інше: вершини, з'єднання, рельєф
static float T[KINDS * KINDS * 2]; // тертя й пружність кожної пари матеріалів
static float B[BITS * 16];  // матриці уламків, роди підряд
static int hits = 0;

/* Тіла */

enum { STATIC_ = 0, DYNAMIC_ = 1, KINEMATIC_ = 2 };
enum { QUIET = 1, AWAKE = 2, DOOR = 4 }; // не штовхає; ніколи не спить; зараз у порталі

struct Body {
  PxRigidActor* a;
  PxRigidDynamic* d; // той самий двійник, якщо він уміє рухатися
  float was[ONE];
  PxU32 group, mask;
  int mat, flags, type;
  float slim; // найменша половина розміру: за нею видно, чи тіло летить надто швидко
  bool fast;
};

static int top = 0; // далі зайнятих місць немає

static Body bodies[MAX];

static PxFoundation* F = nullptr;
static PxPhysics* P = nullptr;
static PxScene* W = nullptr;
static PxMaterial* M = nullptr;

struct Heap : PxAllocatorCallback {
  void* allocate(size_t n, const char*, const char*, int) override { return aligned_alloc(16, (n + 15) & ~size_t(15)); }
  void deallocate(void* p) override { free(p); }
};

struct Errors : PxErrorCallback {
  int n = 0;
  char last[256];
  void reportError(PxErrorCode::Enum, const char* s, const char*, int) override { n++; strncpy(last, s, 255); }
};

// Один потік: завдання виконуємо одразу.
struct Now : PxCpuDispatcher {
  void submitTask(PxBaseTask& t) override { t.run(); t.release(); }
  PxU32 getWorkerCount() const override { return 0; }
};

static Heap heap;
static Errors errors;
static Now now;

static inline PxVec3 v3(const float* p) { return PxVec3(p[0], p[1], p[2]); }
static inline PxQuat q4(const float* p) {
  PxQuat q(p[0], p[1], p[2], p[3]);
  const float m = q.magnitudeSquared();
  return m > 1e-12f && m < 1e12f ? q * (1.0f / sqrtf(m)) : PxQuat(PxIdentity);
}
static inline bool ok(const float* p, int n) { for (int i = 0; i < n; i++) if (!(fabsf(p[i]) < 1e9f)) return false; return true; }

/* Земля: та сама формула пагорбів, що й у грі (world/terrain.js) */

struct Land {
  float fx, fz, fr, fR, rx, rz, rr, rR, base;
  int n;
  float w[32 * 4];
} L;

static float land(float x, float z, float& sx, float& sz) {
  sx = sz = 0;
  const float ax = x - L.fx, az = z - L.fz, a = sqrtf(ax * ax + az * az);
  if (a <= L.fr) return 0;
  const float bx = x - L.rx, bz = z > 0 ? z : z < L.rz ? z - L.rz : 0, b = sqrtf(bx * bx + bz * bz);
  if (b <= L.rr) return 0;
  const float s = fminf(1, (a - L.fr) / (L.fR - L.fr)), t = fminf(1, (b - L.rr) / (L.rR - L.rr)),
    m = s * s * (3 - 2 * s), n = t * t * (3 - 2 * t),
    dm = (6 * s * (1 - s)) / (L.fR - L.fr) / a, dn = (6 * t * (1 - t)) / (L.rR - L.rr) / b;
  float h = L.base, hx = 0, hz = 0;
  for (int i = 0; i < L.n; i++) {
    const float* k = L.w + i * 4;
    const float q = k[0] * x + k[1] * z + k[2], c = cosf(q) * k[3];
    h += sinf(q) * k[3];
    hx += c * k[0];
    hz += c * k[1];
  }
  sx = hx * m * n + h * (dm * ax * n + dn * bx * m);
  sz = hz * m * n + h * (dm * az * n + dn * bz * m);
  return h * m * n;
}

// Сніг піднімає декого над землею. Тіло впізнаємо за адресою його форми: більше про нього тут нічого не відомо.
static struct { const PxGeometry* g; float y; } rides[512];
static int nrides = 0;

struct Soil : PxCustomGeometry::Callbacks {
  PxCustomGeometry::Type getCustomType() const override { static PxCustomGeometry::Type t; return t; }
  PxBounds3 getLocalBounds(const PxGeometry&) const override { return PxBounds3(PxVec3(-2e4f, -400, -2e4f), PxVec3(2e4f, L.base * 2 + 3, 2e4f)); }
  // Кожну вершину перевіряємо окремо, тож довгі предмети лягають на вигин схилу.
  static void touch(const PxVec3& p, float r, float lift, float most, PxContactBuffer& out) {
    float sx, sz;
    const float y = land(p.x, p.z, sx, sz) + lift;
    const PxVec3 n = PxVec3(-sx, 1, -sz).getNormalized();
    const float d = (p.y - y) * n.y - r;
    if (d < most) out.contact(p - n * (r + d * 0.5f), -n, d);
  }
  bool generateContacts(const PxGeometry&, const PxGeometry& g, const PxTransform&, const PxTransform& at, const PxReal most, const PxReal, const PxReal, PxContactBuffer& out) const override {
    const int from = out.count;
    float up = 0;
    for (int i = 0; i < nrides; i++) if (rides[i].g == &g) { up = rides[i].y; break; }
    if (g.getType() == PxGeometryType::eSPHERE) touch(at.p, static_cast<const PxSphereGeometry&>(g).radius, up, most, out);
    else if (g.getType() == PxGeometryType::eBOX) {
      const PxVec3 h = static_cast<const PxBoxGeometry&>(g).halfExtents;
      if (at.p.y - h.magnitude() > L.base * 2 + 4 + up) return false;
      for (int i = 0; i < 8; i++) touch(at.transform(PxVec3(i & 1 ? h.x : -h.x, i & 2 ? h.y : -h.y, i & 4 ? h.z : -h.z)), 0, up, most, out);
    } else if (g.getType() == PxGeometryType::eCONVEXMESH) {
      const PxConvexMesh* m = static_cast<const PxConvexMeshGeometry&>(g).convexMesh;
      const PxVec3* v = m->getVertices();
      for (PxU32 i = 0; i < m->getNbVertices() && out.count < 48; i++) touch(at.transform(v[i]), 0, up, most, out);
    }
    return int(out.count) > from;
  }
  PxU32 raycast(const PxVec3&, const PxVec3&, const PxGeometry&, const PxTransform&, PxReal, PxHitFlags, PxU32, PxGeomRaycastHit*, PxU32, PxRaycastThreadContext*) const override { return 0; }
  bool overlap(const PxGeometry&, const PxTransform&, const PxGeometry&, const PxTransform&, PxOverlapThreadContext*) const override { return false; }
  bool sweep(const PxVec3&, const PxReal, const PxGeometry&, const PxTransform&, const PxGeometry&, const PxTransform&, PxGeomSweepHit&, PxHitFlags, const PxReal, PxSweepThreadContext*) const override { return false; }
  void visualize(const PxGeometry&, PxRenderOutput&, const PxTransform&, const PxBounds3&) const override {}
  void computeMassProperties(const PxGeometry&, PxMassProperties&) const override {}
  bool usePersistentContactManifold(const PxGeometry&, PxReal&) const override { return false; }
};

static Soil soil;

/* Хто з ким стикається */

// Слова фільтра: 0 — група, 1 — маска, 2 — матеріал, 3 — позначки тіла й номер (для уламків номер MAX).
static const PxU32 BIT = 1u << 31;

static PxFilterFlags sift(PxFilterObjectAttributes, PxFilterData a, PxFilterObjectAttributes, PxFilterData b, PxPairFlags& f, const void*, PxU32) {
  if (!(a.word0 & b.word1) || !(b.word0 & a.word1)) return PxFilterFlag::eKILL;
  f = PxPairFlag::eDETECT_DISCRETE_CONTACT;
  if ((a.word3 | b.word3) & BIT) {
    if (((a.word3 | b.word3) & QUIET) || (a.word3 & b.word3 & BIT)) return PxFilterFlag::eKILL; // уламки одне одного не чіпають
    f |= PxPairFlag::eSOLVE_CONTACT;
    return PxFilterFlag::eDEFAULT;
  }
  f |= PxPairFlag::eNOTIFY_TOUCH_FOUND | PxPairFlag::eNOTIFY_TOUCH_PERSISTS | PxPairFlag::eNOTIFY_CONTACT_POINTS;
  if (!((a.word3 | b.word3) & QUIET)) f |= PxPairFlag::eSOLVE_CONTACT;
  // Звичайні предмети одне з одним мають типове тертя, решті його виставляємо окремо.
  if (a.word2 || b.word2 || ((a.word3 | b.word3) & DOOR)) f |= PxPairFlag::eMODIFY_CONTACTS;
  return PxFilterFlag::eDEFAULT;
}

// Пари, які зараз проходять одне крізь одного: предмет у порталі й стіна, у якій той портал.
static PxU32 gaps[1024];
static int ngaps = 0;

static inline PxU32 pair(int i, int j) { return i < j ? PxU32(i) << 16 | PxU32(j) : PxU32(j) << 16 | PxU32(i); }

static inline int idOf(const PxActor* a) { return int(reinterpret_cast<size_t>(a->userData)) - 1; }

struct Tune : PxContactModifyCallback {
  void onContactModify(PxContactModifyPair* const q, PxU32 n) override {
    for (PxU32 k = 0; k < n; k++) {
      const int i = idOf(q[k].actor[0]), j = idOf(q[k].actor[1]);
      if (i < 0 || j < 0) continue;
      PxContactSet& c = q[k].contacts;
      if ((bodies[i].flags | bodies[j].flags) & DOOR) {
        const PxU32 key = pair(i, j);
        bool gone = false;
        for (int g = 0; g < ngaps && !gone; g++) gone = gaps[g] == key;
        if (gone) { for (PxU32 m = 0; m < c.size(); m++) c.ignore(m); continue; }
      }
      const float* t = T + (bodies[i].mat * KINDS + bodies[j].mat) * 2;
      for (PxU32 m = 0; m < c.size(); m++) {
        c.setStaticFriction(m, t[0]);
        c.setDynamicFriction(m, t[0]);
        c.setRestitution(m, t[1]);
      }
    }
  }
};

// Пари тіл, що торкалися на минулому кроці: за ними видно, чи це новий удар.
struct Pairs {
  static const int N = 16384;
  PxU32 key[N];
  int list[N], n = 0;
  void clear() { for (int i = 0; i < n; i++) key[list[i]] = 0; n = 0; }
  bool has(PxU32 k) const { for (PxU32 i = (k * 2654435761u) >> 18;; i = (i + 1) & (N - 1)) { if (key[i] == k) return true; if (!key[i]) return false; } }
  void add(PxU32 k) {
    if (n > N / 2) return;
    for (PxU32 i = (k * 2654435761u) >> 18;; i = (i + 1) & (N - 1)) { if (key[i] == k) return; if (!key[i]) { key[i] = k; list[n++] = i; return; } }
  }
};

static Pairs pairs[2];
static int side = 0;

struct Report : PxSimulationEventCallback {
  void onContact(const PxContactPairHeader& h, const PxContactPair* p, PxU32 n) override {
    if (h.flags & (PxContactPairHeaderFlag::eREMOVED_ACTOR_0 | PxContactPairHeaderFlag::eREMOVED_ACTOR_1)) return;
    const int i = idOf(h.actors[0]), j = idOf(h.actors[1]);
    if (i < 0 || j < 0) return;
    // Швидкості й місця до кроку: PhysX уміє розповісти про них і сам, але після швидкого зіткнення помиляється.
    const float *A = S + i * ONE, *B_ = S + j * ONE;
    const PxVec3 pa = v3(A), pb = v3(B_), va = v3(A + 7), wa = v3(A + 10), vb = v3(B_ + 7), wb = v3(B_ + 10);
    const PxU32 key = pair(i, j) + 1;
    PxContactPairPoint c[24];
    for (PxU32 k = 0; k < n; k++) {
      if (p[k].flags & (PxContactPairFlag::eREMOVED_SHAPE_0 | PxContactPairFlag::eREMOVED_SHAPE_1)) continue;
      const PxU32 m = p[k].extractContacts(c, 24);
      // Найглибша точка розповідає за всю пару форм.
      int best = -1, many = 0;
      float deep = 1e9f;
      for (PxU32 q = 0; q < m; q++) {
        const float push = c[q].impulse.magnitudeSquared();
        if (c[q].separation > 0.03f && push <= 0) continue; // ще не торкнулися
        many++;
        const float d = c[q].separation - (push > 0 ? 0.01f : 0);
        if (d < deep) { deep = d; best = q; }
      }
      if (best < 0) continue;
      const bool fresh = !pairs[1 - side].has(key) && !pairs[side].has(key);
      pairs[side].add(key);
      if (hits >= HITS) return;
      const PxVec3 N = -c[best].normal, at = c[best].position, rel = (va + wa.cross(at - pa)) - (vb + wb.cross(at - pb));
      float* o = H + hits++ * HIT;
      o[0] = float(i);
      o[1] = float(j);
      o[2] = fresh ? float(many) : 0.0f;
      o[3] = N.x; o[4] = N.y; o[5] = N.z;
      o[6] = at.x; o[7] = at.y; o[8] = at.z;
      o[9] = rel.dot(N);
      o[10] = float(reinterpret_cast<size_t>(p[k].shapes[0]->userData));
      o[11] = float(reinterpret_cast<size_t>(p[k].shapes[1]->userData));
    }
  }
  void onConstraintBreak(PxConstraintInfo*, PxU32) override {}
  void onWake(PxActor**, PxU32) override {}
  void onSleep(PxActor**, PxU32) override {}
  void onTrigger(PxTriggerPair*, PxU32) override {}
  void onAdvance(const PxRigidBody* const*, const PxTransform*, const PxU32) override {}
};

static Tune tune;
static Report report;

/* Початок */

API int px_start() {
  if (W) return 0;
  F = PxCreateFoundation(PX_PHYSICS_VERSION, heap, errors);
  if (!F) return 1;
  PxTolerancesScale scale;
  P = PxCreatePhysics(PX_PHYSICS_VERSION, *F, scale);
  if (!P) return 2;
  PxSceneDesc d(scale);
  d.gravity = PxVec3(0, -9.82f, 0);
  d.cpuDispatcher = &now;
  d.filterShader = sift;
  d.contactModifyCallback = &tune;
  d.simulationEventCallback = &report;
  d.solverType = PxSolverType::eTGS;
  d.bounceThresholdVelocity = 0.6f;
  d.broadPhaseType = PxBroadPhaseType::eABP;
  d.flags |= PxSceneFlag::eENABLE_PCM;
  W = P->createScene(d);
  if (!W) return 3;
  M = P->createMaterial(0.4f, 0.4f, 0.15f);
  W->setDominanceGroupPair(0, 1, PxDominanceGroupPair(0, 1)); // уламки нікого не штовхають
  return 0;
}

API float* px_memory(int k) { return k == 0 ? S : k == 1 ? H : k == 2 ? X : k == 3 ? T : B; }
API int px_errors() { return errors.n; }
API const char* px_error() { return errors.last; }

// X: fx fz fr fR rx rz rr rR base, далі хвилі по чотири числа.
API void px_land(int n) {
  L.fx = X[0]; L.fz = X[1]; L.fr = X[2]; L.fR = X[3]; L.rx = X[4]; L.rz = X[5]; L.rr = X[6]; L.rR = X[7]; L.base = X[8];
  L.n = n > 32 ? 32 : n;
  memcpy(L.w, X + 9, L.n * 16);
}
API float px_height(float x, float z) { float a, b; return land(x, z, a, b); }

// Звичайне тертя й пружність: їх має більшість пар.
API void px_usual() { M->setStaticFriction(T[0]); M->setDynamicFriction(T[0]); M->setRestitution(T[1]); }

/* Тіла */

// Найближчий крок перечитає з S усе: швидкість, гальмування, сон.
static void forget(Body& b) {
  memset(b.was + 7, 0xff, (ONE - 7) * 4);
  b.fast = false;
  if (b.d) b.d->setRigidBodyFlag(PxRigidBodyFlag::eENABLE_SPECULATIVE_CCD, false);
}

static PxFilterData sieve(const Body& b) { return PxFilterData(b.group, b.mask, b.mat, b.flags & 7); }

// Тіло стоїть там, де записано в S. Форми додають після цього, а тоді викликають px_ready.
API int px_add(int i, int type) {
  Body& b = bodies[i];
  if (i < 0 || i >= MAX || b.a) return 1;
  float* s = S + i * ONE;
  if (!ok(s, 13)) return 2;
  const PxTransform at(v3(s), q4(s + 3));
  b = Body();
  b.type = type;
  b.group = 1;
  b.mask = ~0u;
  if (type == STATIC_) b.a = P->createRigidStatic(at);
  else {
    b.a = b.d = P->createRigidDynamic(at);
    b.d->setSolverIterationCounts(8, 2);
    b.d->setMaxDepenetrationVelocity(6);
    b.d->setMaxAngularVelocity(200);
    b.d->setMaxLinearVelocity(1500);
    b.d->setSleepThreshold(0.005f);
    b.d->setStabilizationThreshold(0.002f);
  }
  if (!b.a) return 3;
  b.a->userData = reinterpret_cast<void*>(size_t(i + 1));
  b.slim = 1e9f;
  memcpy(b.was, s, sizeof b.was);
  forget(b);
  if (i >= top) top = i + 1;
  return 0;
}

static int put(int i, const PxGeometry& g, const float* o, float slim) {
  Body& b = bodies[i];
  PxShape* s = P->createShape(g, *M, true, PxShapeFlag::eSIMULATION_SHAPE);
  if (!s) return 1;
  s->setLocalPose(PxTransform(v3(o), q4(o + 3)));
  s->setContactOffset(0.02f);
  s->setRestOffset(0);
  s->setSimulationFilterData(sieve(b));
  s->userData = reinterpret_cast<void*>(size_t(b.a->getNbShapes()));
  const bool done = b.a->attachShape(*s);
  s->release();
  if (slim < b.slim) b.slim = slim;
  return done ? 0 : 2;
}

// X: місце й поворот форми на тілі, далі її розміри.
API int px_box(int i) { const PxVec3 h(fmaxf(X[7], 1e-3f), fmaxf(X[8], 1e-3f), fmaxf(X[9], 1e-3f)); return put(i, PxBoxGeometry(h), X, h.minElement()); }
API int px_ball(int i) { const float r = fmaxf(X[7], 1e-3f); return put(i, PxSphereGeometry(r), X, r); }
API int px_plane(int i) { // площина cannon дивиться вздовж Z, а тут — уздовж X
  const PxQuat q = q4(X + 3) * PxQuat(-PxPiDivTwo, PxVec3(0, 1, 0));
  const float o[7] = {X[0], X[1], X[2], q.x, q.y, q.z, q.w};
  return put(i, PxPlaneGeometry(), o, 1e9f);
}
// Тіло землі повернуте, бо в ньому площина, а рельєф рахуємо просто в координатах світу.
API int px_soil(int i) {
  const PxTransform t = bodies[i].a->getGlobalPose().getInverse();
  const float o[7] = {t.p.x, t.p.y, t.p.z, t.q.x, t.q.y, t.q.z, t.q.w};
  return put(i, PxCustomGeometry(soil), o, 1e9f);
}

// Опуклі форми однакових розмірів спільні: колесо чи бочку готуємо лише раз.
static const int HULLS = 1024;
static PxConvexMesh* hulls[HULLS];

// X: вершини. Повертає номер форми або −1.
API int px_hull(int n) {
  int k = 0;
  while (k < HULLS && hulls[k]) k++;
  if (k == HULLS) return -1;
  PxConvexMeshDesc d;
  d.points.count = n;
  d.points.stride = 12;
  d.points.data = X;
  d.flags = PxConvexFlag::eCOMPUTE_CONVEX | PxConvexFlag::eDISABLE_MESH_VALIDATION;
  d.vertexLimit = 64;
  PxCookingParams c(P->getTolerancesScale());
  c.planeTolerance = 0.0015f;
  PxConvexMesh* m = PxCreateConvexMesh(c, d, P->getPhysicsInsertionCallback());
  if (!m) return -1;
  hulls[k] = m;
  return k;
}
API void px_hull_free(int k) { if (k >= 0 && k < HULLS && hulls[k]) { hulls[k]->release(); hulls[k] = nullptr; } }
API int px_convex(int i, int k) {
  if (k < 0 || k >= HULLS || !hulls[k]) return 1;
  return put(i, PxConvexMeshGeometry(hulls[k], PxMeshScale(), PxConvexMeshGeometryFlag::eTIGHT_BOUNDS), X, hulls[k]->getLocalBounds().getExtents().minElement());
}

API void px_bare(int i) {
  PxShape* s[64];
  Body& b = bodies[i];
  for (PxU32 n; (n = b.a->getShapes(s, 64)) > 0;) for (PxU32 k = 0; k < n; k++) b.a->detachShape(*s[k]);
  b.slim = 1e9f;
}

API int px_ready(int i) {
  Body& b = bodies[i];
  if (!b.a || b.a->getScene()) return 1;
  return W->addActor(*b.a) ? 0 : 2;
}

// Вага й опір обертанню ті самі, що рахує гра; X: опір по осях.
API void px_mass(int i, int type, float mass, int still) {
  Body& b = bodies[i];
  const bool other = b.type != type;
  b.type = type;
  if (!b.d) return;
  if (other) forget(b);
  b.d->setRigidBodyFlag(PxRigidBodyFlag::eKINEMATIC, type != DYNAMIC_);
  b.d->setCMassLocalPose(PxTransform(PxIdentity));
  b.d->setMass(type == DYNAMIC_ && mass > 0 ? mass : 1);
  b.d->setMassSpaceInertiaTensor(type == DYNAMIC_ ? PxVec3(fmaxf(X[0], 1e-9f), fmaxf(X[1], 1e-9f), fmaxf(X[2], 1e-9f)) : PxVec3(1));
  const PxRigidDynamicLockFlags lock = PxRigidDynamicLockFlag::eLOCK_ANGULAR_X | PxRigidDynamicLockFlag::eLOCK_ANGULAR_Y | PxRigidDynamicLockFlag::eLOCK_ANGULAR_Z;
  b.d->setRigidDynamicLockFlags(still ? lock : PxRigidDynamicLockFlags(0));
}

API void px_filter(int i, unsigned group, unsigned mask, int mat, int flags) {
  Body& b = bodies[i];
  b.group = group;
  b.mask = mask;
  b.mat = mat & (KINDS - 1);
  b.flags = flags;
  PxShape* s[64];
  const PxU32 n = b.a->getShapes(s, 64);
  for (PxU32 k = 0; k < n; k++) s[k]->setSimulationFilterData(sieve(b));
  if (b.a->getScene()) W->resetFiltering(*b.a);
  if (b.d) b.d->setSleepThreshold(flags & AWAKE ? 0 : 0.005f);
}

API void px_drop(int i) {
  Body& b = bodies[i];
  if (!b.a) return;
  b.a->release();
  b = Body();
  while (top && !bodies[top - 1].a) top--;
}

// Нерухоме тіло переставили.
API void px_move(int i) { const float* s = S + i * ONE; if (bodies[i].a && ok(s, 7)) bodies[i].a->setGlobalPose(PxTransform(v3(s), q4(s + 3))); }

API void px_gaps(int n) { ngaps = n > 1024 ? 1024 : n; for (int i = 0; i < ngaps; i++) gaps[i] = pair(int(X[i * 2]), int(X[i * 2 + 1])); }

/* З'єднання */

static const int JOINTS = 4096;
static PxJoint* joints[JOINTS];

enum { LOCK = 0, BALL = 1, HINGE = 2, ROD = 3 };

// X: місце й поворот кінця на першому тілі, тоді на другому; для відстані X[14] — довжина.
API int px_join(int kind, int i, int j, int collide) {
  int k = 0;
  while (k < JOINTS && joints[k]) k++;
  if (k == JOINTS || !bodies[i].a || !bodies[j].a || !ok(X, 15)) return -1;
  const PxTransform a(v3(X), q4(X + 3)), b(v3(X + 7), q4(X + 10));
  PxJoint* c = nullptr;
  if (kind == LOCK) c = PxFixedJointCreate(*P, bodies[i].a, a, bodies[j].a, b);
  else if (kind == BALL) c = PxSphericalJointCreate(*P, bodies[i].a, a, bodies[j].a, b);
  else if (kind == HINGE) c = PxRevoluteJointCreate(*P, bodies[i].a, a, bodies[j].a, b);
  else {
    PxDistanceJoint* d = PxDistanceJointCreate(*P, bodies[i].a, a, bodies[j].a, b);
    if (d) {
      d->setMinDistance(X[14]);
      d->setMaxDistance(X[14]);
      d->setTolerance(0.001f);
      d->setDistanceJointFlag(PxDistanceJointFlag::eMIN_DISTANCE_ENABLED, true);
      d->setDistanceJointFlag(PxDistanceJointFlag::eMAX_DISTANCE_ENABLED, true);
    }
    c = d;
  }
  if (!c) return -1;
  c->setConstraintFlag(PxConstraintFlag::eCOLLISION_ENABLED, collide != 0);
  c->userData = reinterpret_cast<void*>(size_t(kind));
  joints[k] = c;
  return k;
}
API void px_part(int k) { if (k >= 0 && k < JOINTS && joints[k]) { joints[k]->release(); joints[k] = nullptr; } }
API void px_motor(int k, int on, float speed, float force) {
  if (k < 0 || k >= JOINTS || !joints[k] || reinterpret_cast<size_t>(joints[k]->userData) != HINGE) return;
  PxRevoluteJoint* r = static_cast<PxRevoluteJoint*>(joints[k]);
  r->setConstraintFlag(PxConstraintFlag::eDRIVE_LIMITS_ARE_FORCES, true);
  r->setRevoluteJointFlag(PxRevoluteJointFlag::eDRIVE_ENABLED, on != 0);
  r->setDriveForceLimit(force);
  r->setDriveVelocity(speed);
}
API void px_length(int k, float d) {
  if (k < 0 || k >= JOINTS || !joints[k] || reinterpret_cast<size_t>(joints[k]->userData) != ROD) return;
  static_cast<PxDistanceJoint*>(joints[k])->setMinDistance(d);
  static_cast<PxDistanceJoint*>(joints[k])->setMaxDistance(d);
}
// Слабке з'єднання: тягне з обмеженою силою (мотузка між предметами різних гравців).
API void px_soft(int k, float force) {
  if (k < 0 || k >= JOINTS || !joints[k] || reinterpret_cast<size_t>(joints[k]->userData) != ROD) return;
  PxDistanceJoint* d = static_cast<PxDistanceJoint*>(joints[k]);
  const bool weak = force < 1e6f;
  d->setDistanceJointFlag(PxDistanceJointFlag::eSPRING_ENABLED, weak);
  if (weak) { d->setStiffness(force * 2); d->setDamping(force * 0.4f); }
}

/* Уламки: живуть лише тут, гра їх тільки малює */

struct Bit {
  PxRigidDynamic* a;
  PxVec3 h;
  float t, life; // скільки вже живе і скільки всього
  int kind;
};

static Bit bits[BITS];
static int turn = 0, cap = BITS;

API void px_bits_most(int n) { cap = n < 0 ? 0 : n > BITS ? BITS : n; for (int i = cap; i < BITS; i++) if (bits[i].a) { bits[i].a->release(); bits[i].a = nullptr; } turn = 0; }

// X: місце, поворот, швидкість, обертання, половини розмірів, скільки жити, густина.
API void px_bit(int kind) {
  if (!cap || !ok(X, 18)) return;
  Bit& b = bits[turn];
  turn = (turn + 1) % cap;
  if (b.a) b.a->release();
  b.h = PxVec3(fmaxf(X[13], 0.01f), fmaxf(X[14], 0.01f), fmaxf(X[15], 0.01f));
  b.t = 0;
  b.life = X[16];
  b.kind = kind;
  b.a = P->createRigidDynamic(PxTransform(v3(X), q4(X + 3)));
  PxShape* s = P->createShape(PxBoxGeometry(b.h), *M, true, PxShapeFlag::eSIMULATION_SHAPE);
  s->setContactOffset(0.015f);
  s->setRestOffset(0);
  s->setSimulationFilterData(PxFilterData(1, ~0u, 0, BIT));
  b.a->attachShape(*s);
  s->release();
  const float m = fmaxf(8 * b.h.x * b.h.y * b.h.z * X[17], 1e-3f);
  b.a->setMass(m);
  b.a->setMassSpaceInertiaTensor(PxVec3(b.h.y * b.h.y + b.h.z * b.h.z, b.h.x * b.h.x + b.h.z * b.h.z, b.h.x * b.h.x + b.h.y * b.h.y) * (m / 3));
  b.a->setLinearVelocity(v3(X + 7));
  b.a->setAngularVelocity(v3(X + 10));
  b.a->setLinearDamping(0.08f);
  b.a->setAngularDamping(0.25f);
  b.a->setMaxDepenetrationVelocity(3);
  b.a->setSleepThreshold(0.02f);
  b.a->setSolverIterationCounts(3, 1);
  b.a->setDominanceGroup(1);
  W->addActor(*b.a);
}

// Вибух розкидає й ті уламки, що вже лежать.
API void px_blast(float x, float y, float z, float r, float v) {
  const PxVec3 c(x, y, z);
  for (int i = 0; i < cap; i++) {
    if (!bits[i].a) continue;
    PxVec3 d = bits[i].a->getGlobalPose().p - c;
    const float l = d.normalize();
    if (l < r) bits[i].a->setLinearVelocity(bits[i].a->getLinearVelocity() + (d + PxVec3(0, 0.4f, 0)) * (v * (1 - l / r)));
  }
}

// Пише матриці уламків рід за родом; X: скільки кожного, далі їхні номери. Повертає, скільки всього.
API int px_bits(int kinds) {
  int n = 0;
  for (int k = 0; k < kinds; k++) {
    const int from = n;
    for (int i = 0; i < cap; i++) {
      const Bit& b = bits[i];
      if (!b.a || b.kind != k) continue;
      const PxTransform t = b.a->getGlobalPose();
      const float z = fminf(1, fminf((b.life - b.t) * 1.2f, 0.4f + b.t * 8)); // наприкінці меншає, поки не зникне
      const PxVec3 u = t.q.getBasisVector0() * (b.h.x * z), v = t.q.getBasisVector1() * (b.h.y * z), w = t.q.getBasisVector2() * (b.h.z * z);
      X[kinds + n] = float(i);
      float* o = B + n++ * 16;
      o[0] = u.x; o[1] = u.y; o[2] = u.z; o[3] = 0;
      o[4] = v.x; o[5] = v.y; o[6] = v.z; o[7] = 0;
      o[8] = w.x; o[9] = w.y; o[10] = w.z; o[11] = 0;
      o[12] = t.p.x; o[13] = t.p.y; o[14] = t.p.z; o[15] = 1;
    }
    X[k] = float(n - from);
  }
  return n;
}

/* Крок */

static inline bool same(const float* a, const float* b, int n) { return memcmp(a, b, n * sizeof(float)) == 0; }

// Повертає кількість зіткнень: вони в H.
API int px_step(float dt, float gx, float gy, float gz) {
  W->setGravity(PxVec3(gx, gy, gz));
  nrides = 0;
  for (int i = 0; i < top; i++) {
    Body& b = bodies[i];
    if (!b.d) continue;
    float* s = S + i * ONE;
    if (!ok(s, 21)) memcpy(s, b.was, 13 * 4), memset(s + 13, 0, 6 * 4); // число зіпсувалося: вертаємо попередній стан
    const bool here = same(s, b.was, 7);
    if (b.type != DYNAMIC_) {
      PxTransform at(v3(s), q4(s + 3));
      if (!here) b.d->setGlobalPose(at);
      const PxVec3 v = v3(s + 7), w = v3(s + 10);
      if (b.type == KINEMATIC_ && (!v.isZero() || !w.isZero())) {
        at.p += v * dt;
        const float a = w.magnitude();
        if (a > 1e-6f) at.q = (PxQuat(a * dt, w / a) * at.q).getNormalized();
        b.d->setKinematicTarget(at);
      }
      continue;
    }
    if (!here) b.d->setGlobalPose(PxTransform(v3(s), q4(s + 3)), false);
    const bool slept = b.was[22] == 2, sleeps = s[22] == 2;
    if (sleeps) {
      if (!slept) b.d->putToSleep();
    } else {
      if (slept || !here || b.was[22] != 0) b.d->wakeUp();
      if (!same(s + 7, b.was + 7, 3)) b.d->setLinearVelocity(v3(s + 7));
      if (!same(s + 10, b.was + 10, 3)) b.d->setAngularVelocity(v3(s + 10));
      const PxVec3 f = v3(s + 13), t = v3(s + 16);
      if (!f.isZero()) b.d->addForce(f);
      if (!t.isZero()) b.d->addTorque(t);
      if (b.flags & AWAKE) b.d->setWakeCounter(10);
      const bool fast = v3(s + 7).magnitude() * dt > b.slim * 0.6f;
      if (fast != b.fast) { b.fast = fast; b.d->setRigidBodyFlag(PxRigidBodyFlag::eENABLE_SPECULATIVE_CCD, fast); }
    }
    if (s[19] != b.was[19]) b.d->setLinearDamping((1 - powf(fmaxf(1 - s[19], 0), dt)) / dt);
    if (s[20] != b.was[20]) b.d->setAngularDamping((1 - powf(fmaxf(1 - s[20], 0), dt)) / dt);
    if (s[21] != 0) {
      PxShape* q[16];
      const PxU32 n = b.d->getShapes(q, 16);
      for (PxU32 k = 0; k < n && nrides < 512; k++) { rides[nrides].g = &q[k]->getGeometry(); rides[nrides++].y = s[21]; }
    }
  }
  for (int i = 0; i < cap; i++) {
    Bit& b = bits[i];
    if (!b.a) continue;
    b.t += dt;
    if (b.t < b.life && b.a->getGlobalPose().p.y > -60) continue;
    b.a->release();
    b.a = nullptr;
  }
  side = 1 - side;
  pairs[side].clear();
  hits = 0;
  W->simulate(dt);
  W->fetchResults(true);
  for (int i = 0; i < top; i++) {
    Body& b = bodies[i];
    if (!b.d) continue;
    float* s = S + i * ONE;
    const PxTransform t = b.d->getGlobalPose();
    s[0] = t.p.x; s[1] = t.p.y; s[2] = t.p.z;
    s[3] = t.q.x; s[4] = t.q.y; s[5] = t.q.z; s[6] = t.q.w;
    if (b.type == DYNAMIC_) {
      const PxVec3 v = b.d->getLinearVelocity(), w = b.d->getAngularVelocity();
      s[7] = v.x; s[8] = v.y; s[9] = v.z;
      s[10] = w.x; s[11] = w.y; s[12] = w.z;
      s[22] = b.d->isSleeping() ? 2 : 0;
    }
    memset(s + 13, 0, 6 * 4);
    memcpy(b.was, s, sizeof b.was);
  }
  return hits;
}
