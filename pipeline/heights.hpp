// Real heights for the railway graph, from the surveyed tracks of swissTLM3D (see survey.py).
//
// Every point of a mapped track takes the height of the surveyed track beside it that runs in the same
// direction and is of the same kind (tunnel, bridge, tram ...). Gaps are bridged along the track, and the
// result is smoothed a little, because surveyed heights scatter by some decimetres and trains must not bounce.
// Points far from any survey (abroad) keep z = NaN; the app places them on the terrain.
#pragma once

struct Segment { double x0, y0, z0, x1, y1, z1; int32_t structure, railway; };
struct Knot { float s, z; uint8_t kind; };  // distance along a line, height, structure from here on

enum Railway { BAHN, TRAM_LINE, METRO, FUNICULAR, RACK };

// Steepest gradient a railway of this kind can have. Pilatus climbs 48 %, the steepest tram and adhesion lines 8 %.
static float steepest(uint8_t cls, bool rack) { return cls == C_FUNI ? 1.3f : rack ? .5f : .13f; }

class Survey {
  std::vector<Segment> seg;
  std::unordered_map<uint64_t, std::vector<uint32_t>> grid;
  static constexpr double CELL = 40, REACH = 9;

 public:
  explicit Survey(const std::string& file) {
    std::ifstream f(file, std::ios::binary | std::ios::ate);
    seg.resize(f ? size_t(f.tellg()) / sizeof(Segment) : 0);
    f.seekg(0);
    f.read((char*)seg.data(), seg.size() * sizeof(Segment));
    for (uint32_t i = 0; i < seg.size(); i++) {
      const Segment& s = seg[i];
      int x0 = std::floor((std::min(s.x0, s.x1) - REACH) / CELL), x1 = std::floor((std::max(s.x0, s.x1) + REACH) / CELL);
      int y0 = std::floor((std::min(s.y0, s.y1) - REACH) / CELL), y1 = std::floor((std::max(s.y0, s.y1) + REACH) / CELL);
      for (int x = x0; x <= x1; x++) for (int y = y0; y <= y1; y++) grid[Graph::key(x, y)].push_back(i);
    }
  }
  bool empty() const { return seg.empty(); }

  // Height and structure of the best surveyed track at p; returns the mismatch, INFINITY if there is none.
  float at(P p, double heading, uint8_t cls, float& z, uint8_t& kind, bool& rack) const {
    auto cell = grid.find(Graph::key(std::floor(p.x / CELL), std::floor(p.y / CELL)));
    float best = INFINITY;
    if (cell == grid.end()) return best;
    for (uint32_t i : cell->second) {
      const Segment& s = seg[i];
      double dx = s.x1 - s.x0, dy = s.y1 - s.y0, l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) continue;
      double t = std::clamp(((p.x - s.x0) * dx + (p.y - s.y0) * dy) / l2, 0., 1.), d = std::hypot(s.x0 + t * dx - p.x, s.y0 + t * dy - p.y);
      if (d > REACH) continue;
      double turn = std::fabs(std::sin(std::atan2(dy, dx) - heading));
      if (turn > .5) continue;
      bool under = p.kind == TUNNEL, tunnel = s.structure == TUNNEL || s.structure == GALLERY, street = cls == C_TRAM;
      float cost = d + 8 * turn + (under != tunnel ? 5 : 0) + ((p.kind == BRIDGE) != (s.structure == BRIDGE) ? 2 : 0) + (street != (s.railway == TRAM_LINE) ? 2 : 0) + ((cls == C_FUNI) != (s.railway == FUNICULAR) ? 3 : 0);
      if (cost < best) { best = cost; z = s.z0 + t * (s.z1 - s.z0); kind = s.structure; rack = s.railway == RACK; }
    }
    return best;
  }
};

static void raise(Graph& g, const Survey& survey, const std::function<void(size_t, std::function<void(size_t)>)>& each) {
  if (survey.empty()) return;
  const size_t N = g.head.size() - 1, M = g.E.size();
  std::vector<float> cost(g.pts.size(), INFINITY);
  std::vector<uint8_t> rack(M, 0);
  each(M, [&](size_t i) {
    const Edge& e = g.E[i];
    P* p = &g.pts[e.g0];
    for (uint32_t k = 0; k < e.gn; k++) {
      P a = p[k ? k - 1 : 0], b = p[std::min(k + 1, e.gn - 1)];
      float z = NAN; uint8_t kind = p[k].kind; bool cog = false;
      float c = survey.at(p[k], std::atan2(b.y - a.y, b.x - a.x), e.cls, z, kind, cog);
      if (c < 13) { cost[e.g0 + k] = c; p[k].z = z; p[k].kind = kind; rack[i] |= cog; }
    }
  });

  // heights that no railway could follow belong to another level: drop the worse match of each pair
  auto plausible = [&](size_t i) {
    const Edge& e = g.E[i];
    P* p = &g.pts[e.g0];
    for (bool again = true; again;) {
      again = false;
      for (uint32_t k = 0, last = UINT32_MAX; k < e.gn; k++) {
        if (std::isnan(p[k].z)) continue;
        if (last != UINT32_MAX) {
          double run = 0;
          for (uint32_t j = last; j < k; j++) run += dist(p[j], p[j + 1]);
          if (std::fabs(p[k].z - p[last].z) > 1 + steepest(e.cls, rack[i]) * run) {
            uint32_t bad = cost[e.g0 + k] > cost[e.g0 + last] ? k : last;
            p[bad].z = NAN; cost[e.g0 + bad] = INFINITY; again = true;
            if (bad == k) continue;
          }
        }
        last = k;
      }
    }
  };
  each(M, plausible);

  // one height per junction: the best match among the tracks that meet there
  std::vector<float> node(N, NAN), sure(N, INFINITY);
  auto end = [&](const Edge& e, int side) { return e.g0 + (side ? e.gn - 1 : 0); };
  for (const Edge& e : g.E) for (int side : {0, 1}) {
    uint32_t n = side ? e.b : e.a, k = end(e, side);
    if (!std::isnan(g.pts[k].z) && cost[k] < sure[n]) { sure[n] = cost[k]; node[n] = g.pts[k].z; }
  }

  for (const Edge& e : g.E) for (int side : {0, 1}) { uint32_t n = side ? e.b : e.a, k = end(e, side); g.pts[k].z = node[n]; cost[k] = sure[n]; }
  each(M, plausible);
  for (const Edge& e : g.E) for (int side : {0, 1}) if (std::isnan(g.pts[end(e, side)].z)) node[side ? e.b : e.a] = NAN;

  // junctions without a height: spread from known neighbours, at most 3 km along the track
  struct Link { uint32_t to; float len, z; };  // z: a known height on the way, else NaN and "to" is the next junction
  std::vector<std::vector<Link>> link(N);
  for (const Edge& e : g.E) for (int side : {0, 1}) {
    uint32_t n = side ? e.b : e.a;
    if (!std::isnan(node[n])) continue;
    double run = 0; Link l{side ? e.a : e.b, e.len, NAN};
    for (uint32_t j = 1; j < e.gn; j++) {
      uint32_t k = side ? e.g0 + e.gn - 1 - j : e.g0 + j, before = side ? k + 1 : k - 1;
      run += dist(g.pts[k], g.pts[before]);
      if (!std::isnan(g.pts[k].z)) { l.len = run; l.z = g.pts[k].z; break; }
    }
    link[n].push_back(l);
  }
  std::vector<float> away(N, INFINITY);
  std::priority_queue<std::pair<float, uint32_t>, std::vector<std::pair<float, uint32_t>>, std::greater<>> q;
  for (uint32_t n = 0; n < N; n++) for (auto& l : link[n]) {
    float d = !std::isnan(l.z) || !std::isnan(node[l.to]) ? l.len : INFINITY;
    if (d < away[n]) { away[n] = d; q.push({d, n}); }
  }
  std::vector<uint32_t> order;
  std::vector<uint8_t> open(N, 1);
  while (!q.empty()) {
    auto [d, n] = q.top(); q.pop();
    if (!open[n] || d > 3000) continue;
    open[n] = 0; order.push_back(n);
    double sum = 0, weight = 0;
    for (auto& l : link[n]) {
      float z = std::isnan(l.z) ? node[l.to] : l.z, w = 1 / std::max(1.f, l.len);
      if (!std::isnan(z)) { sum += w * z; weight += w; } else if (d + l.len < away[l.to]) { away[l.to] = d + l.len; q.push({d + l.len, l.to}); }
    }
    if (weight > 0) node[n] = sum / weight;
  }
  for (int round = 0; round < 400; round++) for (uint32_t n : order) {
    double sum = 0, weight = 0;
    for (auto& l : link[n]) { float z = std::isnan(l.z) ? node[l.to] : l.z, w = 1 / std::max(1.f, l.len); if (!std::isnan(z)) { sum += w * z; weight += w; } }
    if (weight > 0) node[n] = sum / weight;
  }

  // along each track: bridge the gaps
  each(M, [&](size_t i) {
    const Edge& e = g.E[i];
    P* p = &g.pts[e.g0];
    p[0].z = node[e.a]; p[e.gn - 1].z = node[e.b];
    for (uint32_t k = 0; k < e.gn;) {
      if (!std::isnan(p[k].z)) { k++; continue; }
      uint32_t to = k; while (to < e.gn && std::isnan(p[to].z)) to++;
      if (k == 0 || to == e.gn) { k = to; continue; }
      double whole = 0, run = 0;
      for (uint32_t j = k - 1; j < to; j++) whole += dist(p[j], p[j + 1]);
      for (uint32_t j = k; j < to; j++) { run += dist(p[j - 1], p[j]); p[j].z = p[k - 1].z + (p[to].z - p[k - 1].z) * run / whole; }
      k = to;
    }
  });

  // smooth: every point moves towards the line between its neighbours, about 30 m to each side
  std::vector<float> now(g.pts.size()), next(g.pts.size());
  for (size_t i = 0; i < now.size(); i++) now[i] = g.pts[i].z;
  std::vector<double> sum(N), weight(N);
  for (int round = 0; round < 12; round++) {
    each(M, [&](size_t i) {
      const Edge& e = g.E[i];
      const P* p = &g.pts[e.g0]; const float* z = &now[e.g0]; float* out = &next[e.g0];
      for (uint32_t k = 1; k + 1 < e.gn; k++) {
        double a = std::max(.5, dist(p[k - 1], p[k])), b = std::max(.5, dist(p[k], p[k + 1])), line = (z[k - 1] * b + z[k + 1] * a) / (a + b), pull = .5 * std::min(1., a * b / 100);
        out[k] = z[k] + pull * (line - z[k]);
      }
    });
    std::fill(sum.begin(), sum.end(), 0); std::fill(weight.begin(), weight.end(), 0);
    for (const Edge& e : g.E) {
      auto add = [&](uint32_t n, uint32_t at, uint32_t beside) { double w = 1 / std::max(.5, dist(g.pts[at], g.pts[beside])); if (!std::isnan(now[beside])) { sum[n] += w * now[beside]; weight[n] += w; } };
      add(e.a, e.g0, e.g0 + 1); add(e.b, e.g0 + e.gn - 1, e.g0 + e.gn - 2);
    }
    for (uint32_t n = 0; n < N; n++) if (g.head[n + 1] - g.head[n] > 1 && weight[n] > 0 && !std::isnan(node[n])) node[n] += .3 * (sum[n] / weight[n] - node[n]);
    for (const Edge& e : g.E) { next[e.g0] = node[e.a]; next[e.g0 + e.gn - 1] = node[e.b]; }
    now.swap(next);
  }
  for (size_t i = 0; i < now.size(); i++) g.pts[i].z = now[i];
}

// The fewest points that keep a height profile within some decimetres and mark where structures change.
static std::vector<Knot> profile(const std::vector<P>& p, float tolerance = .3f) {
  std::vector<double> s(p.size(), 0);
  for (size_t i = 1; i < p.size(); i++) s[i] = s[i - 1] + dist(p[i - 1], p[i]);
  std::vector<uint8_t> keep(p.size(), 0);
  auto known = [&](size_t i) { return !std::isnan(p[i].z); };
  for (size_t i = 0; i < p.size(); i++) keep[i] = i == 0 || i + 1 == p.size() || p[i].kind != p[i - 1].kind || known(i) != known(i - 1) || known(i) != known(i + 1);
  std::vector<std::pair<size_t, size_t>> todo;
  for (size_t a = 0, i = 1; i < p.size(); i++) if (keep[i]) { if (known(a) && known(i)) todo.push_back({a, i}); a = i; }
  while (!todo.empty()) {
    auto [a, b] = todo.back(); todo.pop_back();
    double worst = tolerance; size_t at = 0;
    for (size_t k = a + 1; k < b; k++) { double e = std::fabs(p[k].z - (p[a].z + (p[b].z - p[a].z) * (s[k] - s[a]) / std::max(1e-6, s[b] - s[a]))); if (e > worst) { worst = e; at = k; } }
    if (at) { keep[at] = 1; todo.push_back({a, at}); todo.push_back({at, b}); }
  }
  std::vector<Knot> out;
  for (size_t i = 0; i < p.size(); i++) if (keep[i]) out.push_back({float(s[i]), p[i].z, p[i].kind});
  return out;
}

// Writes all tracks for drawing: edges joined into long strings that run on straight through the switches.
// Per string: points (u32), class | service << 8 | wire << 16 | used << 24 (u32), gauge in mm (u32),
// then x, y (float64), z (float32), structure (int32) per point.
static size_t strings(const Graph& g, const std::vector<uint8_t>& busy, std::ostream& f) {
  const size_t N = g.head.size() - 1, M = g.E.size();
  std::vector<uint32_t> after(2 * M, UINT32_MAX);  // the directed edge that continues a directed edge
  auto alike = [&](uint32_t a, uint32_t b) { const Edge &x = g.E[a >> 1], &y = g.E[b >> 1]; return x.cls == y.cls && x.gauge == y.gauge && x.wire == y.wire && x.service == y.service && busy[a >> 1] == busy[b >> 1]; };
  for (size_t n = 0; n < N; n++) {
    std::vector<std::tuple<float, uint32_t, uint32_t>> pairs;
    for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) for (uint32_t j = i + 1; j < g.head[n + 1]; j++) {
      uint32_t in = g.adj[i] ^ 1, out = g.adj[j];
      float turn = std::fabs(std::remainder(g.hb[out] - g.he[in], float(2 * M_PI)));
      if (in != out && turn < .3f && alike(in, out)) pairs.push_back({turn, in, out});
    }
    std::sort(pairs.begin(), pairs.end());
    for (auto [turn, in, out] : pairs) if (after[in] == UINT32_MAX && after[out ^ 1] == UINT32_MAX) { after[in] = out; after[out ^ 1] = in ^ 1; }
  }
  std::vector<uint8_t> done(M, 0);
  size_t count = 0;
  auto write = [&](uint32_t d) {
    const Edge& e0 = g.E[d >> 1];
    std::vector<P> p;
    for (; d != UINT32_MAX && !done[d >> 1]; d = after[d]) {
      done[d >> 1] = 1;
      const Edge& e = g.E[d >> 1];
      std::vector<P> q(&g.pts[e.g0], &g.pts[e.g0] + e.gn);
      if (d & 1) std::reverse(q.begin(), q.end());
      p.insert(p.end(), q.begin() + (p.empty() ? 0 : 1), q.end());
    }
    std::vector<double> s(p.size(), 0);
    for (size_t i = 1; i < p.size(); i++) s[i] = s[i - 1] + dist(p[i - 1], p[i]);
    std::vector<uint8_t> keep(p.size(), 0);
    for (size_t i = 0; i < p.size(); i++) keep[i] = i == 0 || i + 1 == p.size() || p[i].kind != p[i - 1].kind || std::isnan(p[i].z) != std::isnan(p[i - 1].z);
    std::vector<std::pair<size_t, size_t>> todo;
    for (size_t a = 0, i = 1; i < p.size(); i++) if (keep[i]) { todo.push_back({a, i}); a = i; }
    while (!todo.empty()) {
      auto [a, b] = todo.back(); todo.pop_back();
      double worst = 1, dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, l = std::max(1e-6, std::hypot(dx, dy)); size_t at = 0;
      for (size_t k = a + 1; k < b; k++) {
        double w = std::fabs((p[k].x - p[a].x) * dy - (p[k].y - p[a].y) * dx) / l / .05, h = std::fabs(p[k].z - (p[a].z + (p[b].z - p[a].z) * (s[k] - s[a]) / (s[b] - s[a]))) / .1;
        if (h > w) w = h;
        if (w > worst) { worst = w; at = k; }
      }
      if (at) { keep[at] = 1; todo.push_back({a, at}); todo.push_back({at, b}); }
    }
    uint32_t head[3] = {uint32_t(std::count(keep.begin(), keep.end(), 1)), uint32_t(e0.cls | e0.service << 8 | e0.wire << 16 | busy[&e0 - g.E.data()] << 24), e0.gauge};
    f.write((char*)head, 12);
    for (size_t i = 0; i < p.size(); i++) if (keep[i]) { f.write((char*)&p[i].x, 16); f.write((char*)&p[i].z, 4); int32_t kind = p[i].kind; f.write((char*)&kind, 4); }
    count++;
  };
  for (uint32_t d = 0; d < 2 * M; d++) if (!done[d >> 1] && after[d ^ 1] == UINT32_MAX) write(d);
  for (uint32_t d = 0; d < 2 * M; d += 2) if (!done[d >> 1]) write(d);  // closed loops
  return count;
}
