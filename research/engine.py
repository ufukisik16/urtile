"""Urtile research engine: one marked tile in, every copy found, aligned and weighed.

Every setting here is shared by all floors. Nothing is tuned per floor.
"""
import cv2, numpy as np

T = 160            # working tile size, pixels
G = 64             # smaller size used while finding the grid
ACCEPT = 0.45      # how alike a neighbour must be to count as a copy
PAD = 0.18         # search margin around a tile, as a share of its size

def blur(a, s): return cv2.GaussianBlur(a, (0, 0), s)

def norm(a):
    """Remove uneven light and contrast, so shadow and sun compare fairly."""
    n = a.shape[0]; d = a - blur(a, n / 4)
    return d / (np.sqrt(blur(d * d, n / 3)) + 4)

def fine(a):
    """Fine detail only."""
    n = a.shape[0]; return blur(a, n * .0045) - blur(a, n * .022)

def ncc(a, b):
    a = a - a.mean(); b = b - b.mean()
    return float((a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum() + 1e-9))

def cut(img, H, i, j, n, pad=0.0):
    """Tile (column i, row j), straightened to n x n, with a margin. None if it leaves the photo."""
    m = int(round(n * pad)); N = n + 2 * m
    c = np.float32([[[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]])
    q = cv2.perspectiveTransform(c, H)[0]; h, w = img.shape[:2]
    den = np.array([H[2] @ [x, y, 1] for x, y in c[0]])
    if den.min() * den.max() <= 0 or q.min() < 0 or q[:, 0].max() >= w or q[:, 1].max() >= h: return None
    side = min(np.linalg.norm(q[k] - q[(k + 1) % 4]) for k in range(4))
    if side < 24: return None
    A = np.array([[1 / n, 0, i - m / n], [0, 1 / n, j - m / n], [0, 0, 1]])
    s = max(np.linalg.norm(q[k] - q[(k + 1) % 4]) for k in range(4)) / n
    src = blur(img, .45 * s) if s > 1.3 else img
    return cv2.warpPerspective(src, H @ A, (N, N), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)

def match(cell, tpl, n, turns=(0, 1, 2, 3)):
    """Best turn and shift of the template inside a cell that has a margin."""
    m = (cell.shape[0] - n) // 2; best = (-1, 0, 0, 0); c = norm(cell).astype(np.float32); e = max(2, n // 12)
    for t in turns:
        k = np.rot90(tpl, -t)[e:-e, e:-e].copy().astype(np.float32)
        r = cv2.matchTemplate(c, k, cv2.TM_CCOEFF_NORMED); _, v, _, p = cv2.minMaxLoc(r)
        if v > best[0] + (.02 if t else 0): best = (v, t, p[0] - m - e, p[1] - m - e)
    return best

def find_grid(gray, quad, limit=400):
    """Grow outwards from one marked tile. Returns the homography and {(i, j): (likeness, turn)}."""
    H = cv2.getPerspectiveTransform(np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]), np.float32(quad)).astype(np.float64)
    tpl = norm(cut(gray, H, 0, 0, G)); ok = {(0, 0): (1.0, 0)}; pts = {(0, 0): np.float32(quad)}; tried = {}
    for ring in range(60):
        todo = {(i + a, j + b) for i, j in ok for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))} - set(ok)
        todo = [c for c in todo if tried.get(c, 0) < 3]; new = 0
        for c in sorted(todo, key=lambda c: abs(c[0]) + abs(c[1])):
            tried[c] = tried.get(c, 0) + 1; x = cut(gray, H, *c, G, PAD)
            if x is None: continue
            v, t, dx, dy = match(x, tpl, G)
            if v < ACCEPT: continue
            i, j = c[0] + dx / G, c[1] + dy / G
            pts[c] = cv2.perspectiveTransform(np.float32([[[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]]), H)[0]
            ok[c] = (v, t); new += 1
        if not new: break
        a = np.float32([[c[0] + .5, c[1] + .5] for c in pts]); mid = lambda q: cv2.perspectiveTransform(np.float32([[[.5, .5]]]), cv2.getPerspectiveTransform(np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]), q))[0, 0]
        b = np.float32([mid(pts[c]) for c in pts])
        if len(pts) >= 6 and np.linalg.matrix_rank(a - a.mean(0)) == 2:
            side = np.median([np.linalg.norm(q[0] - q[2]) for q in pts.values()]) / 1.41
            K, _ = cv2.findHomography(a, b, cv2.RANSAC, max(2.0, .05 * side))
            if K is not None: H = K
        S = []
        for c, (v, t) in sorted(ok.items(), key=lambda kv: -kv[1][0])[:25]:
            x = cut(gray, H, *c, G)
            if x is not None: S.append(norm(np.rot90(x, t).copy()))
        tpl = np.mean(S, 0)
        if len(ok) >= limit: break
    return H, ok

def align(gray, H, cells, colour=None):
    """Straighten, turn and register every tile against their shared design."""
    keys = [c for c in cells if cut(gray, H, *c, T) is not None]; m = int(round(T * PAD))
    raw = {c: np.rot90(cut(gray, H, *c, T, PAD), cells[c][1]).copy() for c in keys}
    core = lambda x: x[m:-m, m:-m]
    ref = np.median([norm(core(raw[c])) for c in keys], 0).astype(np.float32); out = {}
    for step in range(2):
        out = {}
        for c in keys:
            W = np.float32([[1, 0, m], [0, 1, m]]); x = norm(raw[c]).astype(np.float32)
            try: cc, W = cv2.findTransformECC(blur(ref, 1.5), blur(x, 1.5), W, cv2.MOTION_AFFINE, (3, 60, 1e-5), None, 3)
            except cv2.error: continue
            if abs(W[0, 2] - m) > .15 * T or abs(W[1, 2] - m) > .15 * T or abs(np.linalg.det(W[:, :2]) - 1) > .15: continue
            f = lambda y: cv2.warpAffine(y, W, (T, T), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
            out[c] = (f(raw[c]), W, cc)
        ref = np.median([norm(o[0]) for o in out.values()], 0).astype(np.float32)
    return out

E6 = max(2, round(T * .06))
inner = lambda a: a[E6:-E6, E6:-E6]

def nudge(a, b, R=2):
    """Best likeness of fine detail, allowing a tiny shift."""
    best = (-1, 0, 0)
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            v = ncc(inner(np.roll(a, (dy, dx), (0, 1))), inner(b))
            if v > best[0]: best = (v, dy, dx)
    return best

def weigh(tiles, rounds=4, half_turns=True):
    """Weigh the witnesses: each tile counts by how well it agrees with the shared fine detail."""
    F = [fine(t) for t in tiles]; tpl = np.mean(F, 0); X = F; w = np.ones(len(F)); how = [(0, 0, 0)] * len(F)
    for _ in range(rounds):
        X, w, how = [], [], []
        for f in F:
            b = max((nudge(np.rot90(f, t).copy(), tpl) + (t,) for t in ((0, 2) if half_turns else (0,))))
            X.append(np.roll(np.rot90(f, b[3]), (b[1], b[2]), (0, 1))); w.append(max(b[0], 0)); how.append((b[3], b[1], b[2]))
        s = np.array([1 / (x.std() + 1e-6) for x in X]); w = np.array(w); k = w ** 2
        tpl = sum(x * a for x, a in zip(X, k)) / (k.sum() + 1e-9)
    return tpl, w, how
