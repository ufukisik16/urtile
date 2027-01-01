"""Run the gate: python gate.py <photos folder> <seeds.json> <output folder> floor [floor ...]"""
import sys, json, cv2, numpy as np
import engine as e
photos, seeds, out, floors = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3], sys.argv[4:]
rows = []
for k in floors:
    img = cv2.imread(f"{photos}/{k if not k.isdigit() else '%02d' % int(k)}.jpg"); gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    H, ok = e.find_grid(gray, seeds[k]); al = e.align(gray, H, ok); keys = sorted(al, key=lambda c: (c[1], c[0]))
    vis = img.copy()
    for c in ok:
        q = cv2.perspectiveTransform(np.float32([[[c[0], c[1]], [c[0] + 1, c[1]], [c[0] + 1, c[1] + 1], [c[0], c[1] + 1]]]), H)[0]
        cv2.polylines(vis, [q.astype(int)], True, (0, 255, 0) if c in al else (0, 0, 255), 4)
    s = 900 / max(vis.shape[:2]); cv2.imwrite(f"{out}/grid_{k}.png", cv2.resize(vis, None, fx=s, fy=s, interpolation=cv2.INTER_AREA))
    if len(keys) < 12: rows.append(dict(floor=k, tiles=len(keys), result="FAIL: too few tiles found")); print(rows[-1], flush=True); continue
    step = max(3, min(10, len(keys) // 4)); hold = keys[step // 2::step]; train = [c for c in keys if c not in hold]
    tpl, w, how = e.weigh([al[c][0] for c in train])
    hf = [e.fine(al[c][0]) for c in hold]
    def score(t): return float(np.mean([max(e.nudge(np.rot90(t, r).copy(), h)[0] for r in (0, 2)) for h in hf]))
    singles = [score(e.fine(al[c][0])) for c in train]; F = np.stack([e.fine(al[c][0]) for c in train])
    wrong = min(float(np.mean([e.nudge(np.rot90(tpl, r).copy(), h)[0] for h in hf])) for r in (1, 2, 3))
    selfsim = min(e.nudge(np.rot90(tpl, r).copy(), tpl)[0] for r in (1, 2, 3))
    r = dict(floor=k, tiles=len(ok), used=len(keys), held=len(hold), rebuild=score(tpl), best_single=max(singles), typical_single=float(np.median(singles)), mean=score(F.mean(0)), median=score(np.median(F, 0)), wrong_way=wrong, symmetric=selfsim > .8)
    r["result"] = "PASS" if r["rebuild"] > r["best_single"] and (r["symmetric"] or r["rebuild"] > wrong) else "FAIL"
    rows.append(r); print(" ".join(f"{a}={b:.3f}" if isinstance(b, float) else f"{a}={b}" for a, b in r.items()), flush=True)
    im = lambda a: np.clip(128 + a * 60 / (a.std() + 1e-6) * .7, 0, 255).astype(np.uint8)
    i = int(np.argmax(singles)); cv2.imwrite(f"{out}/fine_{k}.png", np.hstack([im(F[i]), im(F.mean(0)), im(tpl)]))
json.dump(rows, open(f"{out}/results_{'_'.join(floors[:2])}.json", "w"), indent=1, default=str)
