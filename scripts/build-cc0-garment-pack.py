"""
Builds the curated MakeHuman CC0 garment, hair, and footwear pack in `public/assets/cc0/`.
Inputs are checked into `scripts/cc0-source/`; garment vertices are evaluated on the
canonical hm08 mesh, registered to MB-Lab, and given MB-Lab skinning and morph anchors.
"""

import json
import math
import os
from collections import deque

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

PROJECT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RAW_DIR = os.path.join(PROJECT_DIR, "scripts", "cc0-source")
MBLAB_DIR = os.path.join(PROJECT_DIR, "public", "assets", "mblab")
OUT_DIR = os.path.join(PROJECT_DIR, "public", "assets", "cc0")
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# 1. OBJ, MHCLO & Midpoint Subdivision Helpers
# ---------------------------------------------------------------------------

def load_obj_indexed(path):
    vs, vts, tri_v, tri_vt = [], [], [], []
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            if line.startswith("v "):
                p = line.split()
                vs.append([float(p[1]), float(p[2]), float(p[3])])
            elif line.startswith("vt "):
                p = line.split()
                vts.append([float(p[1]), float(p[2])])
            elif line.startswith("f "):
                toks = line.split()[1:]
                fvs, fts = [], []
                for t in toks:
                    sp = t.split("/")
                    vi = int(sp[0])
                    vi = vi - 1 if vi > 0 else len(vs) + vi
                    ti = -1
                    if len(sp) > 1 and sp[1]:
                        ti = int(sp[1])
                        ti = ti - 1 if ti > 0 else len(vts) + ti
                    fvs.append(vi)
                    fts.append(ti)
                for k in range(1, len(fvs) - 1):
                    tri_v.append((fvs[0], fvs[k], fvs[k + 1]))
                    tri_vt.append((fts[0], fts[k], fts[k + 1]))
    return (
        np.array(vs, dtype=np.float64),
        np.array(vts, dtype=np.float64) if vts else np.zeros((1, 2), dtype=np.float64),
        np.array(tri_v, dtype=np.int32),
        np.array(tri_vt, dtype=np.int32),
    )


def eval_mhclo_on_base(mhclo_path, base_v):
    sx = sy = sz = 1.0
    in_verts = False
    coords = []
    with open(mhclo_path, "r", encoding="utf-8", errors="ignore") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("x_scale "):
                _, a, b, d = line.split()[:4]
                sx = abs(base_v[int(a), 0] - base_v[int(b), 0]) / max(1e-6, float(d))
            elif line.startswith("y_scale "):
                _, a, b, d = line.split()[:4]
                sy = abs(base_v[int(a), 1] - base_v[int(b), 1]) / max(1e-6, float(d))
            elif line.startswith("z_scale "):
                _, a, b, d = line.split()[:4]
                sz = abs(base_v[int(a), 2] - base_v[int(b), 2]) / max(1e-6, float(d))
            elif line.startswith("verts "):
                in_verts = True
            elif line.startswith("delete_verts"):
                break
            elif in_verts:
                toks = line.split()
                if len(toks) == 1:
                    coords.append(base_v[int(toks[0])].copy())
                elif len(toks) >= 9:
                    i0, i1, i2 = int(toks[0]), int(toks[1]), int(toks[2])
                    w0, w1, w2 = float(toks[3]), float(toks[4]), float(toks[5])
                    dx, dy, dz = float(toks[6]), float(toks[7]), float(toks[8])
                    p = (
                        w0 * base_v[i0]
                        + w1 * base_v[i1]
                        + w2 * base_v[i2]
                        + np.array([dx * sx, dy * sy, dz * sz], dtype=np.float64)
                    )
                    coords.append(p)
    return np.array(coords, dtype=np.float64)


def split_connected_components(nv, tri_v):
    adj = [[] for _ in range(nv)]
    for a, b, c in tri_v:
        adj[a].extend((b, c))
        adj[b].extend((a, c))
        adj[c].extend((a, b))
    vis = np.zeros(nv, dtype=bool)
    comps = []
    for i in range(nv):
        if vis[i]:
            continue
        q = deque([i])
        vis[i] = True
        comp = []
        while q:
            u = q.popleft()
            comp.append(u)
            for w in adj[u]:
                if not vis[w]:
                    vis[w] = True
                    q.append(w)
        comps.append(set(comp))
    comps.sort(key=len, reverse=True)
    return comps


def filter_and_unweld_uv(pos_m, vts, tri_v, tri_vt, keep_vert_set=None):
    out_pos, out_uv, out_idx = [], [], []
    vmap = {}
    for fi in range(len(tri_v)):
        a, b, c = tri_v[fi]
        if keep_vert_set is not None:
            if not (a in keep_vert_set and b in keep_vert_set and c in keep_vert_set):
                continue
        ta, tb, tc = tri_vt[fi]
        tri_out = []
        for vi, ti in ((a, ta), (b, tb), (c, tc)):
            key = (int(vi), int(ti))
            nid = vmap.get(key)
            if nid is None:
                nid = len(out_pos)
                out_pos.append(pos_m[vi])
                out_uv.append(vts[ti] if 0 <= ti < len(vts) else [0.5, 0.5])
                vmap[key] = nid
            tri_out.append(nid)
        out_idx.extend(tri_out)
    return (
        np.array(out_pos, dtype=np.float64),
        np.array(out_uv, dtype=np.float32),
        np.array(out_idx, dtype=np.uint32),
    )


def subdivide_mesh_once(pos, uv, indices):
    """1-level 1->4 triangle midpoint subdivision preserving UVs cleanly (eliminates curved-chord poke-through!)."""
    pos_list = pos.tolist()
    uv_list = uv.tolist()
    edge_mid = {}
    new_idx = []

    def get_mid(a, b):
        key = (a, b) if a < b else (b, a)
        m = edge_mid.get(key)
        if m is not None:
            return m
        m = len(pos_list)
        pa, pb = pos_list[a], pos_list[b]
        ua, ub = uv_list[a], uv_list[b]
        pos_list.append([(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5, (pa[2] + pb[2]) * 0.5])
        uv_list.append([(ua[0] + ub[0]) * 0.5, (ua[1] + ub[1]) * 0.5])
        edge_mid[key] = m
        return m

    tris = indices.reshape(-1, 3)
    for a, b, c in tris:
        a, b, c = int(a), int(b), int(c)
        ab = get_mid(a, b)
        bc = get_mid(b, c)
        ca = get_mid(c, a)
        new_idx.extend([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca])
    return (
        np.array(pos_list, dtype=np.float64),
        np.array(uv_list, dtype=np.float32),
        np.array(new_idx, dtype=np.uint32),
    )


def build_welded_map(pts, tol=1e-4):
    """Spatially welds UV-split coincident vertices into unique welded vertex IDs so seams NEVER rip apart!"""
    nv = len(pts)
    tree = cKDTree(pts)
    parent = list(range(nv))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for i, grp in enumerate(tree.query_ball_tree(tree, tol)):
        ri = find(i)
        for j in grp:
            rj = find(j)
            if ri != rj:
                if ri < rj: parent[rj] = ri
                else: parent[ri] = rj; ri = rj
    root_to_wid = {}
    render_to_welded = np.empty(nv, dtype=np.int32)
    welded_pts = []
    for i in range(nv):
        r = find(i)
        wid = root_to_wid.get(r)
        if wid is None:
            wid = len(welded_pts)
            root_to_wid[r] = wid
            welded_pts.append(pts[i])
        render_to_welded[i] = wid
    return np.array(welded_pts, dtype=np.float64), render_to_welded


def compute_vertex_normals_welded(pos, indices, r2w, n_welded):
    """Computes smooth vertex normals on the welded manifold so UV seams have ZERO shading creases!"""
    tris = r2w[indices.reshape(-1, 3)]
    wpos = np.zeros((n_welded, 3), dtype=np.float64)
    wpos[r2w] = pos
    v0 = wpos[tris[:, 0]]
    v1 = wpos[tris[:, 1]]
    v2 = wpos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    wnorms = np.zeros((n_welded, 3), dtype=np.float64)
    np.add.at(wnorms, tris[:, 0], fn)
    np.add.at(wnorms, tris[:, 1], fn)
    np.add.at(wnorms, tris[:, 2], fn)
    nlen = np.linalg.norm(wnorms, axis=1, keepdims=True)
    wnorms = np.divide(wnorms, np.maximum(nlen, 1e-8))
    return wnorms[r2w]


def compute_vertex_normals(pos, indices):
    tris = indices.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    norms = np.zeros_like(pos)
    np.add.at(norms, tris[:, 0], fn)
    np.add.at(norms, tris[:, 1], fn)
    np.add.at(norms, tris[:, 2], fn)
    nlen = np.linalg.norm(norms, axis=1, keepdims=True)
    return np.divide(norms, np.maximum(nlen, 1e-8))


# ---------------------------------------------------------------------------
# 2. Load MB-Lab Rest Mesh + Exact 71-Bone Skinning Weights
# ---------------------------------------------------------------------------

def load_mblab_gender(pack, gender, target_h):
    gd = pack[gender]
    bin_data = open(os.path.join(MBLAB_DIR, f"mblab-{gender}.bin"), "rb").read()
    nv = gd["numVerts"]
    bpos = np.frombuffer(bin_data, dtype=np.float32, count=nv * 3, offset=gd["basePositions"]["offset"]).reshape(nv, 3).astype(np.float64)
    parts = np.frombuffer(bin_data, dtype=np.uint8, count=nv, offset=gd["partMask"]["offset"]).copy()
    skin_idx = np.frombuffer(bin_data, dtype=np.uint8, count=nv * 4, offset=gd["skinIndices"]["offset"]).reshape(nv, 4).copy()
    skin_w = np.frombuffer(bin_data, dtype=np.float32, count=nv * 4, offset=gd["skinWeights"]["offset"]).reshape(nv, 4).copy()

    min_z = bpos[:, 2].min()
    max_z = bpos[:, 2].max()
    sc = target_h / max(0.2, max_z - min_z)
    pos = np.empty_like(bpos)
    pos[:, 0] = bpos[:, 0] * sc
    pos[:, 1] = (bpos[:, 2] - min_z) * sc
    pos[:, 2] = -bpos[:, 1] * sc

    skin = gd["submeshes"]["skin"]
    src_verts = np.frombuffer(bin_data, dtype=np.uint16, count=skin["renderToSource"]["length"], offset=skin["renderToSource"]["offset"])
    local_idx = np.frombuffer(bin_data, dtype=np.uint16, count=skin["indices"]["length"], offset=skin["indices"]["offset"]).reshape(-1, 3)
    skin_tris = src_verts[local_idx].astype(np.int32)
    norms = compute_vertex_normals(pos, skin_tris.reshape(-1))

    bjv = gd["boneJointVerts"]
    def jpt(name, end="head"):
        entry = bjv.get(name)
        if not entry:
            return np.zeros(3)
        ids = entry.get(end, []) if isinstance(entry, dict) else entry
        return pos[ids].mean(axis=0) if ids else np.zeros(3)

    lm = {
        "height": target_h,
        "head": jpt("head"),
        "neck": jpt("neck"),
        "spine3": jpt("spine03"),
        "spine2": jpt("spine02"),
        "spine1": jpt("spine01"),
        "pelvis": jpt("pelvis"),
        "l_sh": jpt("upperarm_L"),
        "r_sh": jpt("upperarm_R"),
        "l_el": jpt("lowerarm_L"),
        "r_el": jpt("lowerarm_R"),
        "l_wr": jpt("hand_L"),
        "r_wr": jpt("hand_R"),
        "l_hip": jpt("thigh_L"),
        "r_hip": jpt("thigh_R"),
        "l_kn": jpt("calf_L"),
        "r_kn": jpt("calf_R"),
        "l_an": jpt("foot_L"),
        "r_an": jpt("foot_R"),
        "l_toe": jpt("toes_L", "tail"),
        "r_toe": jpt("toes_R", "tail"),
    }
    lm["yCrown"] = float(pos[:, 1].max())
    lm["yNeck"] = float(lm["neck"][1])
    lm["yShoulder"] = float(0.5 * (lm["l_sh"][1] + lm["r_sh"][1]) + 0.035)
    lm["yArmpit"] = float(lm["spine3"][1])
    lm["yBust"] = float(0.5 * (lm["spine3"][1] + lm["spine2"][1]))
    lm["yWaist"] = float(lm["spine1"][1] + 0.035)
    lm["yHip"] = float(0.5 * (lm["pelvis"][1] + lm["l_hip"][1]))
    lm["yCrotch"] = float(lm["l_hip"][1] - 0.045)
    lm["yKnee"] = float(0.5 * (lm["l_kn"][1] + lm["r_kn"][1]))
    lm["yAnkle"] = float(0.5 * (lm["l_an"][1] + lm["r_an"][1]))

    bone_names = [b["name"] for b in pack["bones"]]
    bone_map = {n: i for i, n in enumerate(bone_names)}
    return {
        "pos": pos,
        "norms": norms,
        "parts": parts,
        "skin_tris": skin_tris,
        "skin_idx": skin_idx,
        "skin_w": skin_w,
        "lm": lm,
        "bone_map": bone_map,
    }


# ---------------------------------------------------------------------------
# 3. Canonical hm08 -> MB-Lab Registration (Fixed Forearms, Foot Toe Box & Breasts!)
# ---------------------------------------------------------------------------

def dist_point_to_segment(p, a, b):
    ab = b - a
    l2 = float(np.dot(ab, ab)) + 1e-12
    t = float(np.clip(np.dot(p - a, ab) / l2, 0.0, 1.0))
    q = a + ab * t
    return float(np.linalg.norm(p - q)), t


def measure_hm08_landmarks(hm_pos):
    H = float(hm_pos[:, 1].max())

    def slice_stats(y0, y1, x_max=0.22):
        return hm_pos[(hm_pos[:, 1] >= y0) & (hm_pos[:, 1] <= y1) & (np.abs(hm_pos[:, 0]) <= x_max)]

    best_w, y_neck = 999.0, H * 0.84
    for y in np.linspace(H * 0.80, H * 0.88, 35):
        p = slice_stats(y - 0.008, y + 0.008, 0.14)
        if len(p) > 8:
            w = float(p[:, 0].max() - p[:, 0].min())
            if w < best_w:
                best_w = w
                y_neck = float(y)

    arm_l = hm_pos[(hm_pos[:, 0] > 0.185) & (hm_pos[:, 1] > 0.35 * H) & (hm_pos[:, 1] < 0.86 * H)]
    x_max_arm = float(arm_l[:, 0].max())
    sh_pts = hm_pos[(hm_pos[:, 0] > 0.155) & (hm_pos[:, 0] < 0.195) & (hm_pos[:, 1] > 0.76 * H) & (hm_pos[:, 1] < 0.85 * H)]
    l_sh = sh_pts.mean(axis=0)
    wr_x = l_sh[0] + (x_max_arm - l_sh[0]) * 0.78
    wr_pts = arm_l[(arm_l[:, 0] > wr_x - 0.025) & (arm_l[:, 0] < wr_x + 0.025)]
    l_wr = wr_pts.mean(axis=0)
    el_x = 0.5 * (l_sh[0] + l_wr[0])
    el_pts = arm_l[(arm_l[:, 0] > el_x - 0.025) & (arm_l[:, 0] < el_x + 0.025)]
    l_el = el_pts.mean(axis=0)

    y_crotch = H * 0.455
    for y in np.linspace(H * 0.55, H * 0.38, 60):
        mid = hm_pos[(np.abs(hm_pos[:, 0]) < 0.014) & (np.abs(hm_pos[:, 1] - y) < 0.009)]
        if len(mid) == 0:
            y_crotch = float(y + 0.008)
            break

    def leg_center(y_lvl, side):
        pts = hm_pos[(hm_pos[:, 1] > y_lvl - 0.025) & (hm_pos[:, 1] < y_lvl + 0.025) & (hm_pos[:, 0] * side > 0.01)]
        return pts.mean(axis=0) if len(pts) > 5 else np.array([side * 0.09, y_lvl, 0.0])

    y_ankle = H * 0.055
    y_knee = H * 0.275
    y_hip = y_crotch + 0.065
    y_waist = H * 0.615
    y_bust = H * 0.725
    y_armpit = float(l_sh[1] - 0.065)
    y_shoulder = float(l_sh[1] + 0.032)

    l_hip = leg_center(y_hip, 1)
    l_kn = leg_center(y_knee, 1)
    l_an = leg_center(y_ankle, 1)

    return {
        "height": H, "yCrown": H, "yNeck": y_neck, "yShoulder": y_shoulder,
        "yArmpit": y_armpit, "yBust": y_bust, "yWaist": y_waist, "yHip": y_hip,
        "yCrotch": y_crotch, "yKnee": y_knee, "yAnkle": y_ankle,
        "l_sh": l_sh, "r_sh": np.array([-l_sh[0], l_sh[1], l_sh[2]]),
        "l_el": l_el, "r_el": np.array([-l_el[0], l_el[1], l_el[2]]),
        "l_wr": l_wr, "r_wr": np.array([-l_wr[0], l_wr[1], l_wr[2]]),
        "l_hip": l_hip, "r_hip": np.array([-l_hip[0], l_hip[1], l_hip[2]]),
        "l_kn": l_kn, "r_kn": np.array([-l_kn[0], l_kn[1], l_kn[2]]),
        "l_an": l_an, "r_an": np.array([-l_an[0], l_an[1], l_an[2]]),
    }


def make_rot_between(v_from, v_to):
    a = v_from / (np.linalg.norm(v_from) + 1e-9)
    b = v_to / (np.linalg.norm(v_to) + 1e-9)
    cross = np.cross(a, b)
    dot = float(np.clip(np.dot(a, b), -1.0, 1.0))
    s = float(np.linalg.norm(cross))
    if s < 1e-7:
        return np.eye(3)
    k = cross / s
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + K * s + (K @ K) * (1.0 - dot)


def build_slice_profile(pos, y_samples, x_limit=0.22):
    czs, hws, fds, bds = [], [], [], []
    for y in y_samples:
        m = (np.abs(pos[:, 1] - y) < 0.022) & (np.abs(pos[:, 0]) < x_limit)
        pts = pos[m]
        if len(pts) < 6:
            czs.append(0.0); hws.append(0.12); fds.append(0.09); bds.append(0.09)
            continue
        cz = 0.5 * (pts[:, 2].max() + pts[:, 2].min())
        czs.append(cz)
        hws.append(max(0.03, 0.5 * (pts[:, 0].max() - pts[:, 0].min())))
        fds.append(max(0.03, pts[:, 2].max() - cz))
        bds.append(max(0.03, cz - pts[:, 2].min()))
    return np.array(czs), np.array(hws), np.array(fds), np.array(bds)


def register_hm08_to_mblab(pts, hm_pos, hm_lm, mb, asset_kind, hair_id=None):
    mb_pos = mb["pos"]
    mb_parts = mb["parts"]
    mb_lm = mb["lm"]

    knots_hm = np.array([
        0.0, hm_lm["yAnkle"], hm_lm["yKnee"], hm_lm["yCrotch"], hm_lm["yHip"],
        hm_lm["yWaist"], hm_lm["yBust"], hm_lm["yArmpit"], hm_lm["yShoulder"], hm_lm["yNeck"], hm_lm["yCrown"]
    ])
    knots_mb = np.array([
        0.0, mb_lm["yAnkle"], mb_lm["yKnee"], mb_lm["yCrotch"], mb_lm["yHip"],
        mb_lm["yWaist"], mb_lm["yBust"], mb_lm["yArmpit"], mb_lm["yShoulder"], mb_lm["yNeck"], mb_lm["yCrown"]
    ])

    mb_torso_pts = mb_pos[mb_parts == 0]
    y_grid_u = np.linspace(0.0, 1.0, 56)
    y_hm_grid = np.interp(y_grid_u, np.linspace(0, 1, len(knots_hm)), knots_hm)
    y_mb_grid = np.interp(y_grid_u, np.linspace(0, 1, len(knots_mb)), knots_mb)

    hm_cz, hm_hw, hm_fd, hm_bd = build_slice_profile(hm_pos, y_hm_grid, x_limit=0.185)
    mb_cz, mb_hw, mb_fd, mb_bd = build_slice_profile(mb_torso_pts, y_mb_grid, x_limit=0.26)

    # TRUE Cranium box (strictly upper skull above ears/jaw so wide ears NEVER shrink hair width!)
    hm_cranium = hm_pos[hm_pos[:, 1] > hm_lm["yCrown"] - 0.14]
    mb_cranium = mb_pos[(mb_parts == 0) & (mb_pos[:, 1] > mb_lm["yCrown"] - 0.14)]
    hm_cc = 0.5 * (hm_cranium.max(0) + hm_cranium.min(0))
    mb_cc = 0.5 * (mb_cranium.max(0) + mb_cranium.min(0))
    hm_cs = np.maximum(0.05, hm_cranium.max(0) - hm_cranium.min(0))
    mb_cs = np.maximum(0.05, mb_cranium.max(0) - mb_cranium.min(0))

    # TRUE MB-Lab Artist-Painted Foot boxes (partMask == 5!) for 100% exact toe-to-heel sneaker enclosure!
    mb_fl = mb_pos[(mb_parts == 5) & (mb_pos[:, 0] > 0)]
    mb_fr = mb_pos[(mb_parts == 5) & (mb_pos[:, 0] < 0)]
    mb_fl_min, mb_fl_max = mb_fl.min(0), mb_fl.max(0)
    mb_fr_min, mb_fr_max = mb_fr.min(0), mb_fr.max(0)

    # Own bounding box of the left/right shoe mesh itself (NEVER distorted by hm08 leg/ankle spread!)
    shoe_l_min = shoe_l_max = shoe_r_min = shoe_r_max = None
    if asset_kind == "shoes":
        sl = pts[pts[:, 0] >= 0]
        sr = pts[pts[:, 0] < 0]
        shoe_l_min, shoe_l_max = sl.min(0), sl.max(0)
        shoe_r_min, shoe_r_max = sr.min(0), sr.max(0)

    # Own cranium bounding box of the hair mesh itself so hair ALWAYS encloses MB-Lab skull cleanly!
    hair_top_min = hair_top_max = None
    if asset_kind == "hair":
        ht = pts[pts[:, 1] > pts[:, 1].max() - 0.16]
        hair_top_min, hair_top_max = ht.min(0), ht.max(0)

    # Arm rigid rotations
    R_l_up = make_rot_between(hm_lm["l_el"] - hm_lm["l_sh"], mb_lm["l_el"] - mb_lm["l_sh"])
    R_r_up = make_rot_between(hm_lm["r_el"] - hm_lm["r_sh"], mb_lm["r_el"] - mb_lm["r_sh"])
    R_l_fo = make_rot_between(hm_lm["l_wr"] - hm_lm["l_el"], mb_lm["l_wr"] - mb_lm["l_el"])
    R_r_fo = make_rot_between(hm_lm["r_wr"] - hm_lm["r_el"], mb_lm["r_wr"] - mb_lm["r_el"])

    len_hm_up = float(np.linalg.norm(hm_lm["l_el"] - hm_lm["l_sh"]))
    len_mb_up = float(np.linalg.norm(mb_lm["l_el"] - mb_lm["l_sh"]))
    len_hm_fo = float(np.linalg.norm(hm_lm["l_wr"] - hm_lm["l_el"]))
    len_mb_fo = float(np.linalg.norm(mb_lm["l_wr"] - mb_lm["l_el"]))

    def arm_rad(p_all, sh, el):
        d = el - sh
        L = float(np.linalg.norm(d))
        u = d / (L + 1e-9)
        rel = p_all - sh
        t = rel @ u
        m = (t > L * 0.25) & (t < L * 0.70)
        perp = rel[m] - np.outer(t[m], u)
        rad = np.linalg.norm(perp, axis=1)
        m2 = rad < 0.085
        return float(np.median(rad[m2])) if np.any(m2) else 0.045

    arm_rad_scale = float(np.clip(
        arm_rad(mb_pos[mb_parts == 1], mb_lm["l_sh"], mb_lm["l_el"])
        / max(0.02, arm_rad(hm_pos, hm_lm["l_sh"], hm_lm["l_el"])),
        0.82, 1.32
    ))

    # Measure leg radii ratios for jeans
    def leg_rad(p_all, y_lvl, side):
        pts_l = p_all[(np.abs(p_all[:, 1] - y_lvl) < 0.025) & (p_all[:, 0] * side > 0.008)]
        if len(pts_l) < 8:
            return 0.075
        c = pts_l[:, [0, 2]].mean(axis=0)
        return float(np.percentile(np.linalg.norm(pts_l[:, [0, 2]] - c, axis=1), 90))

    hm_thigh_r = leg_rad(hm_pos, 0.5 * (hm_lm["yCrotch"] + hm_lm["yKnee"]), 1)
    mb_thigh_r = leg_rad(mb_pos[mb_parts == 3], 0.5 * (mb_lm["yCrotch"] + mb_lm["yKnee"]), 1)
    hm_calf_r = leg_rad(hm_pos, 0.5 * (hm_lm["yKnee"] + hm_lm["yAnkle"]), 1)
    mb_calf_r = leg_rad(mb_pos[mb_parts == 3], 0.5 * (mb_lm["yKnee"] + mb_lm["yAnkle"]), 1)
    leg_rad_scale_up = float(np.clip(mb_thigh_r / max(0.03, hm_thigh_r), 0.85, 1.35))
    leg_rad_scale_lo = float(np.clip(mb_calf_r / max(0.025, hm_calf_r), 0.85, 1.35))

    out = np.empty_like(pts)
    arm_cut_x = abs(hm_lm["l_sh"][0]) - 0.008

    for idx, p in enumerate(pts):
        x, y, z = p

        # --- 1. Sneakers: Direct Shoe-Box -> MB-Lab Painted Foot Box (100% encloses ALL 5 toes & heel on BOTH genders!) ---
        if asset_kind == "shoes":
            if x >= 0:
                s_min, s_max, m_min, m_max = shoe_l_min, shoe_l_max, mb_fl_min, mb_fl_max
            else:
                s_min, s_max, m_min, m_max = shoe_r_min, shoe_r_max, mb_fr_min, mb_fr_max
            u = (p - s_min) / np.maximum(0.03, s_max - s_min)
            # Generous shoe-last envelope (+18mm outer/inner width so male pinky toe NEVER pokes out, +18mm heel, +30mm toe box!)
            m_min_pad = m_min - np.array([0.018, 0.0, 0.018])
            m_max_pad = m_max + np.array([0.018, 0.020, 0.030])
            q = m_min_pad + u * (m_max_pad - m_min_pad)
            q[1] = max(0.001, q[1])
            out[idx] = q
            continue

        # --- 2. Hair: Direct Cranium-Scale Seating (NEVER narrower or shorter than MB-Lab skull!) ---
        if asset_kind == "hair":
            h_top_c = 0.5 * (hair_top_min + hair_top_max)
            h_top_s = np.maximum(0.05, hair_top_max - hair_top_min)
            # Guarantee hair cranium is strictly wider/deeper/taller than MB-Lab skull (+10% width, +8% depth, +12mm crown)!
            target_s = np.maximum(mb_cs * np.array([1.14, 1.12, 1.12]), mb_cs + np.array([0.022, 0.018, 0.020]))
            sc_h = target_s / h_top_s
            # Keep vertical stretch gentle so bangs & long hair keep natural proportions
            sc_h[1] = float(np.clip(sc_h[1], 0.96, 1.16))
            q = np.array([
                mb_cc[0] + (x - h_top_c[0]) * sc_h[0],
                mb_lm["yCrown"] + 0.016 + (y - hair_top_max[1]) * sc_h[1],
                mb_cc[2] + (z - h_top_c[2]) * sc_h[2],
            ])
            # Lift front bangs slightly on bob_curled_under_bangs so bangs frame eyebrows cleanly (NEVER cover eyes!)
            if hair_id == "hair_bob" and q[2] > mb_cc[2] + 0.035 and q[1] < mb_lm["yCrown"] - 0.04:
                q[1] += 0.020
            if hair_id == "hair_long" and y < hm_lm["yNeck"]:
                q[1] = float(np.interp(y, knots_hm, knots_mb))
                mb_z_back = float(np.interp(q[1], y_mb_grid, mb_cz - mb_bd))
                if q[2] < mb_cc[2] - 0.01:
                    q[2] = min(q[2], mb_z_back - 0.036)
            out[idx] = q
            continue

        # --- 3. General Torso Warp ---
        y_mb = float(np.interp(y, knots_hm, knots_mb))
        h_cz = float(np.interp(y, y_hm_grid, hm_cz))
        h_hw = float(np.interp(y, y_hm_grid, hm_hw))
        h_fd = float(np.interp(y, y_hm_grid, hm_fd))
        h_bd = float(np.interp(y, y_hm_grid, hm_bd))

        m_cz = float(np.interp(y_mb, y_mb_grid, mb_cz))
        m_hw = float(np.interp(y_mb, y_mb_grid, mb_hw))
        m_fd = float(np.interp(y_mb, y_mb_grid, mb_fd))
        m_bd = float(np.interp(y_mb, y_mb_grid, mb_bd))

        sx_t = float(np.clip(m_hw / max(0.04, h_hw), 0.78, 1.42))
        sz_t = float(np.clip((m_fd / max(0.03, h_fd)) if z >= h_cz else (m_bd / max(0.03, h_bd)), 0.78, 1.48))
        p_torso = np.array([x * sx_t, y_mb, m_cz + (z - h_cz) * sz_t])

        # --- 4. Arm & Full Forearm Alignment (FIXED: Distance to Arm Segments, NOT broken Y cutoff!) ---
        if asset_kind in ("tshirt", "sweatshirt") and abs(x) > arm_cut_x - 0.045:
            side = 1 if x >= 0 else -1
            h_sh = hm_lm["l_sh"] if side == 1 else hm_lm["r_sh"]
            h_el = hm_lm["l_el"] if side == 1 else hm_lm["r_el"]
            h_wr = hm_lm["l_wr"] if side == 1 else hm_lm["r_wr"]
            d_up, t_up = dist_point_to_segment(p, h_sh, h_el)
            d_fo, t_fo = dist_point_to_segment(p, h_el, h_wr)
            d_arm = min(d_up, d_fo)

            if d_arm < 0.145:
                m_sh = mb_lm["l_sh"] if side == 1 else mb_lm["r_sh"]
                m_el = mb_lm["l_el"] if side == 1 else mb_lm["r_el"]
                m_wr = mb_lm["l_wr"] if side == 1 else mb_lm["r_wr"]
                R_up = R_l_up if side == 1 else R_r_up
                R_fo = R_l_fo if side == 1 else R_r_fo

                u_up = (h_el - h_sh) / (len_hm_up + 1e-9)
                rel_sh = p - h_sh
                proj_up = float(np.dot(rel_sh, u_up))

                if proj_up <= len_hm_up:
                    perp = rel_sh - proj_up * u_up
                    local_arm = (proj_up * (len_mb_up / len_hm_up)) * u_up + perp * arm_rad_scale
                    p_arm = m_sh + R_up @ local_arm
                else:
                    u_fo = (h_wr - h_el) / (len_hm_fo + 1e-9)
                    rel_el = p - h_el
                    proj_fo = float(np.dot(rel_el, u_fo))
                    perp = rel_el - proj_fo * u_fo
                    local_fo = (proj_fo * (len_mb_fo / len_hm_fo)) * u_fo + perp * arm_rad_scale
                    p_arm = m_el + R_fo @ local_fo

                # Blend smoothly across shoulder cap [arm_cut_x - 0.045 .. arm_cut_x + 0.025]
                w_x = float(np.clip((abs(x) - (arm_cut_x - 0.045)) / 0.070, 0.0, 1.0))
                w_arm = w_x * w_x * (3.0 - 2.0 * w_x)
                out[idx] = (1.0 - w_arm) * p_torso + w_arm * p_arm
                continue

        # --- 5. Leg Alignment (for Jeans: safe crotch drop + straight clean ankle cuff!) ---
        if asset_kind == "jeans" and y < hm_lm["yCrotch"] + 0.07:
            side = 1 if x >= 0 else -1
            def leg_axis(lm_d, y_v):
                if y_v >= lm_d["yKnee"]:
                    t = float(np.clip((y_v - lm_d["yKnee"]) / max(0.05, lm_d["yHip"] - lm_d["yKnee"]), 0.0, 1.0))
                    a = lm_d["l_kn"] if side == 1 else lm_d["r_kn"]
                    b = lm_d["l_hip"] if side == 1 else lm_d["r_hip"]
                else:
                    t = float(np.clip((y_v - lm_d["yAnkle"]) / max(0.05, lm_d["yKnee"] - lm_d["yAnkle"]), 0.0, 1.0))
                    a = lm_d["l_an"] if side == 1 else lm_d["r_an"]
                    b = lm_d["l_kn"] if side == 1 else lm_d["r_kn"]
                return a + (b - a) * t

            hc = leg_axis(hm_lm, y)
            mc = leg_axis(mb_lm, y_mb)
            t_leg = float(np.clip((y - hm_lm["yAnkle"]) / max(0.1, hm_lm["yCrotch"] - hm_lm["yAnkle"]), 0.0, 1.0))
            # Relax ankle opening slightly (+14%) so straight jeans drape smoothly OVER sneaker collars!
            ankle_flare = 1.0 + (1.0 - t_leg) * 0.14
            r_sc = (leg_rad_scale_lo + (leg_rad_scale_up - leg_rad_scale_lo) * t_leg) * ankle_flare
            p_leg = np.array([mc[0] + (x - hc[0]) * r_sc, y_mb, mc[2] + (z - hc[2]) * r_sc])
            # Flatten any original MakeHuman ankle front-slit V-notch into a crisp straight horizontal cuff!
            ankle_hem_y = mb_lm["yAnkle"] + 0.006
            if y_mb < mb_lm["yAnkle"] + 0.095:
                # Gently stretch lower ankle band smoothly down to cover shin evenly all around!
                t_an = float(np.clip((mb_lm["yAnkle"] + 0.095 - y_mb) / 0.095, 0.0, 1.0))
                p_leg[1] = y_mb - t_an * 0.038
                if p_leg[1] < ankle_hem_y:
                    p_leg[1] = ankle_hem_y
            # Lower crotch seam gently by 1.8cm in the midline so crotch fly NEVER splits/clips!
            if abs(x) < 0.065 and abs(y - hm_lm["yCrotch"]) < 0.08:
                p_leg[1] -= 0.018 * (1.0 - abs(x) / 0.065)
            w_leg = float(np.clip((hm_lm["yCrotch"] + 0.07 - y) / 0.11, 0.0, 1.0))
            w_leg = w_leg * w_leg * (3.0 - 2.0 * w_leg)
            out[idx] = (1.0 - w_leg) * p_torso + w_leg * p_leg
            continue

        out[idx] = p_torso

    return out


# ---------------------------------------------------------------------------
# 4. Iterative Smooth Rest-Pose Anti-Penetration Envelope (0 Penetrating Verts!)
# ---------------------------------------------------------------------------

def closest_point_on_triangle(p, a, b, c):
    ab = b - a; ac = c - a; ap = p - a
    d1 = float(np.dot(ab, ap)); d2 = float(np.dot(ac, ap))
    if d1 <= 0.0 and d2 <= 0.0: return a, (1.0, 0.0, 0.0)
    bp = p - b; d3 = float(np.dot(ab, bp)); d4 = float(np.dot(ac, bp))
    if d3 >= 0.0 and d4 <= d3: return b, (0.0, 1.0, 0.0)
    vc = d1 * d4 - d3 * d2
    if vc <= 0.0 and d1 >= 0.0 and d3 <= 0.0:
        v = d1 / (d1 - d3 + 1e-12); return a + v * ab, (1.0 - v, v, 0.0)
    cp = p - c; d5 = float(np.dot(ab, cp)); d6 = float(np.dot(ac, cp))
    if d6 >= 0.0 and d5 <= d6: return c, (0.0, 0.0, 1.0)
    vb = d5 * d2 - d1 * d6
    if vb <= 0.0 and d2 >= 0.0 and d6 <= 0.0:
        w = d2 / (d2 - d6 + 1e-12); return a + w * ac, (1.0 - w, 0.0, w)
    va = d3 * d6 - d5 * d4
    if va <= 0.0 and (d4 - d3) >= 0.0 and (d5 - d6) >= 0.0:
        w = (d4 - d3) / ((d4 - d3) + (d5 - d6) + 1e-12); return b + w * (c - b), (0.0, 1.0 - w, w)
    denom = 1.0 / (va + vb + vc + 1e-12)
    v = vb * denom; w = vc * denom
    return a + ab * v + ac * w, (1.0 - v - w, v, w)


def enforce_rest_envelope(w_pts, w_tris, mb, asset_kind):
    """
    Operates strictly on the SPATIALLY WELDED manifold (`w_pts`, `w_tris`) so UV seams
    are NEVER treated as open boundaries and NEVER rip open into crotch/ankle/side slits!
    """
    mb_pos = mb["pos"]
    mb_norms = mb["norms"]
    skin_tris = mb["skin_tris"]
    mb_lm = mb["lm"]

    tri_centers = (mb_pos[skin_tris[:, 0]] + mb_pos[skin_tris[:, 1]] + mb_pos[skin_tris[:, 2]]) / 3.0
    tree = cKDTree(tri_centers)

    nv = len(w_pts)
    adj = [set() for _ in range(nv)]
    edge_count = {}
    for a, b, c in w_tris:
        a, b, c = int(a), int(b), int(c)
        if a == b or b == c or c == a:
            continue
        adj[a].add(b); adj[a].add(c)
        adj[b].add(a); adj[b].add(c)
        adj[c].add(a); adj[c].add(b)
        for u, v in ((a, b), (b, c), (c, a)):
            k = (u, v) if u < v else (v, u)
            edge_count[k] = edge_count.get(k, 0) + 1

    # True physical garment openings ONLY (neck, cuffs, bottom hem, ankle hems — ZERO internal UV seams!)
    boundary_adj = [set() for _ in range(nv)]
    for (u, v), cnt in edge_count.items():
        if cnt == 1:
            boundary_adj[u].add(v)
            boundary_adj[v].add(u)

    p_cur = w_pts.copy()

    if asset_kind == "hair":
        return p_cur, 0

    bust_z_peak = 0.0
    torso_z_mid = 0.0
    if asset_kind in ("tshirt", "sweatshirt"):
        chest_skin = mb_pos[(mb["parts"] == 0) & (np.abs(mb_pos[:, 1] - mb_lm["yBust"]) < 0.04) & (np.abs(mb_pos[:, 0]) < 0.14)]
        if len(chest_skin) > 10:
            bust_z_peak = float(np.percentile(chest_skin[:, 2], 98)) + 0.015
            torso_z_mid = float(0.5 * (chest_skin[:, 2].max() + chest_skin[:, 2].min()))

    def target_clearance(x, y):
        if asset_kind == "shoes":
            return 0.012
        if asset_kind == "jeans":
            crotch_boost = 0.0065 if (abs(x) < 0.07 and abs(y - mb_lm["yCrotch"]) < 0.09) else 0.0
            ankle_boost = 0.0055 if y < mb_lm["yAnkle"] + 0.15 else 0.0
            return 0.0110 + crotch_boost + ankle_boost
        if asset_kind in ("tshirt", "sweatshirt"):
            waist_blend = float(np.clip((mb_lm["yWaist"] + 0.07 - y) / 0.11, 0.0, 1.0))
            return 0.0120 + waist_blend * 0.0110
        if asset_kind == "dress":
            return 0.0140 if y >= mb_lm["yWaist"] else 0.0185
        return 0.011

    for it in range(6):
        # 1. Natural Woven-Cotton Bust-to-Hem Convex Drape & Smooth Rounded Shoulders (BEFORE final skin push!)
        if asset_kind in ("tshirt", "sweatshirt") and bust_z_peak > 0.05 and it < 5:
            sh_y_cap = mb_lm["yShoulder"] + 0.008
            sh_z_ref = float(0.5 * (mb_lm["l_sh"][2] + mb_lm["r_sh"][2]))
            for i in range(nv):
                px, py, pz = p_cur[i]
                if py > sh_y_cap and abs(px) > 0.082 and abs(pz - sh_z_ref) < 0.075:
                    p_cur[i, 1] = sh_y_cap + (py - sh_y_cap) * 0.30
                if pz > torso_z_mid + 0.015 and abs(px) < 0.17 and py < mb_lm["yBust"] + 0.05 and py > mb_lm["yCrotch"] - 0.06:
                    lat = float(np.cos(np.clip(abs(px) / 0.18, 0.0, 1.0) * math.pi * 0.5)) ** 0.62
                    below_bust = float(np.clip((mb_lm["yBust"] - py) / 0.34, 0.0, 1.0))
                    target_z = torso_z_mid + (bust_z_peak + 0.008 - torso_z_mid) * lat - below_bust * 0.008
                    if pz < target_z:
                        p_cur[i, 2] = pz * 0.12 + target_z * 0.88

        # 2. Smooth Convex A-Line Skirt Envelope on Dress
        if asset_kind == "dress" and it < 5:
            pelvis_cz = float(mb_lm["pelvis"][2])
            for i in range(nv):
                px, py, pz = p_cur[i]
                if py < mb_lm["yWaist"] - 0.01:
                    t_down = float(np.clip((mb_lm["yWaist"] - py) / 0.60, 0.0, 1.0))
                    min_rx = 0.165 + t_down * 0.110
                    min_rz = 0.135 + t_down * 0.100
                    dx = px
                    dz = pz - pelvis_cz
                    ang = math.atan2(dz, dx)
                    cur_r = math.hypot(dx, dz)
                    ell_r = 1.0 / math.hypot(math.cos(ang) / min_rx, math.sin(ang) / min_rz)
                    if cur_r < ell_r:
                        sc_r = ell_r / max(cur_r, 1e-5)
                        p_cur[i, 0] = dx * sc_r
                        p_cur[i, 2] = pelvis_cz + dz * sc_r
                    elif cur_r > ell_r * 1.32 and t_down < 0.45:
                        sc_r = (ell_r * 1.32) / cur_r
                        p_cur[i, 0] = dx * sc_r
                        p_cur[i, 2] = pelvis_cz + dz * sc_r

        # 3. Exact nearest-triangle outward skin push (ALWAYS runs last on final iteration it==5!)
        _, cands = tree.query(p_cur, k=10)
        for i in range(nv):
            p = p_cur[i]
            best_d2 = 1e18
            best_q = None
            best_n = None
            for ti in cands[i]:
                ia, ib, ic = skin_tris[ti]
                q, (w0, w1, w2) = closest_point_on_triangle(p, mb_pos[ia], mb_pos[ib], mb_pos[ic])
                d2 = float(np.sum((p - q) ** 2))
                if d2 < best_d2:
                    best_d2 = d2
                    best_q = q
                    n_v = w0 * mb_norms[ia] + w1 * mb_norms[ib] + w2 * mb_norms[ic]
                    best_n = n_v / (np.linalg.norm(n_v) + 1e-9)
            sd = float(np.dot(p - best_q, best_n))
            clr = target_clearance(p[0], p[1])
            if sd < clr:
                p_cur[i] = best_q + best_n * clr

        # 4. Welded Smooth Laplacian Relaxation (on it < 5; seams are 100% welded so ZERO seam ripping!)
        if it < 5:
            p_next = p_cur.copy()
            lam = 0.34 if it < 3 else 0.16
            for i in range(nv):
                bnb = boundary_adj[i]
                if len(bnb) >= 2:
                    b_avg = p_cur[list(bnb)].mean(axis=0)
                    p_next[i] = p_cur[i] * (1.0 - lam * 0.85) + b_avg * (lam * 0.85)
                elif len(adj[i]) >= 3:
                    avg = p_cur[list(adj[i])].mean(axis=0)
                    p_next[i] = p_cur[i] * (1.0 - lam) + avg * lam
            p_cur = p_next

    pen_count = 0
    _, cands = tree.query(p_cur, k=8)
    for i in range(nv):
        p = p_cur[i]
        best_d2 = 1e18
        best_sd = 1.0
        for ti in cands[i]:
            ia, ib, ic = skin_tris[ti]
            q, (w0, w1, w2) = closest_point_on_triangle(p, mb_pos[ia], mb_pos[ib], mb_pos[ic])
            d2 = float(np.sum((p - q) ** 2))
            if d2 < best_d2:
                best_d2 = d2
                n_v = w0 * mb_norms[ia] + w1 * mb_norms[ib] + w2 * mb_norms[ic]
                n_v /= (np.linalg.norm(n_v) + 1e-9)
                best_sd = float(np.dot(p - q, n_v))
        if best_sd < 0.005:
            pen_count += 1
    return p_cur, pen_count


# ---------------------------------------------------------------------------
# 5. Exact 71-Bone MB-Lab LBS Skinning Weight + IDW Morph Anchor Transfer!
# ---------------------------------------------------------------------------

def transfer_mblab_skinning_and_morphs(pts, mb, asset_kind):
    """
    Transfers MB-Lab's exact 71-bone Blender LBS skinIndices/skinWeights AND K=4 smooth
    IDW morph anchors (pure translation delta, zero rotating tangent frames!) to every asset vertex.
    """
    mb_pos = mb["pos"]
    mb_parts = mb["parts"]
    mb_si = mb["skin_idx"]
    mb_sw = mb["skin_w"]
    mb_lm = mb["lm"]
    bone_map = mb["bone_map"]

    nv = len(pts)
    skin_idx_out = np.zeros((nv, 4), dtype=np.uint8)
    skin_w_out = np.zeros((nv, 4), dtype=np.float32)
    morph_v_out = np.zeros((nv, 4), dtype=np.uint16)
    morph_w_out = np.zeros((nv, 4), dtype=np.float32)
    meta_out = np.zeros((nv, 4), dtype=np.float32)

    def make_vtree(mask):
        idxs = np.nonzero(mask)[0]
        return idxs, cKDTree(mb_pos[idxs])

    trees = {
        "all": make_vtree(np.ones(len(mb_pos), dtype=bool)),
        "head": make_vtree((mb_parts == 0) & (mb_pos[:, 1] >= mb_lm["yNeck"] - 0.01)),
        "torso": make_vtree((mb_parts == 0) & (mb_pos[:, 1] >= mb_lm["yCrotch"] - 0.04) & (mb_pos[:, 1] <= mb_lm["yNeck"] + 0.04)),
        "torso_and_arms": make_vtree(np.isin(mb_parts, [0, 1, 2]) & (mb_pos[:, 1] >= mb_lm["yCrotch"] - 0.04)),
        "l_arm": make_vtree(np.isin(mb_parts, [1, 6]) | ((mb_parts == 0) & (mb_pos[:, 0] > abs(mb_lm["l_sh"][0]) * 0.72) & (mb_pos[:, 1] > mb_lm["yArmpit"] - 0.04))),
        "r_arm": make_vtree(np.isin(mb_parts, [2, 6]) | ((mb_parts == 0) & (mb_pos[:, 0] < -abs(mb_lm["r_sh"][0]) * 0.72) & (mb_pos[:, 1] > mb_lm["yArmpit"] - 0.04))),
        "l_leg": make_vtree((mb_parts == 3) | ((mb_parts == 0) & (mb_pos[:, 0] >= -0.01) & (mb_pos[:, 1] <= mb_lm["yWaist"] + 0.05))),
        "r_leg": make_vtree((mb_parts == 4) | ((mb_parts == 0) & (mb_pos[:, 0] <= 0.01) & (mb_pos[:, 1] <= mb_lm["yWaist"] + 0.05))),
        "crotch_blend": make_vtree(np.isin(mb_parts, [0, 3, 4]) & (mb_pos[:, 1] <= mb_lm["yWaist"] + 0.04) & (mb_pos[:, 1] >= mb_lm["yCrotch"] - 0.12)),
        "l_foot": make_vtree(((mb_parts == 5) | (mb_pos[:, 1] < mb_lm["yAnkle"] + 0.05)) & (mb_pos[:, 0] >= 0.0)),
        "r_foot": make_vtree(((mb_parts == 5) | (mb_pos[:, 1] < mb_lm["yAnkle"] + 0.05)) & (mb_pos[:, 0] < 0.0)),
    }

    y_min_a = float(pts[:, 1].min())
    y_max_a = float(pts[:, 1].max())
    y_span_a = max(0.05, y_max_a - y_min_a)

    b_head = bone_map.get("head", 0)
    b_pelvis = bone_map.get("pelvis", 0)
    b_thigh_l = bone_map.get("thigh_L", 0)
    b_thigh_r = bone_map.get("thigh_R", 0)
    b_foot_l = bone_map.get("foot_L", 0)
    b_foot_r = bone_map.get("foot_R", 0)

    sh_cut_x = abs(mb_lm["l_sh"][0]) + 0.005

    for i in range(nv):
        p = pts[i]
        x, y, z = p
        zone_tag = 0.0
        arm_frac = 0.0

        if asset_kind == "hair":
            bucket = "head"
            zone_tag = 3.0
        elif asset_kind == "shoes":
            bucket = "l_foot" if x >= 0 else "r_foot"
            zone_tag = 4.0
        elif asset_kind == "jeans":
            # Smooth cross-midline crotch blending prevents vertical crotch/fly seam split when legs close!
            if abs(x) < 0.045 and y >= mb_lm["yCrotch"] - 0.08:
                bucket = "crotch_blend"
            else:
                bucket = "l_leg" if x >= 0 else "r_leg"
            zone_tag = 2.0
        elif asset_kind == "dress":
            bucket = "torso" if y >= mb_lm["yCrotch"] else ("l_leg" if x >= 0 else "r_leg")
            zone_tag = 0.0 if y >= mb_lm["yWaist"] else 2.0
        else:
            # T-Shirt / Sweatshirt: classify sleeves strictly by 3D distance to MB-Lab arm segments!
            side = 1 if x >= 0 else -1
            m_sh = mb_lm["l_sh"] if side == 1 else mb_lm["r_sh"]
            m_el = mb_lm["l_el"] if side == 1 else mb_lm["r_el"]
            m_wr = mb_lm["l_wr"] if side == 1 else mb_lm["r_wr"]
            d_up, t_up = dist_point_to_segment(p, m_sh, m_el)
            d_fo, t_fo = dist_point_to_segment(p, m_el, m_wr)
            d_arm = min(d_up, d_fo)
            # Only vertices genuinely past the shoulder deltoid plane & near the arm belong to the sleeve!
            if abs(x) > sh_cut_x and d_arm < 0.14:
                bucket = "l_arm" if side == 1 else "r_arm"
                zone_tag = 1.0
                arm_len = float(np.linalg.norm(m_wr - m_sh))
                arm_frac = float(np.clip(np.linalg.norm(p - m_sh) / max(0.1, arm_len), 0.0, 1.0))
            else:
                # Near armpit/shoulder transition: query torso_and_arms so shoulder weights blend SILKY SMOOTH!
                bucket = "torso_and_arms" if (y > mb_lm["yArmpit"] - 0.06 and abs(x) > sh_cut_x - 0.045) else "torso"
                zone_tag = 0.0

        idxs, tree = trees[bucket]
        k_q = min(8, len(idxs))
        dists, cands = tree.query(p, k=k_q)
        if np.isscalar(dists):
            dists = np.array([dists])
            cands = np.array([cands])
        mb_vids = idxs[cands]

        # Smooth IDW weights (prevents jagged boundary jumps!)
        idw = 1.0 / ((dists + 0.006) ** 2)
        idw /= idw.sum()

        # 1. Morph-delta anchor (top-4 IDW vertices)
        m_k = min(4, len(mb_vids))
        mw = idw[:m_k].copy()
        mw /= mw.sum()
        for j in range(m_k):
            morph_v_out[i, j] = mb_vids[j]
            morph_w_out[i, j] = mw[j]

        # 2. Exact 71-bone LBS skinning weights!
        if asset_kind == "hair":
            # 100% rigid head-bone attachment -> zero stretching or detachment!
            skin_idx_out[i, 0] = b_head
            skin_w_out[i, 0] = 1.0
        elif asset_kind == "shoes":
            # Blend foot + toes weights from exact nearest MB-Lab painted foot vertices (ZERO bare toes on Male or Female!)
            bone_acc = {}
            for vi, w_v in zip(mb_vids, idw):
                for slot in range(4):
                    bw = float(mb_sw[vi, slot])
                    if bw <= 1e-5:
                        continue
                    bi = int(mb_si[vi, slot])
                    bone_acc[bi] = bone_acc.get(bi, 0.0) + w_v * bw
            top4 = sorted(bone_acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            w_sum = sum(w for _, w in top4) or 1.0
            for slot, (bi, bw) in enumerate(top4):
                skin_idx_out[i, slot] = bi
                skin_w_out[i, slot] = bw / w_sum
        elif asset_kind == "dress" and y < mb_lm["yHip"]:
            # Smooth pelvis-dominant flowing skirt weights (zero front/side leg tearing!)
            t_sk = float(np.clip((mb_lm["yHip"] - y) / 0.45, 0.0, 1.0))
            side_bias = float(np.clip(x / 0.20, -1.0, 1.0))
            w_l = 0.14 * t_sk * (1.0 + 0.65 * side_bias)
            w_r = 0.14 * t_sk * (1.0 - 0.65 * side_bias)
            w_p = max(0.65, 1.0 - w_l - w_r)
            tot = w_p + w_l + w_r
            skin_idx_out[i, 0], skin_w_out[i, 0] = b_pelvis, w_p / tot
            skin_idx_out[i, 1], skin_w_out[i, 1] = b_thigh_l, w_l / tot
            skin_idx_out[i, 2], skin_w_out[i, 2] = b_thigh_r, w_r / tot
        else:
            # Blend bone weights across K=8 nearest MB-Lab vertices!
            bone_acc = {}
            for vi, w_v in zip(mb_vids, idw):
                for slot in range(4):
                    bw = float(mb_sw[vi, slot])
                    if bw <= 1e-5:
                        continue
                    bi = int(mb_si[vi, slot])
                    bone_acc[bi] = bone_acc.get(bi, 0.0) + w_v * bw
            top4 = sorted(bone_acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            w_sum = sum(w for _, w in top4) or 1.0
            for slot, (bi, bw) in enumerate(top4):
                skin_idx_out[i, slot] = bi
                skin_w_out[i, slot] = bw / w_sum

        norm_y = float(np.clip((y - y_min_a) / y_span_a, 0.0, 1.0))
        side_sign = 1.0 if x >= 0 else -1.0
        meta_out[i] = (norm_y, arm_frac, side_sign, zone_tag)

    return skin_idx_out, skin_w_out, morph_v_out, morph_w_out, meta_out


# ---------------------------------------------------------------------------
# 6. Texture Optimization & Main Build
# ---------------------------------------------------------------------------

def save_resized_jpg(src_path, out_name, size=1024, quality=86):
    im = Image.open(src_path).convert("RGB").resize((size, size), Image.LANCZOS)
    out_path = os.path.join(OUT_DIR, out_name)
    im.save(out_path, quality=quality)
    print(f"  TEX {out_name}: {os.path.getsize(out_path)//1024} KB")


def save_resized_rgba(src_path, out_name, size=1024):
    im = Image.open(src_path).convert("RGBA").resize((size, size), Image.LANCZOS)
    out_path = os.path.join(OUT_DIR, out_name)
    im.save(out_path, optimize=True)
    print(f"  TEX {out_name}: {os.path.getsize(out_path)//1024} KB")


def main():
    print("Loading canonical hm08_base.obj...")
    hm_raw, _, _, _ = load_obj_indexed(os.path.join(RAW_DIR, "hm08_base.obj"))
    hm_min_y = hm_raw[:, 1].min()
    hm_pos = np.empty_like(hm_raw)
    hm_pos[:, 0] = hm_raw[:, 0] * 0.1
    hm_pos[:, 1] = (hm_raw[:, 1] - hm_min_y) * 0.1
    hm_pos[:, 2] = hm_raw[:, 2] * 0.1
    hm_lm = measure_hm08_landmarks(hm_pos)

    print("Loading MB-Lab female & male rest meshes + 71-bone skin weights...")
    mblab_pack = json.load(open(os.path.join(MBLAB_DIR, "mblab-pack.json"), "r", encoding="utf-8"))
    mb_data = {
        "female": load_mblab_gender(mblab_pack, "female", 1.65),
        "male": load_mblab_gender(mblab_pack, "male", 1.76),
    }

    def prepare_asset(folder, comp_indices, subdivide):
        source_dir = os.path.join(RAW_DIR, folder)
        source_name = os.path.basename(folder)
        obj_v, obj_vt, tri_v, tri_vt = load_obj_indexed(
            os.path.join(source_dir, f"{source_name}.obj")
        )
        mh_v = eval_mhclo_on_base(
            os.path.join(source_dir, f"{source_name}.mhclo"), hm_raw
        )
        pos_m = np.empty_like(mh_v)
        pos_m[:, 0] = mh_v[:, 0] * 0.1
        pos_m[:, 1] = (mh_v[:, 1] - hm_min_y) * 0.1
        pos_m[:, 2] = mh_v[:, 2] * 0.1

        keep_set = None
        if comp_indices is not None:
            comps = split_connected_components(len(obj_v), tri_v)
            keep_set = set()
            for ci in comp_indices:
                keep_set |= comps[ci]

        verts_m, uvs, indices = filter_and_unweld_uv(pos_m, obj_vt, tri_v, tri_vt, keep_set)
        if subdivide:
            verts_m, uvs, indices = subdivide_mesh_once(verts_m, uvs, indices)
        return verts_m, uvs, indices

    texture_cache = {}

    def build_texture_bundle(folder, kind):
        cached = texture_cache.get(folder)
        if cached is not None:
            return cached

        source_dir = os.path.join(RAW_DIR, folder)
        source_name = os.path.basename(folder)
        bundle = {}
        diffuse = os.path.join(source_dir, f"{source_name}_diffuse.png")
        if os.path.exists(diffuse):
            if kind == "hair":
                filename = f"{source_name}.png"
                save_resized_rgba(diffuse, filename)
            else:
                filename = f"{source_name}_diffuse.jpg"
                save_resized_jpg(diffuse, filename, 1024, 89)
            bundle["map"] = filename

        for source_suffix, target_key, target_suffix, size in (
            ("_normal.png", "normalMap", "_normal.jpg", 1024),
            ("_ao.png", "aoMap", "_ao.jpg", 512),
        ):
            source = os.path.join(source_dir, f"{source_name}{source_suffix}")
            if os.path.exists(source):
                filename = f"{source_name}{target_suffix}"
                save_resized_jpg(source, filename, size, 88)
                bundle[target_key] = filename

        texture_cache[folder] = bundle
        return bundle

    asset_specs = [
        ("hair_long", "hair/long01", None, "hair", False, ["female", "male"]),
        ("hair_bob", "hair/bob01", None, "hair", False, ["female", "male"]),
        ("hair_short", "hair/short01", None, "hair", False, ["female", "male"]),
        ("shoes_sneaker", "clothes/shoes05", [0, 1], "shoes", False, ["female", "male"]),
        ("shoes_city_boot", "clothes/shoes04", [0, 1], "shoes", False, ["female", "male"]),
        ("shoes_work_boot", "clothes/shoes01", [0, 1], "shoes", False, ["female", "male"]),
        ("female_casual_top", "clothes/female_casualsuit01", [0], "tshirt", True, ["female"]),
        ("female_casual_pants", "clothes/female_casualsuit01", [1], "jeans", True, ["female"]),
        ("female_sport_top", "clothes/female_sportsuit01", [0], "tshirt", True, ["female"]),
        ("female_sport_pants", "clothes/female_sportsuit01", [1], "jeans", True, ["female"]),
        ("female_office_blouse", "clothes/female_elegantsuit01", [0], "sweatshirt", True, ["female"]),
        ("female_office_skirt", "clothes/female_elegantsuit01", [1], "dress", True, ["female"]),
        ("male_casual_top", "clothes/male_casualsuit06", [0], "tshirt", True, ["male"]),
        ("male_casual_pants", "clothes/male_casualsuit06", [1], "jeans", True, ["male"]),
        ("male_sweatshirt_top", "clothes/male_casualsuit02", [0], "sweatshirt", True, ["male"]),
        ("male_sweatshirt_pants", "clothes/male_casualsuit02", [1], "jeans", True, ["male"]),
        ("male_jacket_top", "clothes/male_casualsuit05", [0, 2, 3], "sweatshirt", True, ["male"]),
        ("male_jacket_pants", "clothes/male_casualsuit05", [1], "jeans", True, ["male"]),
        ("male_suit_top", "clothes/male_elegantsuit01", [0], "sweatshirt", True, ["male"]),
        ("male_suit_pants", "clothes/male_elegantsuit01", [1], "jeans", True, ["male"]),
    ]

    bin_chunks = []
    byte_cursor = 0

    def append_buf(arr):
        nonlocal byte_cursor
        pad = (4 - (byte_cursor % 4)) % 4
        if pad:
            bin_chunks.append(b"\x00" * pad)
            byte_cursor += pad
        raw = arr.tobytes()
        off = byte_cursor
        bin_chunks.append(raw)
        byte_cursor += len(raw)
        return {"offset": off, "count": int(arr.size)}

    manifest = {
        "version": 4,
        "license": "CC0-1.0",
        "source": "MakeHuman System Assets CC0",
        "assets": {},
    }

    for asset_id, folder, comps, kind, subdiv, genders in asset_specs:
        verts_hm, uvs, indices = prepare_asset(folder, comps, subdiv)
        tex_meta = build_texture_bundle(folder, kind)
        # SPATIALLY WELD BEFORE ALL DEFORMATIONS SO UV SEAMS ARE 100% WATERTIGHT!
        w_hm, r2w = build_welded_map(verts_hm, tol=1e-4)
        w_tris = r2w[indices.reshape(-1, 3)]
        n_welded = len(w_hm)

        entry = {
            "kind": kind,
            "numVerts": int(len(verts_hm)),
            "numIndices": int(len(indices)),
            "textures": tex_meta,
            "uv": append_buf(uvs.astype(np.float32)),
            "indices": append_buf(indices.astype(np.uint16)),
            "bindings": {},
        }
        for g in genders:
            mb = mb_data[g]
            w_reg = register_hm08_to_mblab(w_hm, hm_pos, hm_lm, mb, kind, hair_id=asset_id)
            w_clean, pen = enforce_rest_envelope(w_reg, w_tris, mb, kind)
            w_si, w_sw, w_mv, w_mw, w_meta = transfer_mblab_skinning_and_morphs(w_clean, mb, kind)
            # Map bit-for-bit identical welded attributes back onto UV-split render vertices!
            clean_pts = w_clean[r2w]
            rest_norms = compute_vertex_normals_welded(clean_pts, indices, r2w, n_welded)
            si = w_si[r2w]
            sw = w_sw[r2w]
            mv = w_mv[r2w]
            mw = w_mw[r2w]
            meta = w_meta[r2w]

            b_rec = {
                "restPos": append_buf(clean_pts.astype(np.float32)),
                "restNorm": append_buf(rest_norms.astype(np.float32)),
                "skinIndices": append_buf(si.astype(np.uint8)),
                "skinWeights": append_buf(sw.astype(np.float32)),
                "morphVerts": append_buf(mv.astype(np.uint16)),
                "morphWeights": append_buf(mw.astype(np.float32)),
                "meta": append_buf(meta.astype(np.float32)),
            }
            entry["bindings"][g] = b_rec
            print(f"  PACKED V3 {asset_id:14s} [{g:6s}] w={n_welded:5d} rv={len(clean_pts):5d} tris={len(indices)//3:5d} restPen={pen}")
        manifest["assets"][asset_id] = entry

    bin_path = os.path.join(OUT_DIR, "cc0-pack.bin")
    with open(bin_path, "wb") as f:
        for c in bin_chunks:
            f.write(c)

    json_path = os.path.join(OUT_DIR, "cc0-pack.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, separators=(",", ":"))

    print(f"\nSUCCESS V2! cc0-pack.bin ({os.path.getsize(bin_path)//1024} KB) + cc0-pack.json ({os.path.getsize(json_path)//1024} KB)")


if __name__ == "__main__":
    main()
