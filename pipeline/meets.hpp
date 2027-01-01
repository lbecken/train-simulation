// Gives trains that meet in opposite directions different tracks wherever there are two.
//
// The matcher finds the cheapest track for every hop on its own, so opposing trains can end up on the same one of
// several parallel tracks. Here all trains of a few sample days run by the timetable. Where two of them would be on the
// same block in opposite directions at the same time, other tracks between the same two stopping places are tried, and
// a change is kept if fewer conflicts are left over in total. Trains that follow each other too closely count as well.
// Conflicts of a few seconds weigh little: the app settles them by the seconds the timetable leaves open.

struct Meets {
  static constexpr float PAD = 28;        // the distance a train keeps to a switch, metres
  static constexpr float DEAR = .001f;    // what a second more on the way counts for each train, compared to a conflict
  static constexpr float LONGER = 60;     // seconds that another way may take longer
  static constexpr float PIECE = 100;     // speed is followed in pieces of this length
  struct Seg { int32_t key; float s0, s1; };  // directed block, from and to metre of the hop
  struct Route { std::vector<uint32_t> es; std::vector<Seg> seg; std::vector<float> s, v; float cost = 0, least = 0; std::map<int, std::vector<float>> at; };
  struct Trip { int day; float half; std::vector<int> path; std::vector<float> arr, dep; };
  struct On { int32_t key; int h0, h1; float s0, s1, a, b; };  // a train on a block: from, to, time in, time out
  struct Use { float a, b; int trip, j; };
  struct Conflict { int trip, i, j; float w; };  // with another train, on these blocks of the two
  struct Halt { std::vector<int> in, on; int own; std::vector<int> others; };  // paths to and from a stop on one track, and the tracks beside it

  const Graph& g; std::vector<int32_t> key;  // directed block of every directed edge
  std::vector<Route> routes; std::vector<Trip> trips; std::vector<std::vector<On>> on; std::vector<std::vector<int>> users;
  int days = 0; std::vector<std::vector<Use>> uses; std::vector<float> longest;

  explicit Meets(const Graph& graph) : g(graph), key(2 * graph.E.size(), -1) {
    // blocks: track between two nodes where more than two tracks join
    size_t N = g.E.size(); int32_t blocks = 0; const uint32_t END = UINT32_MAX;
    auto next = [&](uint32_t d) { uint32_t n = (d & 1) ? g.E[d >> 1].a : g.E[d >> 1].b; if (g.head[n + 1] - g.head[n] == 2) for (uint32_t i = g.head[n]; i < g.head[n + 1]; i++) if (g.adj[i] >> 1 != d >> 1) return g.adj[i]; return END; };
    for (uint32_t e = 0; e < N; e++) {
      if (key[2 * e] >= 0) continue;
      uint32_t d = 2 * e + 1;
      for (uint32_t o; (o = next(d)) != END && o >> 1 != e;) d = o;
      for (d ^= 1; d != END && key[d] < 0; d = next(d)) { key[d] = 2 * blocks; key[d ^ 1] = 2 * blocks + 1; }
      blocks++;
    }
    longest.assign(blocks, 0);
  }

  /** Blocks and speed limits along a chain of directed edges, from `lo` metres into the first to `hi` metres into the last. */
  Route route(const std::vector<uint32_t>& es, float lo, float hi, float cost) const {
    Route r; r.es = es; r.cost = cost; r.s = {0}; float at = 0;
    for (size_t k = 0; k < es.size(); k++) {
      const Edge& E = g.E[es[k] >> 1]; float from = k ? 0 : lo, to = k + 1 < es.size() ? E.len : hi, l = std::max(0.f, to - from);
      if (!r.seg.empty() && r.seg.back().key == key[es[k]]) r.seg.back().s1 = at + l; else r.seg.push_back({key[es[k]], at, at + l});
      int n = std::max(1, int(std::ceil(l / PIECE))); for (int i = 1; i <= n; i++) { r.s.push_back(at + l * i / n); r.v.push_back(std::min(E.v, CFG[TRAIN].vmax)); }
      r.least += l / std::max(1.f, std::min(E.v, CFG[TRAIN].vmax)); at += l;
    }
    return r;
  }

  /** Seconds after departure at the end of every piece, for a ride of `ride` seconds. */
  const std::vector<float>& timed(Route& r, float ride) const {
    auto [it, fresh] = r.at.emplace(int(std::lround(ride)), std::vector<float>()); if (!fresh) return it->second;
    size_t n = r.v.size(); std::vector<float>& t = it->second; t.assign(n + 1, 0);
    auto run = [&](float top) {
      std::vector<float> u(n + 1); const float acc = CFG[TRAIN].acc; u[0] = u[n] = .4f;
      for (size_t i = 1; i < n; i++) u[i] = std::min({r.v[i - 1], r.v[i], top});
      for (size_t i = 1; i <= n; i++) u[i] = std::min(u[i], std::sqrt(u[i - 1] * u[i - 1] + 2 * acc * (r.s[i] - r.s[i - 1])));
      for (size_t i = n; i--;) u[i] = std::min(u[i], std::sqrt(u[i + 1] * u[i + 1] + 2 * acc * (r.s[i + 1] - r.s[i])));
      for (size_t i = 0; i < n; i++) {
        float l = r.s[i + 1] - r.s[i], top2 = std::min(r.v[i], top), peak = std::min(top2, std::sqrt((u[i] * u[i] + u[i + 1] * u[i + 1]) / 2 + acc * l));
        float ramp = (2 * peak * peak - u[i] * u[i] - u[i + 1] * u[i + 1]) / (2 * acc);
        t[i + 1] = t[i] + (2 * peak - u[i] - u[i + 1]) / acc + std::max(0.f, l - ramp) / std::max(.4f, peak);
      }
      return t[n];
    };
    float all = run(99);
    if (all < ride) { float slow = .4f, fast = 70; for (int k = 0; k < 14; k++) { float v = (slow + fast) / 2; if (run(v) > ride) slow = v; else fast = v; } all = run(fast); }
    if (all > 0) for (float& x : t) x *= ride / all;
    return t;
  }

  bool joins(const Trip& t, size_t h) const { int p = t.path[h], q = t.path[h + 1]; return p >= 0 && q >= 0 && !routes[p].es.empty() && !routes[q].es.empty() && routes[p].es.back() == routes[q].es.front(); }

  /** When the middle of a train passes metre `s` of a hop, which may lie before its start or after its end. */
  float when(const Trip& t, size_t h, float s) {
    Route& r = routes[t.path[h]];
    if (s < 0) { if (h == 0 || !joins(t, h - 1)) return h ? t.arr[h] : t.dep[0]; return when(t, h - 1, std::max(0.f, routes[t.path[h - 1]].s.back() + s)); }
    if (s > r.s.back()) { if (h + 1 >= t.path.size() || !joins(t, h)) return h + 1 < t.path.size() ? t.dep[h + 1] : t.arr[h + 1]; return when(t, h + 1, std::min(s - r.s.back(), routes[t.path[h + 1]].s.back())); }
    const auto& at = timed(r, t.arr[h + 1] - t.dep[h]); size_t i = std::min(r.v.size(), std::max<size_t>(1, std::lower_bound(r.s.begin(), r.s.end(), s) - r.s.begin())); float l = r.s[i] - r.s[i - 1];
    return t.dep[h] + at[i - 1] + (l > 0 ? (at[i] - at[i - 1]) * (s - r.s[i - 1]) / l : 0);
  }

  /** Seconds that a train can wait before it reaches metre `s` of a hop: by leaving later in its minute, and with the time it has to spare. */
  float spare(const Trip& t, const On& x) const {
    const Route& r = routes[t.path[x.h0]]; float ride = t.arr[x.h0 + 1] - t.dep[x.h0], room = std::floor(t.dep[x.h0] / 60) * 60 + 59 - t.dep[x.h0];
    return std::min(room, std::max(0.f, ride - r.least - 20) + 30) + (x.s0 > 300 ? std::max(0.f, ride - r.least * 1.05f - 20) : 0);
  }

  void place(int n) {
    const Trip& t = trips[n]; auto& q = on[n]; q.clear();
    for (size_t h = 0; h < t.path.size(); h++) { if (t.path[h] < 0) continue; for (const Seg& x : routes[t.path[h]].seg) if (!q.empty() && q.back().key == x.key && q.back().h1 + 1 >= int(h)) { q.back().h1 = h; q.back().s1 = x.s1; } else q.push_back({x.key, int(h), int(h), x.s0, x.s1, 0, 0}); }
    for (On& x : q) {
      // a train that stops with most of its length past the switch has left the block, one that starts there enters it when it leaves
      float in = x.s0 - t.half - PAD, out = x.s1 + t.half + PAD, len = routes[t.path[x.h1]].s.back();
      x.a = when(t, x.h0, in < 0 && x.s0 >= t.half / 2 ? 0 : in); x.b = std::max(x.a, when(t, x.h1, out > len && len - x.s1 >= t.half / 2 ? len : out));
    }
  }
  std::vector<Use>& list(int n, const On& x) { return uses[size_t(x.key >> 1) * days + trips[n].day]; }
  void add(int n) { for (size_t j = 0; j < on[n].size(); j++) { const On& x = on[n][j]; auto& l = list(n, x); Use u{x.a, x.b, n, int(j)}; l.insert(std::upper_bound(l.begin(), l.end(), u, [](const Use& p, const Use& q) { return p.a < q.a; }), u); longest[x.key >> 1] = std::max(longest[x.key >> 1], x.b - x.a); } }
  void drop(int n) { for (size_t j = 0; j < on[n].size(); j++) { auto& l = list(n, on[n][j]); for (auto it = std::lower_bound(l.begin(), l.end(), on[n][j].a, [](const Use& p, float a) { return p.a < a; }); it != l.end(); ++it) if (it->trip == n && it->j == int(j)) { l.erase(it); break; } } }

  /** Whether a train can wait between two blocks: it fits in as a whole, or stops there with most of its length past the switches. */
  bool fits(const Trip& t, const On& e, const On& d) const {
    float l = d.s0 - e.s1; for (int h = e.h1; h < d.h0; h++) { if (t.path[h] < 0) return true; l += routes[t.path[h]].s.back(); }
    if (l >= 2 * (t.half + PAD)) return true;
    if (l >= t.half) { float at = -e.s1; for (int h = e.h1; h < d.h0; h++) { at += routes[t.path[h]].s.back(); if (at >= t.half / 2 && l - at >= t.half / 2) return true; } }
    return false;
  }

  /** How badly a train gets in the way of others. */
  float trouble(int n, std::vector<Conflict>* out = nullptr) {
    float sum = 0; const auto& A = on[n]; std::vector<std::pair<int, int>> seen;
    for (int i = 0; i < int(A.size()); i++) {
      const auto& l = list(n, A[i]); float back = longest[A[i].key >> 1];
      for (auto it = std::lower_bound(l.begin(), l.end(), A[i].a - std::max(back, 45.f), [](const Use& p, float a) { return p.a < a; }); it != l.end() && it->a < std::max(A[i].b, A[i].a + 45); ++it) {
        if (it->trip == n) continue;
        const auto& B = on[it->trip]; int j = it->j;
        if (B[j].key == A[i].key) {  // the same way
          if (i && j && B[j - 1].key == A[i - 1].key) continue;
          float da = B[j].a - A[i].a, db = B[j].b - A[i].b; if (std::fabs(da) < 6 && std::fabs(db) < 6) continue;  // coupled
          float w = (da < 0) != (db < 0) ? .7f : std::min(std::fabs(da), std::fabs(db)) < 45 ? .5f : 0;
          if (w > 0) { sum += w; if (out) out->push_back({it->trip, i, -1, w}); }
          continue;
        }
        if (it->a >= A[i].b || it->b <= A[i].a) continue;
        int i0 = i, i1 = i, j0 = j, j1 = j;
        // the track they share up to the next place where one of them fits in between
        const Trip &ta = trips[n], &tb = trips[it->trip];
        auto same = [&](int e, int d) { return e >= 0 && e < int(A.size()) && d >= 0 && d < int(B.size()) && A[e].key == (B[d].key ^ 1); };
        for (bool more = true; more;) { more = false; for (int p = 1; p <= 4 && !more; p++) for (int q = 1; q <= 4; q++) if (same(i0 - p, j1 + q) && (p + q == 2 || (!fits(ta, A[i0 - p], A[i0]) && !fits(tb, B[j1], B[j1 + q])))) { i0 -= p; j1 += q; more = true; break; } }
        for (bool more = true; more;) { more = false; for (int p = 1; p <= 4 && !more; p++) for (int q = 1; q <= 4; q++) if (same(i1 + p, j0 - q) && (p + q == 2 || (!fits(ta, A[i1], A[i1 + p]) && !fits(tb, B[j0 - q], B[j0])))) { i1 += p; j0 -= q; more = true; break; } }
        std::pair<int, int> id{it->trip, i0}; if (std::find(seen.begin(), seen.end(), id) != seen.end()) { if (out) out->push_back({it->trip, i, j, 0}); continue; }
        seen.push_back(id);
        // what is left to wait after the seconds that the app can shift the two trains by
        float raw = std::max(0.f, std::min(A[i1].b - B[j0].a, B[j1].b - A[i0].a)), need = std::max(0.f, std::min(A[i1].b - B[j0].a - spare(tb, B[j0]), B[j1].b - A[i0].a - spare(ta, A[i0])));
        float w = .1f + .1f * std::min(1.f, raw / 300) + (need > 0 ? .2f : 0) + .3f * std::min(1.f, need / 75) + .3f * std::min(1.f, need / 900);
        sum += w; if (out) out->push_back({it->trip, i, j, w});
      }
    }
    return sum;
  }

  // other: a way between the same two places that keeps off some blocks; reach: a way from or to another track at a stop
  template <class Par, class Reach, class Move, class Log> void settle(Par par, const std::vector<std::function<bool(Search&, const std::unordered_map<int32_t, float>&, Route&)>>& other, std::vector<Halt>& halts, Reach reach, Move move, Log log) {
    on.resize(trips.size()); uses.resize(longest.size() * days); users.resize(routes.size());
    for (size_t n = 0; n < trips.size(); n++) { place(n); add(n); for (int p : trips[n].path) if (p >= 0 && (users[p].empty() || users[p].back() != int(n))) users[p].push_back(n); }
    for (int round = 0; round < 24; round++) {
      // blocks to keep off: where the trains are at the same time, and those they share within two and six minutes of it
      const float around[] = {0, 120, 360}; std::vector<std::array<std::unordered_map<int32_t, float>, 3>> bad(routes.size()); std::vector<float> score(routes.size(), 0); std::vector<std::vector<Conflict>> found(trips.size());
      par(trips.size(), [&](size_t n, Search&) { trouble(n, &found[n]); });
      double total = 0; size_t many = 0;
      for (size_t n = 0; n < trips.size(); n++) for (const Conflict& c : found[n]) { total += c.w / 2; many += c.w > 0;
        const auto &A = on[n], &B = on[c.trip]; const On& x = A[c.i];
        auto mark = [&](const On& y, int ring, float w) { for (int h = y.h0; h <= y.h1; h++) { int p = trips[n].path[h]; if (p < 0) continue; for (int k = ring; k < 3; k++) bad[p][k][y.key] = 1; score[p] += w; } };
        mark(x, 0, c.w); if (c.j < 0) continue;
        for (int way : {-1, 1}) for (int i = c.i + way, j = c.j - way; i >= 0 && j >= 0 && i < int(A.size()) && j < int(B.size()) && A[i].key == (B[j].key ^ 1); i += way, j -= way) { float far = way < 0 ? x.a - A[i].b : A[i].a - x.b; if (far > around[2]) break; mark(A[i], far > around[1] ? 2 : 1, c.w * .2f); }
      }
      std::vector<int> todo; for (size_t p = 0; p < routes.size(); p++) if (score[p] > 0) todo.push_back(p);
      std::sort(todo.begin(), todo.end(), [&](int a, int b) { return score[a] != score[b] ? score[a] > score[b] : a < b; });
      std::vector<std::vector<Route>> tries(todo.size());
      par(todo.size(), [&](size_t i, Search& s) {
        auto look = [&](const std::unordered_map<int32_t, float>& pen) { Route r; if (!other[todo[i]](s, pen, r) || r.es == routes[todo[i]].es || r.cost > routes[todo[i]].cost + LONGER) return; for (auto& t : tries[i]) if (t.es == r.es) return; tries[i].push_back(std::move(r)); };
        const auto& all = bad[todo[i]];
        for (float f : {2.f, 5.f, 15.f}) { auto pen = all[0]; if (pen.empty()) break; for (auto& x : pen) x.second = f; look(pen); }
        // one block at a time as well, which finds the loop to wait in without leaving the main track elsewhere
        for (const Seg& x : routes[todo[i]].seg) if (all[2].count(x.key) && x.s1 - x.s0 < 1500) look({{x.key, 15.f}});
      });
      // the same for stops: every way to and from it moves to a track beside
      struct Plan { std::vector<int> paths; std::vector<Route> to; int track; };
      std::vector<int> near; for (size_t k = 0; k < halts.size(); k++) { float w = 0; for (int p : halts[k].in) w += score[p]; for (int p : halts[k].on) w += score[p]; if (w > 0) near.push_back(k); }
      std::vector<std::vector<Plan>> plans(near.size());
      par(near.size(), [&](size_t i, Search& s) { const Halt& o = halts[near[i]]; for (int track : o.others) { Plan plan; plan.track = track; bool ok = true;
        for (int side = 0; side < 2 && ok; side++) for (int p : side ? o.on : o.in) { Route r; if (std::find(plan.paths.begin(), plan.paths.end(), p) != plan.paths.end() || !reach(s, p, side ? track : -1, side ? -1 : track, r) || r.cost > routes[p].cost + LONGER) { ok = false; break; } plan.paths.push_back(p); plan.to.push_back(std::move(r)); }
        if (ok) plans[i].push_back(std::move(plan)); } });
      int shifted = 0; std::vector<uint8_t> moved(routes.size(), 0);  // the plan of the next stop is out of date once its way has moved
      for (size_t i = 0; i < near.size(); i++) {
        Halt& o = halts[near[i]]; std::vector<int> all; for (int p : o.in) all.insert(all.end(), users[p].begin(), users[p].end()); for (int p : o.on) all.insert(all.end(), users[p].begin(), users[p].end());
        std::sort(all.begin(), all.end()); all.erase(std::unique(all.begin(), all.end()), all.end());
        for (Plan& plan : plans[i]) {
          if (std::any_of(plan.paths.begin(), plan.paths.end(), [&](int p) { return moved[p]; })) break;
          float before = 0, after = 0; for (int n : all) before += trouble(n);
          for (size_t k = 0; k < plan.paths.size(); k++) after += DEAR * (plan.to[k].cost - routes[plan.paths[k]].cost) * users[plan.paths[k]].size();
          auto swap = [&] { for (int n : all) drop(n); for (size_t k = 0; k < plan.paths.size(); k++) std::swap(routes[plan.paths[k]], plan.to[k]); for (int n : all) { place(n); add(n); } };
          swap(); for (int n : all) after += trouble(n);
          if (after >= before - .05f) { swap(); continue; }
          for (int p : plan.paths) moved[p] = 1;
          for (int p : o.in) move(p, -1, plan.track); for (int p : o.on) move(p, plan.track, -1);
          std::replace(o.others.begin(), o.others.end(), plan.track, o.own); o.own = plan.track; shifted++; break;
        }
      }
      if (shifted) { log("meetings: " + std::to_string(many / 2) + " conflicts, weight " + std::to_string(int(total)) + ", " + std::to_string(shifted) + " of " + std::to_string(near.size()) + " stops moved to the track beside"); continue; }
      int changed = 0;
      for (size_t i = 0; i < todo.size(); i++) {
        int p = todo[i];
        for (Route& r : tries[i]) {
          float before = 0, after = DEAR * (r.cost - routes[p].cost) * users[p].size();
          for (int n : users[p]) before += trouble(n);
          auto swap = [&] { for (int n : users[p]) drop(n); std::swap(routes[p], r); for (int n : users[p]) { place(n); add(n); } };
          swap(); for (int n : users[p]) after += trouble(n);
          if (after < before - .05f) changed++; else swap();
        }
      }
      log("meetings: " + std::to_string(many / 2) + " conflicts, weight " + std::to_string(int(total)) + ", " + std::to_string(todo.size()) + " routes looked at, " + std::to_string(changed) + " changed");
      if (changed < 5) break;
    }
  }
};
