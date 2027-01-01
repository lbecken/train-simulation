// Places public transport services on the real network from OpenStreetMap.
//
// usage: matcher network.osm.pbf stops.tsv patterns.tsv out_prefix [places.tsv [survey.bin [trains.tsv]]]
//   stops.tsv     lon lat uic platform              (one stop per line, tab separated)
//   patterns.tsv  mode stop,stop,stop [way]         (modes: see enum Mode; way: one digit per hop, 1 = by the old line)
//   trains.tsv    day pattern arr,dep,arr,dep,...     (trains of some sample days, times in minutes)
//   places.tsv    exact stopping places of trains, "lon lat" per track (see platforms.py)
//   out_prefix.paths     unique paths with a time fraction per vertex
//   out_prefix.tails     track beyond the first and last point of each path, where trains reach past them
//   out_prefix.heights   height profile of each path, then of each tail
//   out_prefix.tracks    all tracks with heights, for the 3D view
//   out_prefix.parts     which blocks of track every train path runs over
//   out_prefix.patterns  path number for every hop of every pattern (-1: outside the map)
//
// Each pattern is matched as a whole: every stop has several candidate positions and travel
// directions, and dynamic programming picks the cheapest consistent chain. This keeps a train
// on one track through a station and makes reversals explicit.
#include <osmium/handler/node_locations_for_ways.hpp>
#include <osmium/index/map/sparse_mem_array.hpp>
#include <osmium/io/pbf_input.hpp>
#include <osmium/visitor.hpp>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <queue>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

enum Mode { TRAIN, TRAM, BUS, BOAT, FUNI, CABLE, MODES };
enum Net { RAIL, ROAD, WATER, NETS };
enum Cls { C_RAIL, C_TRAM, C_SUBWAY, C_FUNI, C_ROAD, C_FERRY };
static const double KX = std::cos(46.8 * M_PI / 180) * 111320, KY = 111320;
enum Structure { GROUND, BRIDGE, TUNNEL, GALLERY };
struct P { double x, y; float z = NAN; uint8_t kind = GROUND; };
static double dist(P a, P b) { return std::hypot(a.x - b.x, a.y - b.y); }
static P mix(P a, P b, double f) { return {a.x + f * (b.x - a.x), a.y + f * (b.y - a.y), float(a.z + f * (b.z - a.z)), a.kind}; }

struct Edge {
  uint32_t a, b, g0, gn;
  float len, v;         // metres, m/s
  float mf, mr;         // cost multiplier forward / reverse
  uint8_t cls, service, wire, right = 0; int track = 0;  // track: its number in the station
  uint16_t gauge;       // mm
};
struct Graph {
  std::vector<P> pts;
  std::vector<Edge> E;
  std::vector<uint32_t> head, adj;  // outgoing directed edges (2*e + dir) per node
  std::vector<float> hb, he;        // heading at begin / end of each directed edge
  std::unordered_map<uint64_t, std::vector<std::pair<uint32_t, uint32_t>>> grid;
  static constexpr double CELL = 150;
  static uint64_t key(int x, int y) { return (uint64_t(uint32_t(x)) << 32) | uint32_t(y); }
};
#include "heights.hpp"
struct RawWay { std::vector<int64_t> n; std::vector<P> p; float v, mf, mr; uint8_t cls, service, right = 0, wire = 0, kind = GROUND; uint16_t gauge = 0; int track = 0; };
static std::vector<RawWay> raw[NETS];
static std::unordered_map<std::string, P> platforms;  // "uic|platform" -> mapped stop position

static float num(const char* s, float d) { if (!s) return d; char* e; float v = std::strtof(s, &e); return e == s || v <= 0 ? d : v; }
static bool is(const char* v, std::initializer_list<const char*> l) { if (v) for (auto x : l) if (!std::strcmp(v, x)) return true; return false; }

struct Reader : osmium::handler::Handler {
  void node(const osmium::Node& n) {
    const auto& t = n.tags();
    const char* uic = t["uic_ref"]; if (!uic) return;
    if (!is(t["railway"], {"stop"}) && !is(t["public_transport"], {"stop_position"})) return;
    const char* r = t["local_ref"]; if (!r) r = t["ref"]; if (!r) r = t["railway:track_ref"]; if (!r) return;
    std::string s(r); std::stringstream ss(s); std::string one;
    while (std::getline(ss, one, ';')) platforms[std::string(uic) + "|" + one] = {n.location().lon() * KX, n.location().lat() * KY};
  }
  void way(const osmium::Way& w) {
    const auto& t = w.tags(); RawWay r; int net; r.mf = r.mr = 1; r.service = 0; r.right = 0;
    const char *rw = t["railway"], *hw = t["highway"], *sv = t["service"];
    if (rw && is(rw, {"rail", "narrow_gauge", "light_rail", "tram", "subway", "funicular"})) {
      net = RAIL; r.kind = t["tunnel"] && !is(t["tunnel"], {"no"}) ? TUNNEL : t["bridge"] && !is(t["bridge"], {"no"}) ? BRIDGE : GROUND;
      r.cls = is(rw, {"tram"}) ? C_TRAM : is(rw, {"subway"}) ? C_SUBWAY : is(rw, {"funicular"}) ? C_FUNI : C_RAIL;
      r.gauge = std::min(2000.f, num(t["gauge"], is(rw, {"rail", "subway"}) ? 1435 : 1000)); r.wire = !is(t["electrified"], {"no", "rail"}) && r.cls != C_FUNI && r.cls != C_SUBWAY;
      r.v = num(t["maxspeed"], is(rw, {"rail"}) ? 80 : is(rw, {"funicular"}) ? 25 : is(rw, {"tram"}) ? 40 : 55) / 3.6f;
      float m = is(sv, {"yard", "spur"}) ? 5 : is(sv, {"siding"}) ? 1.6f : 1; r.service = sv != nullptr; r.mf = r.mr = m;
      if (const char* k = t["railway:track_ref"]) r.track = std::atoi(k);
      r.right = is(t["operator"], {"RBS", "AVA", "AVA-bd", "FB", "TPC"}) || (t["operator"] && !std::strncmp(t["operator"], "DB ", 3));
      const char* pd = t["railway:preferred_direction"];
      if (is(pd, {"forward"})) r.mr *= 1.5f; else if (is(pd, {"backward"})) r.mf *= 1.5f;
      if (is(t["oneway"], {"yes"}) && r.cls != C_RAIL) r.mr *= 6;
    } else if (hw) {
      static const std::map<std::string, float> S{{"motorway", 95}, {"motorway_link", 55}, {"trunk", 80}, {"trunk_link", 50}, {"primary", 60}, {"primary_link", 40}, {"secondary", 55}, {"secondary_link", 40}, {"tertiary", 50}, {"tertiary_link", 35}, {"unclassified", 42}, {"residential", 28}, {"living_street", 14}, {"service", 14}, {"busway", 45}, {"bus_guideway", 45}, {"pedestrian", 9}, {"track", 9}, {"road", 25}, {"construction", 9}};
      auto f = S.find(hw); if (f == S.end()) return;
      net = ROAD; r.cls = C_ROAD; r.v = std::min(f->second, num(t["maxspeed"], 200)) / 3.6f;
      bool bus = is(t["bus"], {"yes", "designated", "permissive", "official"}) || is(t["psv"], {"yes", "designated", "permissive", "official"}) || is(hw, {"busway"});
      if (!bus && (is(t["access"], {"no", "private"}) || is(t["motor_vehicle"], {"no", "private"}) || is(t["vehicle"], {"no", "private"}) || is(hw, {"pedestrian"}))) r.mf = r.mr = 4;
      if (bus) { r.mf = r.mr = 0.95f; if (is(hw, {"service", "pedestrian"})) r.v = std::max(r.v, 25 / 3.6f); }
      if (is(sv, {"parking_aisle", "driveway"})) { r.mf *= 3; r.mr *= 3; }
      bool free = is(t["oneway:bus"], {"no"}) || is(t["oneway:psv"], {"no"}) || is(t["busway"], {"opposite_lane", "opposite"}) || t["busway:left"];
      const char* o = t["oneway"];
      if (!free) { if (is(o, {"yes", "1", "true"}) || is(t["junction"], {"roundabout", "circular"}) || (is(hw, {"motorway"}) && !o)) r.mr *= 12; else if (is(o, {"-1"})) r.mf *= 12; }
    } else if (is(t["route"], {"ferry"})) { net = WATER; r.cls = C_FERRY; r.v = 6; }
    else return;
    for (const auto& n : w.nodes()) if (n.location().valid()) { r.n.push_back(n.ref()); r.p.push_back({n.location().lon() * KX, n.location().lat() * KY}); }
    if (r.n.size() > 1) raw[net].push_back(std::move(r));
  }
};

// step: longest distance between two points, so that heights can follow the ground on straight track
static void build(Graph& g, std::vector<RawWay>& ws, double step) {
  std::vector<int64_t> ids; for (auto& w : ws) { ids.insert(ids.end(), w.n.begin(), w.n.end()); ids.push_back(w.n.front()); ids.push_back(w.n.back()); }
  std::sort(ids.begin(), ids.end());
  std::vector<int64_t> v; for (size_t i = 0, j; i < ids.size(); i = j) { for (j = i; j < ids.size() && ids[j] == ids[i]; j++); if (j - i > 1) v.push_back(ids[i]); }
  auto idx = [&](int64_t id) -> int64_t { auto it = std::lower_bound(v.begin(), v.end(), id); return it != v.end() && *it == id ? it - v.begin() : -1; };
  for (auto& w : ws) {
    size_t s = 0; int64_t a = idx(w.n[0]);
    for (size_t i = 1; i < w.n.size(); i++) {
      int64_t b = idx(w.n[i]); if (b < 0) continue;
      Edge e; e.a = a; e.b = b; e.g0 = g.pts.size(); e.gn = i - s + 1; e.len = 0; e.v = w.v; e.mf = w.mf; e.mr = w.mr; e.cls = w.cls; e.service = w.service; e.right = w.right; e.track = w.track; e.wire = w.wire; e.gauge = w.gauge;
      for (size_t k = s; k <= i; k++) {
        if (k > s) { double l = dist(w.p[k - 1], w.p[k]); e.len += l; for (int n = std::ceil(l / step), j = 1; j < n; j++) g.pts.push_back(mix(w.p[k - 1], w.p[k], double(j) / n)); }
        g.pts.push_back(w.p[k]);
      }
      e.gn = g.pts.size() - e.g0; for (uint32_t k = 0; k < e.gn; k++) g.pts[e.g0 + k].kind = w.kind;
      if (e.len > 0) g.E.push_back(e);
      s = i; a = b;
    }
  }
  std::vector<RawWay>().swap(ws);
  size_t N = v.size(), M = g.E.size(); g.head.assign(N + 1, 0); g.hb.resize(2 * M); g.he.resize(2 * M);
  for (auto& e : g.E) { g.head[e.a + 1]++; g.head[e.b + 1]++; }
  for (size_t i = 0; i < N; i++) g.head[i + 1] += g.head[i];
  g.adj.resize(2 * M); auto h = g.head;
  auto hd = [](P a, P b) { return float(std::atan2(b.y - a.y, b.x - a.x)); };
  for (uint32_t i = 0; i < M; i++) {
    auto& e = g.E[i]; g.adj[h[e.a]++] = 2 * i; g.adj[h[e.b]++] = 2 * i + 1;
    P *p = &g.pts[e.g0], *q = p + e.gn - 1;
    g.hb[2 * i] = hd(p[0], p[1]); g.he[2 * i] = hd(q[-1], q[0]); g.hb[2 * i + 1] = hd(q[0], q[-1]); g.he[2 * i + 1] = hd(p[1], p[0]);
    for (uint32_t k = 0; k + 1 < e.gn; k++) {
      int x0 = std::floor(std::min(p[k].x, p[k + 1].x) / Graph::CELL), x1 = std::floor(std::max(p[k].x, p[k + 1].x) / Graph::CELL);
      int y0 = std::floor(std::min(p[k].y, p[k + 1].y) / Graph::CELL), y1 = std::floor(std::max(p[k].y, p[k + 1].y) / Graph::CELL);
      if (int64_t(x1 - x0 + 1) * (y1 - y0 + 1) > 4000) continue;
      for (int x = x0; x <= x1; x++) for (int y = y0; y <= y1; y++) g.grid[Graph::key(x, y)].push_back({i, k});
    }
  }
}

// Swiss trains keep left; German ones and a few narrow-gauge lines keep right, as the places where their trains stand show.
// Running on the wrong one of two parallel tracks costs more.
static const float WRONG = 2.2f;
static void keep_left(Graph& g) {
  std::vector<uint8_t> f(g.E.size()); std::atomic<size_t> nx{0};
  auto job = [&] { for (size_t i; (i = nx++) < g.E.size();) {
    auto& e = g.E[i]; if (e.cls != C_RAIL || e.service) continue;
    int l = 0, r = 0, m = 0; P* p = &g.pts[e.g0]; uint32_t st = std::max(1u, e.gn / 8);
    for (uint32_t k = 0; k + 1 < e.gn; k += st) {
      P c{(p[k].x + p[k + 1].x) / 2, (p[k].y + p[k + 1].y) / 2}; double h = std::atan2(p[k + 1].y - p[k].y, p[k + 1].x - p[k].x); bool L = 0, R = 0; m++;
      int cx = std::floor(c.x / Graph::CELL), cy = std::floor(c.y / Graph::CELL);
      for (int x = cx - 1; x <= cx + 1; x++) for (int y = cy - 1; y <= cy + 1; y++) { auto it = g.grid.find(Graph::key(x, y)); if (it == g.grid.end()) continue;
        for (auto [o, s] : it->second) { if (o == i || g.E[o].service || g.E[o].cls != C_RAIL) continue;
          P a = g.pts[g.E[o].g0 + s], b = g.pts[g.E[o].g0 + s + 1]; double dh = std::fabs(std::remainder(std::atan2(b.y - a.y, b.x - a.x) - h, M_PI)); if (dh > .12) continue;
          double dx = b.x - a.x, dy = b.y - a.y, t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy); if (t < 0 || t > 1) continue;
          double q = -(a.x + t * dx - c.x) * std::sin(h) + (a.y + t * dy - c.y) * std::cos(h); if (q > 2.3 && q < 7.5) L = 1; if (q < -2.3 && q > -7.5) R = 1; } }
      l += L; r += R;
    }
    if (m && l > .5 * m && r <= .5 * m) f[i] = 1; else if (m && r > .5 * m && l <= .5 * m) f[i] = 2;
  } };
  std::vector<std::thread> T; for (unsigned i = 0; i < std::thread::hardware_concurrency(); i++) T.emplace_back(job); for (auto& t : T) t.join();
  for (size_t i = 0; i < f.size(); i++) { if (f[i]) ((f[i] == 1) != (g.E[i].right != 0) ? g.E[i].mf : g.E[i].mr) *= WRONG; }
}

struct Cand { uint32_t e; float off, snap; };
struct ModeCfg { int net; float rad[4]; int k; float vmax, maxturn, reverse, tolLat, tolLon, acc, lat; float cls[6]; };
//                          net   search radii (m)        k  m/s turn  rev  tolerances acc  lateral  rail tram subw funi road ferry
static const ModeCfg CFG[MODES] = {
    /*TRAIN*/ {RAIL, {40, 120, 350, 900}, 8, 70, 1.0f, 150, .3f, 12, .85f, 1.6f, {1, 1.5f, 1.5f, 4, 0, 0}},
    /*TRAM*/ {RAIL, {30, 80, 200, 500}, 6, 28, 1.7f, 150, .6f, 8, .9f, 1.1f, {1.4f, 1, 1, 6, 0, 0}},
    /*BUS*/ {ROAD, {25, 60, 150, 500}, 4, 28, 9, 45, 1.6f, 9, 1.f, 1.6f, {0, 0, 0, 0, 1, 0}},
    /*BOAT*/ {WATER, {150, 400, 900, 1500}, 5, 6.1f, 9, 60, 6, 20, .15f, 9, {0, 0, 0, 0, 0, 1}},
    /*FUNI*/ {RAIL, {60, 150, 300, 500}, 3, 28, 1.2f, 1, .5f, 8, .4f, 9, {3, 3, 3, 1, 0, 0}},
    /*CABLE*/ {WATER, {0, 0, 0, 0}, 0, 10, 9, 1, 5, 20, .5f, 9, {0, 0, 0, 0, 0, 0}}};
static Graph G[NETS];
// Tracks for more than this (m/s) are new lines. They cost so much on hops that have to use the old line that any other way is taken.
static const float NEW_LINE = 45, KEEP_OFF = 8;

struct Stop { P p; std::vector<P> at; bool sure = true; int track = 0; std::vector<P> any; };  // at: known positions on the right track, sure: they are surveyed, any: platforms of the station if the timetable names none
static const float SPARE = 5000;  // added to the distance of tracks that are only used to let trains pass each other
static std::vector<Stop> stops;

// How far it is from the end of a piece of track to the next switch, yards aside, up to a limit.
static float clear(const Graph& g, uint32_t d, float most) {
  for (float w = 0;;) {
    uint32_t n = (d & 1) ? g.E[d >> 1].a : g.E[d >> 1].b, next = UINT32_MAX; int ways = 0;
    for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) { uint32_t o = g.adj[i]; if ((o ^ d) == 1 || g.E[o >> 1].mf >= 5) continue; ways++; next = o; }
    if (ways == 0) return most; if (ways > 1) return w; d = next; w += g.E[d >> 1].len; if (w >= most) return most;
  }
}

// The track of a station that carries the number of the platform, for stops whose position is not surveyed.
static bool numbered(const Graph& g, Stop& s) {
  const double R = s.at.empty() ? 40 : 15; double near = R; P found{}; int q = std::ceil(R / Graph::CELL), cx = std::floor(s.p.x / Graph::CELL), cy = std::floor(s.p.y / Graph::CELL);
  for (int x = cx - q; x <= cx + q; x++) for (int y = cy - q; y <= cy + q; y++) { auto it = g.grid.find(Graph::key(x, y)); if (it == g.grid.end()) continue;
    for (auto [e, k] : it->second) { const Edge& E = g.E[e]; if (E.track != s.track) continue; P a = g.pts[E.g0 + k], b = g.pts[E.g0 + k + 1]; double dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy; if (L2 == 0) continue;
      double t = std::clamp(((s.p.x - a.x) * dx + (s.p.y - a.y) * dy) / L2, 0., 1.); P z{a.x + t * dx, a.y + t * dy}; if (double d = dist(z, s.p); d < near) { near = d; found = z; } } }
  if (near >= R) return false; s.at = {found}; s.sure = false; return true;
}

static std::vector<Cand> candidates(int mode, const Stop& s) {
  const auto& c = CFG[mode]; std::vector<Cand> out; if (!c.k) return out; const Graph& g = G[c.net];
  bool ex = !s.at.empty() && mode == TRAIN; const bool ex_known = ex; const std::vector<P> usual{s.p};
  for (float R : c.rad) {
    if (ex) R = 3; std::unordered_map<uint32_t, Cand> best, yard; for (P o : ex ? s.at : usual) { int q = std::ceil(R / Graph::CELL), cx = std::floor(o.x / Graph::CELL), cy = std::floor(o.y / Graph::CELL);
    for (int x = cx - q; x <= cx + q; x++) for (int y = cy - q; y <= cy + q; y++) { auto it = g.grid.find(Graph::key(x, y)); if (it == g.grid.end()) continue;
      for (auto [e, k] : it->second) { const Edge& E = g.E[e]; if (c.cls[E.cls] == 0) continue; const bool side = mode == TRAIN && !ex && E.mf >= 5;
        const P *p = &g.pts[E.g0], a = p[k], b = p[k + 1]; double dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy; if (L2 == 0) continue;
        double t = std::clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / L2, 0., 1.), d = std::hypot(a.x + t * dx - o.x, a.y + t * dy - o.y); if (d > R) continue;
        float sc = d * (mode == BOAT ? .3f : .6f) * (std::min(E.mf, E.mr) > 2 && !side ? 3 : 1);
        auto& into = side ? yard : best; auto f = into.find(e); if (f != into.end() && f->second.snap <= sc) continue;
        double w = 0; for (uint32_t i = 0; i < k; i++) w += dist(p[i], p[i + 1]); into[e] = {e, float(w + t * std::sqrt(L2)), sc}; } } }
    if (!best.empty()) { for (auto& b : best) out.push_back(b.second); for (auto& b : yard) if (b.second.snap < 15 * .6f) { b.second.snap += SPARE; out.push_back(b.second); } break; }
    if (ex) ex = false;
  }
  // the track beside, for trains that could not pass each other otherwise
  if (mode == TRAIN && ex_known) { Stop o; o.p = s.p; for (Cand c2 : candidates(mode, o)) if (std::fmod(c2.snap, SPARE) < 15 * .6f && std::none_of(out.begin(), out.end(), [&](const Cand& b) { return b.e == c2.e; })) { if (c2.snap < SPARE) c2.snap += SPARE; out.push_back(c2); } }
  if (mode == TRAIN) for (P a : s.any) { Stop o; o.at = {a}; for (Cand c2 : candidates(mode, o)) if (c2.snap < 2 && std::none_of(out.begin(), out.end(), [&](const Cand& b) { return b.e == c2.e; })) { c2.snap += 3; out.push_back(c2); } }
  // where the place is not surveyed, a train stands clear of the switches
  if (mode == TRAIN && (s.at.empty() || !s.sure)) for (Cand& o : out) { const float NEED = 65, len = g.E[o.e].len, a = clear(g, 2 * o.e + 1, NEED), b = clear(g, 2 * o.e, NEED), lo = std::max(0.f, NEED - a), hi = std::min(len, len - NEED + b);
    const float to = lo <= hi ? std::clamp(o.off, lo, hi) : std::clamp((lo + hi) / 2, 0.f, len); if (std::fabs(to - o.off) < 80) o.off = to; o.snap += .1f * (std::max(0.f, NEED - a - o.off) + std::max(0.f, NEED - b - len + o.off)); }
  std::sort(out.begin(), out.end(), [](const Cand& a, const Cand& b) { return a.snap != b.snap ? a.snap < b.snap : a.e < b.e; }); if (const size_t k = c.k + (mode == TRAIN ? s.any.size() : 0); out.size() > k) out.resize(k); return out;
}

static P point(const Graph& g, const Cand& c, double* heading = nullptr) {
  const Edge& e = g.E[c.e]; const P* p = &g.pts[e.g0]; float o = c.off;
  for (uint32_t i = 0;; i++) { float l = dist(p[i], p[i + 1]); if (o <= l || i + 2 == e.gn) { float f = l > 0 ? std::min(1.f, o / l) : 0; if (heading) *heading = std::atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x); return mix(p[i], p[i + 1], f); } o -= l; }
}

// Where the platform is not known, opposing trains still stand on different tracks: each keeps to its side.
static std::vector<float> left_side(int mode, const Stop& s, const std::vector<Cand>& c) {
  std::vector<float> out(c.size() * 2, 0); if (mode != TRAIN || !s.at.empty()) return out; const Graph& g = G[RAIL];
  for (size_t i = 0; i < c.size(); i++) { double h; P a = point(g, c[i], &h); for (size_t k = 0; k < c.size(); k++) { double j; P b = point(g, c[k], &j); if (std::fabs(std::remainder(h - j, M_PI)) > .15) continue;
      double side = -(b.x - a.x) * std::sin(h) + (b.y - a.y) * std::cos(h), along = (b.x - a.x) * std::cos(h) + (b.y - a.y) * std::sin(h); if (std::fabs(along) > 40) continue; const int wrong = g.E[c[i].e].right; if (side > 2.3 && side < 14) out[2 * i + wrong] = 25; if (side < -2.3 && side > -14) out[2 * i + 1 - wrong] = 25; } }
  return out;
}

// The track ahead of a stopping point, following the straightest line, up to a length or the end of track.
static std::vector<P> tail(const Graph& g, int mode, const Cand& c, int dir, double need) {
  std::vector<P> out{point(g, c)}; uint32_t d = 2 * c.e + dir; double from = dir ? g.E[c.e].len - c.off : c.off, have = 0;
  for (int hops = 0; hops < 60; hops++) {
    const Edge& e = g.E[d >> 1]; std::vector<P> q(&g.pts[e.g0], &g.pts[e.g0] + e.gn); if (d & 1) std::reverse(q.begin(), q.end()); double w = 0;
    for (size_t i = 1; i < q.size(); i++) { double l = dist(q[i - 1], q[i]); w += l; if (w <= from + .05) continue; have += dist(out.back(), q[i]); out.push_back(q[i]); if (have >= need) return out; }
    from = -1; uint32_t n = (d & 1) ? e.a : e.b, next = UINT32_MAX; float best = CFG[mode].maxturn;
    for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) { uint32_t o = g.adj[i]; if ((o ^ d) == 1 || CFG[mode].cls[g.E[o >> 1].cls] == 0) continue; float turn = std::fabs(std::remainder(g.hb[o] - g.he[d], float(2 * M_PI))) + (g.E[o >> 1].mf > 2 ? .05f : 0); if (turn < best) { best = turn; next = o; } }
    if (next == UINT32_MAX) break; d = next;
  }
  return out;
}

struct Search {
  std::vector<float> D; std::vector<uint32_t> prev, seen, done; uint32_t tick = 0; int mode = -1; bool old = false;
  const std::unordered_map<int32_t, float>* dear = nullptr; const std::vector<int32_t>* key = nullptr;  // blocks to keep off, by how many times
  using Q = std::pair<float, uint32_t>;
  float ec(const Graph& g, uint32_t d) const { const Edge& e = g.E[d >> 1]; return e.len / e.v * ((d & 1) ? e.mr : e.mf) * CFG[mode].cls[e.cls] * (old && e.v > NEW_LINE ? KEEP_OFF : 1) * (dear ? factor(d) : 1); }
  float factor(uint32_t d) const { auto it = dear->find((*key)[d]); return it == dear->end() ? 1 : it->second; }
  // Cost from (src, direction) to every target in both directions. Optionally returns one path.
  void run(int m, const Cand& s, int dir, const std::vector<Cand>& T, std::vector<float>& cost, int want, std::vector<uint32_t>* path, float bound = INFINITY) {
    mode = m; const auto& c = CFG[m]; const Graph& g = G[c.net]; size_t N = 2 * g.E.size();
    if (D.size() < N) { D.assign(N, 0); prev.assign(N, 0); seen.assign(N, 0); done.assign(N, 0); tick = 0; }
    tick++; cost.assign(T.size() * 2, INFINITY); std::vector<uint32_t> via(T.size() * 2, UINT32_MAX);
    auto at = [&](const Cand& t) { const Edge& e = g.E[t.e]; const P* p = &g.pts[e.g0]; float o = t.off; for (uint32_t i = 0; i + 1 < e.gn; i++) { float l = dist(p[i], p[i + 1]); if (o <= l || i + 2 == e.gn) { float f = l > 0 ? std::min(1.f, o / l) : 0; return P{p[i].x + f * (p[i + 1].x - p[i].x), p[i].y + f * (p[i + 1].y - p[i].y)}; } o -= l; } return p[0]; };
    P z{0, 0}; std::vector<P> tp; for (auto& t : T) { tp.push_back(at(t)); z.x += tp.back().x / T.size(); z.y += tp.back().y / T.size(); }
    float rz = 0; for (auto& p : tp) rz = std::max(rz, float(dist(p, z)));
    P sp = at(s); auto H = [&](uint32_t n) { return std::max(0., dist(g.pts[g.E[n >> 1].g0 + ((n & 1) ? 0 : g.E[n >> 1].gn - 1)], z) - rz) / c.vmax * .9f; };
    float limit = dist(sp, z) / c.vmax * 14 + (m == BUS ? 900 : 1500), best = INFINITY, slack = c.reverse + 5; std::priority_queue<Q, std::vector<Q>, std::greater<Q>> q;
    std::unordered_multimap<uint32_t, int> on; for (size_t i = 0; i < T.size(); i++) on.emplace(T[i].e, i);
    auto hit = [&](uint32_t d, float start, uint32_t from, float base) { auto r = on.equal_range(d >> 1); for (auto it = r.first; it != r.second; ++it) { const Cand& t = T[it->second]; const Edge& e = g.E[t.e]; float o = (d & 1) ? e.len - t.off : t.off; if (o < base) continue; float cc = start + ec(g, d) * (o - base) / e.len; int k = it->second * 2 + (d & 1); if (cc < cost[k]) { cost[k] = cc; via[k] = from; best = std::min(best, cc); } } };
    uint32_t d0 = 2 * s.e + dir; float o0 = dir ? g.E[s.e].len - s.off : s.off; hit(d0, 0, UINT32_MAX - 1, o0);
    D[d0] = ec(g, d0) * (1 - o0 / g.E[s.e].len); prev[d0] = UINT32_MAX; seen[d0] = tick; q.push({D[d0] + H(d0), d0}); int pops = 0;
    while (!q.empty()) {
      auto [f, d] = q.top(); q.pop(); if (done[d] == tick) continue; done[d] = tick; if (f > limit || f > best + slack || f > bound || ++pops > 900000) break;
      const Edge& e = g.E[d >> 1]; uint32_t n = (d & 1) ? e.a : e.b;
      for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) { uint32_t o = g.adj[i]; if ((o ^ d) == 1) { if (m != BUS || g.head[n + 1] - g.head[n] > 1) continue; }
        float mul = c.cls[g.E[o >> 1].cls]; if (mul == 0) continue; float turn = std::fabs(std::remainder(g.hb[o] - g.he[d], float(2 * M_PI))); if (turn > c.maxturn) continue;
        float st = D[d] + (m == BUS && turn > 1 ? 4 : 0) + ((o ^ d) == 1 ? 40 : 0); hit(o, st, d, 0); float nd = st + ec(g, o); if (done[o] == tick) continue;
        if (seen[o] != tick || nd < D[o]) { D[o] = nd; prev[o] = d; seen[o] = tick; q.push({nd + H(o), o}); } }
    }
    if (path && want >= 0 && via[want] != UINT32_MAX) { path->clear(); path->push_back(2 * T[want / 2].e + (want & 1)); if (via[want] != UINT32_MAX - 1) for (uint32_t d = via[want]; d != UINT32_MAX; d = prev[d]) path->push_back(d); std::reverse(path->begin(), path->end()); }
  }
};

#include "meets.hpp"

// The fewest points that keep a line within a tolerance, seen from above.
static std::vector<P> thin(const std::vector<P>& p, double tolerance) {
  std::vector<uint8_t> keep(p.size(), 0); keep[0] = keep[p.size() - 1] = 1; std::vector<std::pair<size_t, size_t>> todo{{0, p.size() - 1}};
  while (!todo.empty()) {
    auto [a, b] = todo.back(); todo.pop_back(); double worst = tolerance, dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, l = std::max(1e-6, std::hypot(dx, dy)); size_t at = 0;
    for (size_t k = a + 1; k < b; k++) { double e = std::fabs((p[k].x - p[a].x) * dy - (p[k].y - p[a].y) * dx) / l; if (e > worst) { worst = e; at = k; } }
    if (at) { keep[at] = 1; todo.push_back({a, at}); todo.push_back({at, b}); }
  }
  std::vector<P> out; for (size_t i = 0; i < p.size(); i++) if (keep[i]) out.push_back(p[i]); return out;
}

struct Part { uint32_t d; float from, to; };  // a piece of a directed edge, in metres along it
struct Path { uint8_t mode, straight; float len, tmin; std::vector<P> p; std::vector<uint16_t> f; std::vector<Knot> h; std::vector<Part> parts; };

// Direction of a line as a function of the distance along it. Maps draw a curve as a chain of straight pieces, so the
// turn at each corner is spread over the halves of the pieces next to it; otherwise every corner looks like a sharp bend.
struct Heading {
  std::vector<double> at, sum;
  Heading(const std::vector<P>& p) {
    double s = 0, h = 0; at = {-1e9}; sum = {0};
    for (size_t i = 1; i < p.size(); i++) {
      double l = dist(p[i - 1], p[i]); s += l; if (i + 1 == p.size() || l < .01) continue;
      size_t j = i + 1; while (j + 1 < p.size() && dist(p[i], p[j]) < .01) j++;
      double m = dist(p[i], p[j]), turn = std::remainder(std::atan2(p[j].y - p[i].y, p[j].x - p[i].x) - std::atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x), 2 * M_PI);
      double a = std::max(at.back(), s - std::min(l / 2, m)), b = s + std::min(m / 2, l);
      at.push_back(a); sum.push_back(h); at.push_back(std::max(a + .01, b)); sum.push_back(h += turn);
    }
    at.push_back(1e9); sum.push_back(h);
  }
  double operator()(double x) const { size_t i = std::upper_bound(at.begin(), at.end(), x) - at.begin(); if (i == 0) return sum[0]; if (i == at.size()) return sum.back(); double w = at[i] - at[i - 1]; return w > 0 ? sum[i - 1] + (sum[i] - sum[i - 1]) * (x - at[i - 1]) / w : sum[i]; }
};

// Speed profile along the line, then the fewest vertices that keep both the shape and the timing.
static void finish(Path& o, std::vector<P> p, std::vector<float> v) {
  o.h = profile(p); const auto& c = CFG[o.mode]; std::vector<P> d; std::vector<float> lim; const double step = o.mode == BOAT || o.mode == CABLE ? 60 : 12; std::vector<uint8_t> corner;
  for (size_t i = 0; i + 1 < p.size(); i++) { double l = dist(p[i], p[i + 1]); if (l < .01) continue; int n = std::min(4000, std::max(1, int(std::ceil(l / step)))); for (int k = 0; k < n; k++) { d.push_back({p[i].x + (p[i + 1].x - p[i].x) * k / n, p[i].y + (p[i + 1].y - p[i].y) * k / n}); lim.push_back(v[i]); corner.push_back(k == 0); } }
  d.push_back(p.back()); lim.push_back(v.back()); size_t n = d.size(); if (n < 2) { d.push_back(d[0]); lim.push_back(1); n = 2; }
  std::vector<double> s(n, 0), t(n, 0), u(n); for (size_t i = 1; i < n; i++) s[i] = s[i - 1] + dist(d[i - 1], d[i]);
  for (size_t i = 0; i < n; i++) { u[i] = std::min(lim[i], i ? lim[i - 1] : lim[i]); if (i && i + 1 < n && c.lat < 9) { size_t a = i > 2 ? i - 2 : 0, b = std::min(n - 1, i + 2); double th = std::fabs(std::remainder(std::atan2(d[b].y - d[i].y, d[b].x - d[i].x) - std::atan2(d[i].y - d[a].y, d[i].x - d[a].x), 2 * M_PI)), R = (s[b] - s[a]) / 2 / std::max(th, 1e-4); u[i] = std::min(u[i], std::max(2.2, std::sqrt(c.lat * R))); } }
  // on rails: v = 4.6 * sqrt(R) km/h, measured over the way covered in about three seconds
  if (o.mode == TRAIN || o.mode == TRAM) { Heading h(p); for (size_t i = 0; i < n; i++) { u[i] = std::min(lim[i], i ? lim[i - 1] : lim[i]); double w = std::min(120., std::max(20., u[i] * 1.6)), k = std::fabs(h(s[i] + w) - h(s[i] - w)) / (2 * w); if (k > 1e-6) u[i] = std::min(u[i], std::max(2.2, std::sqrt(c.lat / k))); } }
  u[0] = u[n - 1] = .4; for (size_t i = 1; i < n; i++) u[i] = std::min(u[i], std::sqrt(u[i - 1] * u[i - 1] + 2 * c.acc * (s[i] - s[i - 1]))); for (size_t i = n - 1; i--;) u[i] = std::min(u[i], std::sqrt(u[i + 1] * u[i + 1] + 2 * c.acc * (s[i + 1] - s[i])));
  for (size_t i = 1; i < n; i++) t[i] = t[i - 1] + 2 * (s[i] - s[i - 1]) / (u[i] + u[i - 1]);
  o.len = s[n - 1]; o.tmin = t[n - 1]; std::vector<uint8_t> keep(n, 0); keep[0] = keep[n - 1] = 1; std::vector<std::pair<size_t, size_t>> st{{0, n - 1}};
  while (!st.empty()) { auto [a, b] = st.back(); st.pop_back(); if (b - a < 2) continue; double w = 0; size_t wi = a + 1; double dx = d[b].x - d[a].x, dy = d[b].y - d[a].y, L = std::hypot(dx, dy); if (L < 1e-6) { dx = 1; dy = 0; L = 1; } dx /= L; dy /= L;
    for (size_t k = a + 1; k < b; k++) { double f = (t[k] - t[a]) / (t[b] - t[a]), ex = d[k].x - (d[a].x + (d[b].x - d[a].x) * f), ey = d[k].y - (d[a].y + (d[b].y - d[a].y) * f), e = std::max(std::fabs(-ex * dy + ey * dx) / c.tolLat, std::fabs(ex * dx + ey * dy) / c.tolLon); if (e > w) { w = e; wi = k; } }
    if (w > 1) { keep[wi] = 1; st.push_back({a, wi}); st.push_back({wi, b}); } }
  for (size_t i = 0; i < n; i++) if (keep[i]) { o.p.push_back(d[i]); o.f.push_back(std::lround(t[i] / t[n - 1] * 65535)); }
}

int main(int argc, char** argv) {
  if (argc < 5) { std::cerr << "usage: matcher network.pbf stops.tsv patterns.tsv out_prefix [places.tsv]\n"; return 2; }
  auto T0 = std::chrono::steady_clock::now(); auto log = [&](const std::string& s) { std::cerr << "[" << std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - T0).count() / 1000. << "s] " << s << std::endl; };
  { using I = osmium::index::map::SparseMemArray<osmium::unsigned_object_id_type, osmium::Location>; I ix; osmium::handler::NodeLocationsForWays<I> lh{ix}; lh.ignore_errors(); Reader h; osmium::io::Reader rd{argv[1], osmium::osm_entity_bits::node | osmium::osm_entity_bits::way}; osmium::apply(rd, lh, h); rd.close(); }
  log("read map: rail " + std::to_string(raw[RAIL].size()) + ", road " + std::to_string(raw[ROAD].size()) + ", water " + std::to_string(raw[WATER].size()) + " ways, " + std::to_string(platforms.size()) + " platforms");
  { std::vector<std::thread> t; for (int i = 0; i < NETS; i++) t.emplace_back([i] { build(G[i], raw[i], i == RAIL ? 10 : INFINITY); }); for (auto& x : t) x.join(); } keep_left(G[RAIL]); log("graphs built");
  { Survey survey(argc > 6 ? argv[6] : ""); raise(G[RAIL], survey, [](size_t n, std::function<void(size_t)> fn) { std::atomic<size_t> i{0}; std::vector<std::thread> t; for (unsigned k = 0; k < std::max(1u, std::thread::hardware_concurrency()); k++) t.emplace_back([&] { for (size_t a; (a = i.fetch_add(64)) < n;) for (size_t j = a; j < std::min(n, a + 64); j++) fn(j); }); for (auto& x : t) x.join(); }); log("heights set"); }
  std::vector<std::string> uic; { std::ifstream f(argv[2]), places(argc > 5 ? argv[5] : ""); std::string l, at; while (at.clear(), std::getline(f, l)) { std::vector<std::string> c; std::stringstream s(l); std::string x; while (std::getline(s, x, '\t')) c.push_back(x); c.resize(4); Stop st{{std::stod(c[0]) * KX, std::stod(c[1]) * KY}, {}}; std::string pl = c[3]; st.track = std::atoi(pl.c_str()); uic.push_back(c[2]);
      if (std::getline(places, at)) { std::stringstream z(at); double lon, lat; while (z >> lon >> lat) { P p{lon * KX, lat * KY}; if (dist(p, st.p) < 1500) st.at.push_back(p); } if (!st.at.empty()) { st.p = st.at[0]; stops.push_back(st); continue; } }
      auto it = platforms.find(c[2] + "|" + pl); if (it == platforms.end()) { while (!pl.empty() && !std::isdigit((unsigned char)pl.back())) pl.pop_back(); it = platforms.find(c[2] + "|" + pl); } if (!c[2].empty() && it != platforms.end() && dist(it->second, st.p) < 600) { st.p = it->second; st.at = {st.p}; } else if (at == "?") { st.at = {st.p}; st.sure = false; } stops.push_back(st); } }
  { size_t n = 0, m = 0; std::unordered_map<std::string, std::vector<P>> station; for (size_t i = 0; i < stops.size(); i++) { Stop& s = stops[i]; if (s.track && (s.at.empty() || !s.sure)) n += numbered(G[RAIL], s); if (s.track && !uic[i].empty()) for (P a : s.at) { auto& l = station[uic[i]]; if (std::none_of(l.begin(), l.end(), [&](P b) { return dist(a, b) < 3; })) l.push_back(a); } }
    for (size_t i = 0; i < stops.size(); i++) if (!stops[i].track && stops[i].at.empty()) if (auto it = station.find(uic[i]); it != station.end()) { stops[i].any = it->second; m++; }
    log("platforms found by the number on the track " + std::to_string(n) + ", stops without a number " + std::to_string(m)); }
  struct Pat { int mode; std::vector<int> s; std::string way; }; std::vector<Pat> pats; { std::ifstream f(argv[3]); std::string l; while (std::getline(f, l)) { Pat p; size_t t = l.find('\t'); p.mode = std::stoi(l.substr(0, t)); size_t u = l.find('\t', t + 1); if (u != std::string::npos) p.way = l.substr(u + 1); std::stringstream s(l.substr(t + 1, u - t - 1)); std::string x; while (std::getline(s, x, ',')) p.s.push_back(std::stoi(x)); pats.push_back(p); } }
  unsigned NT = std::max(1u, std::thread::hardware_concurrency()); auto par = [&](size_t n, std::function<void(size_t, Search&)> fn) { std::atomic<size_t> i{0}; std::vector<std::thread> t; for (unsigned k = 0; k < NT; k++) t.emplace_back([&] { Search s; for (size_t j; (j = i++) < n;) fn(j, s); }); for (auto& x : t) x.join(); };
  std::map<std::pair<int, int>, int> ci; std::vector<std::pair<int, int>> ck; auto cid = [&](int m, int s) { auto r = ci.emplace(std::make_pair(m, s), ck.size()); if (r.second) ck.push_back({m, s}); return r.first->second; };
  struct Hop { int first, second; bool old; }; std::map<std::tuple<int, int, bool>, int> hi; std::vector<Hop> hk; std::vector<std::vector<int>> ph(pats.size());
  for (size_t i = 0; i < pats.size(); i++) for (size_t k = 0; k + 1 < pats[i].s.size(); k++) { Hop o{cid(pats[i].mode, pats[i].s[k]), cid(pats[i].mode, pats[i].s[k + 1]), k < pats[i].way.size() && pats[i].way[k] == '1'}; auto r = hi.emplace(std::make_tuple(o.first, o.second, o.old), hk.size()); if (r.second) hk.push_back(o); ph[i].push_back(r.first->second); }
  std::vector<std::vector<Cand>> C(ck.size()); std::vector<std::vector<float>> side(ck.size()); par(ck.size(), [&](size_t i, Search&) { C[i] = candidates(ck[i].first, stops[ck[i].second]); side[i] = left_side(ck[i].first, stops[ck[i].second], C[i]); }); log("stops " + std::to_string(ck.size()) + ", hops " + std::to_string(hk.size()));
  std::vector<std::vector<float>> M(hk.size());
  par(hk.size(), [&](size_t i, Search& s) { auto &A = C[hk[i].first], &B = C[hk[i].second]; if (A.empty() || B.empty() || hk[i].first == hk[i].second) return; M[i].assign(A.size() * 2 * B.size() * 2, INFINITY); s.old = hk[i].old; std::vector<float> c; float top = INFINITY, rev = CFG[ck[hk[i].first].first].reverse; for (size_t a = 0; a < A.size() * 2; a++) { s.run(ck[hk[i].first].first, A[a / 2], a & 1, B, c, -1, nullptr, top + 2 * rev + 60); top = std::min(top, *std::min_element(c.begin(), c.end())); std::copy(c.begin(), c.end(), M[i].begin() + a * B.size() * 2); } }); log("costs computed");
  // choose one consistent chain per pattern
  std::vector<std::vector<int64_t>> pick(pats.size());
  par(pats.size(), [&](size_t i, Search&) { auto& h = ph[i]; auto& c = CFG[pats[i].mode]; pick[i].assign(h.size(), -1); size_t k = 0;
    while (k < h.size()) { if (M[h[k]].empty() || *std::min_element(M[h[k]].begin(), M[h[k]].end()) == INFINITY) { k++; continue; }
      size_t e = k; std::vector<std::vector<float>> D; std::vector<std::vector<int>> B; auto& A0 = C[hk[h[k]].first]; std::vector<float> d(A0.size() * 2); for (size_t a = 0; a < d.size(); a++) d[a] = A0[a / 2].snap + side[hk[h[k]].first][a];
      std::vector<std::vector<int>> dep; for (; e < h.size() && !M[h[e]].empty(); e++) { auto& Bc = C[hk[h[e]].second]; size_t na = d.size(), nb = Bc.size() * 2; std::vector<float> s(na); std::vector<int> ds(na); for (size_t a = 0; a < na; a++) { float r = d[a ^ 1] + (e == k ? 0 : c.reverse); s[a] = d[a]; ds[a] = a; if (r < s[a]) { s[a] = r; ds[a] = a ^ 1; } }
        std::vector<float> nd(nb, INFINITY); std::vector<int> bk(nb, -1); for (size_t a = 0; a < na; a++) for (size_t b = 0; b < nb; b++) { float v = s[a] + M[h[e]][a * nb + b] + Bc[b / 2].snap + side[hk[h[e]].second][b]; if (v < nd[b]) { nd[b] = v; bk[b] = a; } } if (*std::min_element(nd.begin(), nd.end()) == INFINITY) break; B.push_back(bk); dep.push_back(ds); d = nd; }
      if (e == k) { k++; continue; } int b = std::min_element(d.begin(), d.end()) - d.begin(); for (size_t j = e; j-- > k;) { int a = B[j - k][b]; pick[i][j] = int64_t(a) * C[hk[h[j]].second].size() * 2 + b; b = dep[j - k][a]; } k = e; } });
  std::map<std::pair<int, int64_t>, int> ui; std::vector<std::pair<int, int64_t>> uk; for (size_t i = 0; i < pats.size(); i++) for (size_t k = 0; k < ph[i].size(); k++) { auto r = ui.emplace(std::make_pair(ph[i][k], pick[i][k]), uk.size()); if (r.second) uk.push_back(r.first->first); } log("chains chosen, unique paths " + std::to_string(uk.size()));
  std::vector<Path> out(uk.size()); std::atomic<int> none{0}; std::vector<std::vector<std::atomic<uint8_t>>> used; for (auto& g : G) used.emplace_back(g.E.size());
  // The way of every hop, and other tracks for trains that would meet head-on.
  auto way = [&](size_t i, int64_t pk, Search& s, std::vector<uint32_t>& es, const std::unordered_map<int32_t, float>* dear, const std::vector<int32_t>* key) { int h = uk[i].first; auto [ca, cb, old] = hk[h]; int m = ck[ca].first, nb = C[cb].size() * 2; std::vector<float> c; s.old = old; s.dear = dear; s.key = key; s.run(m, C[ca][pk / nb / 2], (pk / nb) & 1, C[cb], c, pk % nb, &es); s.dear = nullptr; };
  std::vector<std::vector<uint32_t>> track(uk.size());
  if (argc > 7) {
    Meets meets(G[RAIL]); meets.routes.resize(uk.size()); std::vector<std::function<bool(Search&, const std::unordered_map<int32_t, float>&, Meets::Route&)>> other(uk.size());
    // what a way costs in running time: here it does not matter which side it is on, and a loop is as good as the main track
    auto make = [&](size_t i, int64_t pk, const std::vector<uint32_t>& es) { int h = uk[i].first, nb = C[hk[h].second].size() * 2; const Cand &A = C[hk[h].first][pk / nb / 2], &B = C[hk[h].second][pk % nb / 2]; float lo = es[0] & 1 ? G[RAIL].E[A.e].len - A.off : A.off, hi = es.back() & 1 ? G[RAIL].E[B.e].len - B.off : B.off, cost = 0; for (size_t k = 0; k < es.size(); k++) { const Edge& E = G[RAIL].E[es[k] >> 1]; cost += ((k + 1 < es.size() ? E.len : hi) - (k ? 0 : lo)) / E.v * (std::min(E.mf, E.mr) > 2 ? 3 : 1) * (hk[h].old && E.v > NEW_LINE ? KEEP_OFF : 1); } return meets.route(es, lo, hi, cost); };
    par(uk.size(), [&](size_t i, Search& s) { auto [h, pk] = uk[i]; if (ck[hk[h].first].first != TRAIN || pk < 0) return; std::vector<uint32_t> es; way(i, pk, s, es, nullptr, nullptr); if (es.empty()) return; meets.routes[i] = make(i, pk, es); other[i] = [&, i](Search& z, const std::unordered_map<int32_t, float>& dear, Meets::Route& r) { std::vector<uint32_t> q; way(i, uk[i].second, z, q, &dear, &meets.key); if (q.empty()) return false; r = make(i, uk[i].second, q); return true; }; });
    std::ifstream f(argv[7]); std::string l; while (std::getline(f, l)) { std::stringstream z(l); int day, pat; float length; std::string times, x; z >> day >> pat >> length >> times; std::stringstream y(times); std::vector<float> t; while (std::getline(y, x, ',')) t.push_back(std::stof(x) * 60); if (pats[pat].mode != TRAIN) continue; size_t n = pats[pat].s.size(); if (t.size() != 2 * n) continue;
      Meets::Trip trip; trip.day = day; trip.half = length / 2; meets.days = std::max(meets.days, day + 1); for (size_t k = 0; k + 1 < n; k++) { int u = ui[{ph[pat][k], pick[pat][k]}]; trip.path.push_back(meets.routes[u].es.empty() ? -1 : u); }
      // the app lets trains leave as early in their minute as the ride allows, and arrive 40 seconds before
      trip.arr.resize(n); trip.dep.resize(n); trip.arr[0] = trip.dep[0] = t[1]; for (size_t k = 1; k < n; k++) { int u = trip.path[k - 1]; float least = 0; if (u >= 0) { auto& r = meets.routes[u]; for (size_t j = 0; j < r.v.size(); j++) least += (r.s[j + 1] - r.s[j]) / r.v[j]; least += 20; } float a = trip.dep[k - 1] + least; trip.dep[k] = std::max(t[2 * k + 1], std::min(a + 20, t[2 * k + 1] + 59)); trip.arr[k] = std::max(trip.dep[k - 1] + 10, t[2 * k + 1] > t[2 * k] ? std::max(t[2 * k], a) : k + 1 == n ? trip.dep[k] : std::max(trip.dep[k] - 40, std::min(a, trip.dep[k] - 10))); trip.dep[k] = std::max(trip.dep[k], trip.arr[k]); }
      meets.trips.push_back(std::move(trip)); }
    log("sample days " + std::to_string(meets.days) + ", trains " + std::to_string(meets.trips.size()));
    // Stops where trains may as well stand on the track beside, with the direction of travel: where the exact place is not
    // known, or the timetable has two trains in opposite directions at the same platform at the same time.
    std::map<std::pair<int, int>, std::vector<std::array<float, 3>>> calls; std::map<int, int> clash;
    for (auto& t : meets.trips) for (size_t k = 1; k < t.path.size(); k++) if (t.path[k - 1] >= 0 && t.path[k] >= 0) { int stop = hk[uk[t.path[k]].first].first; calls[{stop, t.day}].push_back({t.arr[k], t.dep[k], float(uk[t.path[k]].second / (C[hk[uk[t.path[k]].first].second].size() * 2) % 2)}); }
    for (auto& [at, l] : calls) { std::sort(l.begin(), l.end()); for (size_t i = 0; i < l.size(); i++) for (size_t j = i + 1; j < l.size() && l[j][0] < l[i][1] + 90; j++) if (l[i][2] != l[j][2]) clash[at.first]++; }
    std::map<std::tuple<int, int, int>, std::pair<std::vector<int>, std::vector<int>>> halts; std::map<std::tuple<int, int, int>, bool> fixed;
    for (size_t i = 0; i < pats.size(); i++) if (pats[i].mode == TRAIN) for (size_t k = 0; k <= ph[i].size(); k++) {
      int in = k && pick[i][k - 1] >= 0 ? ui[{ph[i][k - 1], pick[i][k - 1]}] : -1, on = k < ph[i].size() && pick[i][k] >= 0 ? ui[{ph[i][k], pick[i][k]}] : -1, stop = k ? hk[ph[i][k - 1]].second : hk[ph[i][0]].first;
      int b = in < 0 ? -1 : pick[i][k - 1] % (C[stop].size() * 2), a = on < 0 ? -1 : pick[i][k] / (C[hk[ph[i][k]].second].size() * 2);
      if (a >= 0 && b >= 0 && a != b) { for (int x : {a, b}) fixed[{stop, x / 2, x & 1}] = true; continue; }  // turns round here
      if (const int x = std::max(a, b); x >= 0 && (stops[ck[stop].second].at.empty() || !stops[ck[stop].second].sure || clash[stop] > 3)) { auto& [p, q] = halts[{stop, x / 2, x & 1}]; if (b >= 0 && std::find(p.begin(), p.end(), in) == p.end()) p.push_back(in); if (a >= 0 && std::find(q.begin(), q.end(), on) == q.end()) q.push_back(on); } }
    std::vector<Meets::Halt> places;
    for (auto& [n, ways] : halts) { if (fixed.count(n)) continue; auto [stop, c, d] = n; Meets::Halt o; o.in = ways.first; o.on = ways.second; o.own = 2 * c + d; double h0, h1; point(G[RAIL], C[stop][c], &h0);
      for (size_t k = 0; k < C[stop].size(); k++) { if (int(k) == c || std::fmod(C[stop][k].snap, SPARE) > std::fmod(C[stop][c].snap, SPARE) + 15) continue; point(G[RAIL], C[stop][k], &h1); double turn = std::fabs(std::remainder(h1 - h0, 2 * M_PI)); if (turn > .5 && turn < M_PI - .5) continue; o.others.push_back(2 * k + (turn > 1 ? d ^ 1 : d)); }
      if (!o.others.empty()) places.push_back(std::move(o)); }
    auto moved = [&](int p, int a, int b) { int nb = C[hk[uk[p].first].second].size() * 2; int64_t pk = uk[p].second; return int64_t(a >= 0 ? a : pk / nb) * nb + (b >= 0 ? b : pk % nb); };
    { size_t n = 0; for (auto& x : clash) n += x.second > 3; log("platforms with opposing trains at the same time " + std::to_string(n)); }
    log("stops where the track may change " + std::to_string(places.size()));
    meets.settle(par, other, places, [&](Search& z, int p, int a, int b, Meets::Route& r) { std::vector<uint32_t> q; int64_t pk = moved(p, a, b); way(p, pk, z, q, nullptr, nullptr); if (q.empty()) return false; r = make(p, pk, q); return true; }, [&](int p, int a, int b) { uk[p].second = moved(p, a, b); }, log);
    for (size_t i = 0; i < uk.size(); i++) track[i] = std::move(meets.routes[i].es);
  }
  par(uk.size(), [&](size_t i, Search& s) { auto [h, pk] = uk[i]; auto [ca, cb, old] = hk[h]; int m = ck[ca].first; s.old = old; Path& o = out[i]; o.mode = m; o.straight = 0; const Graph& g = G[CFG[m].net]; std::vector<P> p; std::vector<float> v;
    if (pk >= 0) { auto &A = C[ca], &B = C[cb]; int nb = B.size() * 2, a = pk / nb, b = pk % nb; std::vector<uint32_t> es = track[i]; if (es.empty()) way(i, pk, s, es, nullptr, nullptr);
      for (size_t k = 0; k < es.size(); k++) { const Edge& E = g.E[es[k] >> 1]; bool r = es[k] & 1; used[CFG[m].net][es[k] >> 1] |= 1 << m; std::vector<P> q(&g.pts[E.g0], &g.pts[E.g0] + E.gn); if (r) std::reverse(q.begin(), q.end()); float lo = 0, hi = E.len; if (k == 0) lo = r ? E.len - A[a / 2].off : A[a / 2].off; if (k + 1 == es.size()) hi = r ? E.len - B[b / 2].off : B[b / 2].off;
        if (m == TRAIN) o.parts.push_back({es[k], lo, hi});
        float w = 0; auto add = [&](P x) { if (p.empty() || dist(p.back(), x) > .02) { p.push_back(x); v.push_back(E.v); } else v.back() = E.v; }; for (size_t j = 0; j + 1 < q.size(); j++) { float l = dist(q[j], q[j + 1]); auto lerp = [&](float z) { return mix(q[j], q[j + 1], l > 0 ? (z - w) / l : 0); }; if (w + l >= lo && w <= hi) { add(lerp(std::max(lo, w))); add(lerp(std::min(hi, w + l))); } w += l; } } }
    if (p.size() < 2) { P a = stops[ck[ca].second].p, b = stops[ck[cb].second].p; float mx = m == BOAT ? 25000 : m == BUS ? 3000 : m == TRAIN ? 4000 : 9000; if (dist(a, b) > mx || (m != CABLE && m != BOAT && m != FUNI && (C[ca].empty() || C[cb].empty()))) { o.mode = 255; none++; return; } p = {a, b}; float sp[] = {15, 8, 9, 6, 5, 6}; v = {sp[m], sp[m]}; o.straight = 1; }
    finish(o, p, v); });
  size_t verts = 0; { std::ofstream f(std::string(argv[4]) + ".paths", std::ios::binary); uint32_t n = out.size(); f.write((char*)&n, 4); for (auto& o : out) { uint32_t k = o.p.size(); verts += k; f.write((char*)&o.mode, 1); f.write((char*)&o.straight, 1); uint16_t z = 0; f.write((char*)&z, 2); f.write((char*)&o.len, 4); f.write((char*)&o.tmin, 4); f.write((char*)&k, 4); for (auto& q : o.p) { int32_t c[2] = {int32_t(std::lround(q.x / KX * 1e6)), int32_t(std::lround(q.y / KY * 1e6))}; f.write((char*)c, 8); } f.write((char*)o.f.data(), 2 * k); } }
  // Which blocks every train path runs over. A block is the track between two places where used tracks join, so trains
  // that are on the same block in opposite directions at the same time would meet head-on.
  { const Graph& g = G[RAIL]; size_t N = g.E.size(); std::vector<uint8_t> deg(g.head.size(), 0), flip(N, 0); std::vector<int32_t> block(N, -1); int32_t blocks = 0; const uint32_t END = UINT32_MAX;
    auto on = [&](uint32_t e) { return used[RAIL][e] & (1 << TRAIN); };
    for (size_t e = 0; e < N; e++) if (on(e)) for (uint32_t n : {g.E[e].a, g.E[e].b}) if (deg[n] < 9) deg[n]++;
    auto next = [&](uint32_t d) { uint32_t n = (d & 1) ? g.E[d >> 1].a : g.E[d >> 1].b; if (deg[n] == 2) for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) if (g.adj[i] >> 1 != d >> 1 && on(g.adj[i] >> 1)) return g.adj[i]; return END; };
    for (uint32_t e = 0; e < N; e++) { if (!on(e) || block[e] >= 0) continue; uint32_t d = 2 * e + 1; for (uint32_t o; (o = next(d)) != END && o >> 1 != e;) d = o; for (d ^= 1; d != END && block[d >> 1] < 0; d = next(d)) { block[d >> 1] = blocks; flip[d >> 1] = d & 1; } blocks++; }
    std::ofstream f(std::string(argv[4]) + ".parts", std::ios::binary);
    for (auto& o : out) { std::vector<std::pair<int32_t, float>> q; float at = 0; if (o.mode != 255 && !o.straight) for (auto& p : o.parts) { int32_t k = block[p.d >> 1] * 2 + ((p.d & 1) ^ flip[p.d >> 1]); at += p.to - p.from; if (!q.empty() && q.back().first == k) q.back().second = at; else q.push_back({k, at}); }
      uint32_t k = q.size(); f.write((char*)&k, 4); f.write((char*)q.data(), k * 8); }
    log("track blocks " + std::to_string(blocks)); }
  { std::ofstream f(std::string(argv[4]) + ".patterns", std::ios::binary); for (size_t i = 0; i < pats.size(); i++) for (size_t k = 0; k < ph[i].size(); k++) { int32_t u = ui[{ph[i][k], pick[i][k]}]; if (out[u].mode == 255) u = -1; f.write((char*)&u, 4); } }
  std::vector<std::vector<P>> all;
  { std::ofstream f(std::string(argv[4]) + ".tails", std::ios::binary); std::map<std::tuple<int, int, int>, int> id; std::vector<int32_t> ends;
    auto get = [&](int stop, int cand, int dir) { auto r = id.emplace(std::make_tuple(stop, cand, dir), all.size()); if (r.second) { int m = ck[stop].first; all.push_back(tail(G[CFG[m].net], m, C[stop][cand], dir, m == TRAIN ? 215 : 45)); } return r.first->second; };
    for (size_t i = 0; i < uk.size(); i++) { auto [h, pk] = uk[i]; int m = ck[hk[h].first].first; if (pk < 0 || out[i].mode == 255 || out[i].straight || (m != TRAIN && m != TRAM && m != FUNI)) { ends.push_back(-1); ends.push_back(-1); continue; }
      int nb = C[hk[h].second].size() * 2, a = pk / nb, b = pk % nb; ends.push_back(get(hk[h].first, a / 2, (a & 1) ^ 1)); ends.push_back(get(hk[h].second, b / 2, b & 1)); }
    uint32_t n = all.size(), total = 0; f.write((char*)&n, 4); for (auto& raw : all) { auto t = thin(raw, .1); uint32_t k = t.size(); total += k; f.write((char*)&k, 4); for (auto& q : t) { int32_t c[2] = {int32_t(std::lround(q.x / KX * 1e6)), int32_t(std::lround(q.y / KY * 1e6))}; f.write((char*)c, 8); } } f.write((char*)ends.data(), 4 * ends.size()); log("tails " + std::to_string(n) + ", vertices " + std::to_string(total)); }
  { std::ofstream f(std::string(argv[4]) + ".heights", std::ios::binary); size_t total = 0; auto put = [&](const std::vector<Knot>& h) { uint32_t k = h.size(); total += k; f.write((char*)&k, 4); for (auto& q : h) { int32_t c[3] = {int32_t(std::lround(q.s * 100)), std::isnan(q.z) ? INT32_MIN : int32_t(std::lround(q.z * 100)), q.kind}; f.write((char*)c, 12); } };
    for (auto& o : out) put(o.h); for (auto& t : all) put(profile(t)); log("height profiles, points " + std::to_string(total)); }
  { std::ofstream f(std::string(argv[4]) + ".tracks", std::ios::binary); std::vector<uint8_t> busy(G[RAIL].E.size()); for (size_t i = 0; i < busy.size(); i++) busy[i] = used[RAIL][i] != 0; log("track strings " + std::to_string(strings(G[RAIL], busy, f))); }
  // the lines actually used by trains, trams, boats and funiculars, for drawing the network
  { std::ofstream f(std::string(argv[4]) + ".lines", std::ios::binary); for (int n : {RAIL, WATER}) for (size_t i = 0; i < G[n].E.size(); i++) { if (!used[n][i]) continue; const Edge& e = G[n].E[i]; const P* p = &G[n].pts[e.g0]; std::vector<uint8_t> keep(e.gn, 0); keep[0] = keep[e.gn - 1] = 1; std::vector<std::pair<int, int>> st{{0, int(e.gn) - 1}};
      while (!st.empty()) { auto [a, b] = st.back(); st.pop_back(); double w = 1.5, dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, L = std::max(1e-6, std::hypot(dx, dy)); int wi = -1; for (int k = a + 1; k < b; k++) { double q = std::fabs((p[k].x - p[a].x) * dy - (p[k].y - p[a].y) * dx) / L; if (q > w) { w = q; wi = k; } } if (wi > 0) { keep[wi] = 1; st.push_back({a, wi}); st.push_back({wi, b}); } }
      uint32_t k = std::count(keep.begin(), keep.end(), 1), h = used[n][i] | (k << 8); f.write((char*)&h, 4); for (uint32_t j = 0; j < e.gn; j++) if (keep[j]) { int32_t c[2] = {int32_t(std::lround(p[j].x / KX * 1e5)), int32_t(std::lround(p[j].y / KY * 1e5))}; f.write((char*)c, 8); } } }
  log("done, vertices " + std::to_string(verts) + ", outside map " + std::to_string(none.load()));
}
