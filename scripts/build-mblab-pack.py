#!/usr/bin/env python3
"""
Offline MB-Lab (ManuelBastioniLAB) Asset Packer for MorphFit Atelier.
Reads directly from scripts/mblab-cache/ (zero Blender install required!) and outputs:
  - public/assets/mblab/mblab-pack.json
  - public/assets/mblab/mblab-female.bin  (East-Asian female f_as01: 18,210 verts, 71 bones, ~66 anatomical morphs)
  - public/assets/mblab/mblab-male.bin    (East-Asian male m_as01: 17,996 verts, 71 bones, ~60 anatomical morphs)
  - public/assets/mblab/*.jpg / *.png     (1024x1024 PBR Asian skin albedo, pore bump, roughness, iris, sclera, lashes)
"""

import json
import math
import os
import struct
from pathlib import Path
from PIL import Image

CACHE = Path("scripts/mblab-cache")
OUT_DIR = Path("public/assets/mblab")
OUT_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# 1. Pure-Python Blender 4.01 SDNA Reader
# ---------------------------------------------------------------------------

class BlendReader:
    def __init__(self, blend_path: Path):
        self.raw = blend_path.read_bytes()
        assert self.raw[:7] == b"BLENDER", "Not a valid .blend file"
        self.ptr_size = 8 if self.raw[7:8] == b"-" else 4
        self.endian = "<" if self.raw[8:9] == b"v" else ">"
        hdr_fmt = self.endian + ("4sIQII" if self.ptr_size == 8 else "4sIIII")
        hdr_size = struct.calcsize(hdr_fmt)

        self.blocks = []
        self.by_addr = {}
        dna_raw = None
        pos = 12
        while pos < len(self.raw):
            code, size, old_addr, sdna_idx, count = struct.unpack_from(hdr_fmt, self.raw, pos)
            cs = code.rstrip(b"\x00").decode("latin1")
            ds = pos + hdr_size
            if cs == "ENDB":
                break
            if cs == "DNA1":
                dna_raw = self.raw[ds : ds + size]
            b = (cs, size, old_addr, sdna_idx, count, ds)
            self.blocks.append(b)
            self.by_addr[old_addr] = b
            pos = ds + size

        assert dna_raw is not None, "DNA1 block missing"
        self._parse_dna(dna_raw)

    def _parse_dna(self, dna: bytes):
        e = self.endian
        p = 8
        n_names = struct.unpack_from(e + "I", dna, p)[0]; p += 4
        names = []
        for _ in range(n_names):
            end = dna.index(b"\x00", p)
            names.append(dna[p:end].decode("latin1"))
            p = end + 1
        p = (p + 3) & ~3; p += 4

        n_types = struct.unpack_from(e + "I", dna, p)[0]; p += 4
        types = []
        for _ in range(n_types):
            end = dna.index(b"\x00", p)
            types.append(dna[p:end].decode("latin1"))
            p = end + 1
        p = (p + 3) & ~3; p += 4

        tlen = struct.unpack_from(e + f"{n_types}H", dna, p); p += n_types * 2
        p = (p + 3) & ~3; p += 4

        n_strc = struct.unpack_from(e + "I", dna, p)[0]; p += 4
        self.smap = {}
        for sidx in range(n_strc):
            ti, nf = struct.unpack_from(e + "HH", dna, p); p += 4
            fields = []
            off = 0
            for _ in range(nf):
                ft, fn = struct.unpack_from(e + "HH", dna, p); p += 4
                nm = names[fn]
                fsz = self.ptr_size if (nm.startswith("*") or nm.startswith("(*")) else tlen[ft]
                arr = 1
                if "[" in nm:
                    for part in nm.split("[")[1:]:
                        arr *= int(part.split("]")[0])
                fsz *= arr
                fields.append((types[ft], nm, off, fsz))
                off += fsz
            self.smap[types[ti]] = (sidx, fields, off)

    def foff(self, sname: str, field: str) -> int:
        for _, nm, off, _ in self.smap[sname][1]:
            if nm.lstrip("*").split("[")[0] == field:
                return off
        raise KeyError(f"{sname}.{field} not found")

    def read_ptr(self, off: int) -> int:
        return struct.unpack_from("<Q", self.raw, off)[0]

    def read_i32(self, off: int) -> int:
        return struct.unpack_from("<i", self.raw, off)[0]

    def read_cstr(self, off: int, maxlen: int = 66) -> str:
        return self.raw[off : off + maxlen].split(b"\x00")[0].decode("latin1", errors="replace")

    def get_cd_layers(self, mesh_ds: int, cd_field: str):
        base = mesh_ds + self.foff("Mesh", cd_field)
        tot = self.read_i32(base + self.foff("CustomData", "totlayer"))
        lp = self.read_ptr(base + self.foff("CustomData", "layers"))
        cdl_size = self.smap["CustomDataLayer"][2]
        o_name = self.foff("CustomDataLayer", "name")
        o_data = self.foff("CustomDataLayer", "data")
        layers = {}
        if lp and lp in self.by_addr:
            lb = self.by_addr[lp]
            for i in range(tot):
                lo = lb[5] + i * cdl_size
                nm = self.read_cstr(lo + o_name, 68)
                dp = self.read_ptr(lo + o_data)
                if dp and dp in self.by_addr:
                    layers[nm] = self.by_addr[dp]
        return layers

    def extract_mesh(self, mesh_id_name: str):
        id_name_off = self.foff("ID", "name")
        target_b = None
        for b in self.blocks:
            if b[0] == "ME" and self.read_cstr(b[5] + id_name_off) == mesh_id_name:
                target_b = b
                break
        assert target_b is not None, f"Mesh {mesh_id_name} not found"
        ds = target_b[5]

        totvert = self.read_i32(ds + self.foff("Mesh", "totvert"))
        totpoly = self.read_i32(ds + self.foff("Mesh", "totpoly"))
        totloop = self.read_i32(ds + self.foff("Mesh", "totloop"))

        # Material slot names
        totcol = struct.unpack_from("<h", self.raw, ds + self.foff("Mesh", "totcol"))[0]
        mp = self.read_ptr(ds + self.foff("Mesh", "mat"))
        mat_names = []
        if mp and mp in self.by_addr:
            mb = self.by_addr[mp]
            for mi in range(totcol):
                ma = self.read_ptr(mb[5] + mi * 8)
                mat_names.append(self.read_cstr(self.by_addr[ma][5] + id_name_off) if ma in self.by_addr else "")

        # Poly offsets (totpoly + 1 int32s)
        po_addr = self.read_ptr(ds + self.foff("Mesh", "poly_offset_indices"))
        po_b = self.by_addr[po_addr]
        poly_offsets = struct.unpack_from(f"<{totpoly + 1}i", self.raw, po_b[5])

        pdata = self.get_cd_layers(ds, "pdata")
        ldata = self.get_cd_layers(ds, "ldata")

        mat_idx_b = pdata["material_index"]
        mat_indices = struct.unpack_from(f"<{totpoly}i", self.raw, mat_idx_b[5])

        cv_b = ldata[".corner_vert"]
        corner_verts = struct.unpack_from(f"<{totloop}i", self.raw, cv_b[5])

        def read_uv(layer_name: str):
            ub = ldata[layer_name]
            return struct.unpack_from(f"<{totloop * 2}f", self.raw, ub[5])

        uv_body = read_uv("UVMap")
        uv_eyes = read_uv("Eyes_map1")
        uv_iris = read_uv("Eyes_iris")
        uv_cornea = read_uv("Eyes_cornea")

        return {
            "totvert": totvert,
            "totpoly": totpoly,
            "totloop": totloop,
            "mat_names": mat_names,
            "poly_offsets": poly_offsets,
            "mat_indices": mat_indices,
            "corner_verts": corner_verts,
            "uv_body": uv_body,
            "uv_eyes": uv_eyes,
            "uv_iris": uv_iris,
            "uv_cornea": uv_cornea,
        }

    def extract_armature(self, arm_id_name: str):
        id_name_off = self.foff("ID", "name")
        target_b = None
        for b in self.blocks:
            if b[0] == "AR" and self.read_cstr(b[5] + id_name_off) == arm_id_name:
                target_b = b
                break
        assert target_b is not None, f"Armature {arm_id_name} not found"

        o_name = self.foff("Bone", "name")
        o_next = self.foff("Bone", "next")
        o_child = self.foff("Bone", "childbase")
        o_arm_mat = self.foff("Bone", "arm_mat")
        o_arm_head = self.foff("Bone", "arm_head")
        o_arm_tail = self.foff("Bone", "arm_tail")

        first = self.read_ptr(target_b[5] + self.foff("bArmature", "bonebase"))
        bones = []

        def walk(addr: int, parent_idx: int):
            cur = addr
            while cur and cur in self.by_addr:
                bb = self.by_addr[cur]
                idx = len(bones)
                bn = self.read_cstr(bb[5] + o_name, 64)
                am = list(struct.unpack_from("<16f", self.raw, bb[5] + o_arm_mat))
                hd = list(struct.unpack_from("<3f", self.raw, bb[5] + o_arm_head))
                tl = list(struct.unpack_from("<3f", self.raw, bb[5] + o_arm_tail))
                bones.append({
                    "name": bn,
                    "parent": parent_idx,
                    "restMat": [round(x, 6) for x in am],
                    "head": [round(x, 5) for x in hd],
                    "tail": [round(x, 5) for x in tl],
                })
                ch = self.read_ptr(bb[5] + o_child)
                if ch:
                    walk(ch, idx)
                cur = self.read_ptr(bb[5] + o_next)

        walk(first, -1)
        return bones


# ---------------------------------------------------------------------------
# 2. Submesh Triangulator & Deduplicator
# ---------------------------------------------------------------------------

def build_submesh(mesh_data, allowed_mats, uv_arr):
    poly_offsets = mesh_data["poly_offsets"]
    mat_indices = mesh_data["mat_indices"]
    corner_verts = mesh_data["corner_verts"]

    vert_map = {}
    r2s = []
    uvs = []
    indices = []

    def get_rv(sv: int, u: float, v: float) -> int:
        key = (sv, round(u * 10000), round(v * 10000))
        rid = vert_map.get(key)
        if rid is None:
            rid = len(r2s)
            vert_map[key] = rid
            r2s.append(sv)
            uvs.append(u)
            uvs.append(v)
        return rid

    allowed_set = set(allowed_mats)
    for pi in range(mesh_data["totpoly"]):
        if mat_indices[pi] not in allowed_set:
            continue
        l0 = poly_offsets[pi]
        l1 = poly_offsets[pi + 1]
        n = l1 - l0
        if n < 3:
            continue
        rvs = []
        for li in range(l0, l1):
            sv = corner_verts[li]
            u = uv_arr[li * 2]
            v = uv_arr[li * 2 + 1]
            rvs.append(get_rv(sv, u, v))
        # Fan triangulate (quad -> 2 tris preserving CCW winding)
        for k in range(1, n - 1):
            indices.extend((rvs[0], rvs[k], rvs[k + 1]))

    return r2s, uvs, indices


# ---------------------------------------------------------------------------
# 3. Curated Body/Limb/Joint Morph Target Selector
# ---------------------------------------------------------------------------

WANTED_MORPH_PREFIXES = (
    "Body_Size_",
    "Chest_Girth_", "Chest_SizeX_", "Chest_SizeY_", "Chest_SizeZ_",
    "Waist_Size_",
    "Stomach_Volume_", "Stomach_LocalFat_",
    "Abdomen_Mass-Tone_",
    "Pelvis_Girth_", "Pelvis_SizeX_", "Pelvis_SizeY_",
    "Pelvis_GluteusSize_", "Pelvis_GluteusMass-GluteusTone_",
    "Shoulders_SizeX_", "Shoulders_SizeX2_", "Shoulders_Size_", "Shoulders_Mass-Tone_",
    "Neck_Size_", "Neck_Length_", "Neck_Mass-Tone_",
    "Torso_Mass-Tone_", "Torso_Vshape_", "Torso_Length_", "Torso_SizeX_", "Torso_SizeY_",
    "Torso_BreastMass-BreastScaleY_",
    "Torso_BreastMass-BreastTone-Mass-Tone_max-max-max-max",
    "Torso_BreastMass-BreastTone-Mass-Tone_max-min-max-min",
    "Torso_BreastMass-BreastTone-Mass-Tone_max-max-min-min",
    "Torso_BreastMass-BreastTone-Mass-Tone_min-max-min-min",
    "Torso_BreastMass-BreastTone-Mass-Tone_max-min-min-min",
    "Torso_BreastMass-BreastTone-Mass-Tone_min-min-min-min",
    "Torso_BreastMass-Mass-Tone_max-min-max",
    "Torso_BreastMass-Mass-Tone_max-min-min",
    "Torso_BreastMass-Mass-Tone_min-min-min",
    "Torso_BreastMass-Mass-Tone_max-max-max",
    "Legs_UpperThighGirth_", "Legs_LowerThighGirth_",
    "Legs_UpperlegSize_", "Legs_UpperlegsMass-UpperlegsTone_",
    "Legs_KneeSize_", "Legs_KneeProminence_",
    "Legs_CalfGirth_", "Legs_LowerlegSize_", "Legs_LowerlegsMass-LowerlegsTone_",
    "Legs_AnkleSize_",
    "Legs_UpperlegLength_", "Legs_LowerlegLength_",
    "Arms_UpperarmGirth_", "Arms_UpperarmSize_", "Arms_UpperarmMass-UpperarmTone_",
    "Elbows_Size_",
    "Arms_ForearmSize_", "Arms_ForearmMass-ForearmTone_",
    "Wrists_Size_",
    "Arms_UpperarmLength_", "Arms_ForearmLength_",
    "Head_Size_",
)


def pack_gender(reader: BlendReader, bones, gender: str):
    is_fem = gender == "female"
    mesh_id = "MEMBLab_human_female" if is_fem else "MEMBLab_human_male"
    verts_file = "vertices/f_as01_verts.json" if is_fem else "vertices/m_as01_verts.json"
    morphs_file = "morphs/human_female_morphs.json" if is_fem else "morphs/human_male_morphs.json"
    vgroups_file = "vgroups/human_female_vgroups_base.json" if is_fem else "vgroups/human_male_vgroups_base.json"
    joints_file = "joints/human_female_joints.json" if is_fem else "joints/human_male_joints.json"

    mesh_data = reader.extract_mesh(mesh_id)
    base_verts = json.loads((CACHE / verts_file).read_text(encoding="utf-8"))
    n_verts = len(base_verts)
    assert n_verts == mesh_data["totvert"], f"Vert count mismatch: {n_verts} vs {mesh_data['totvert']}"

    # Submeshes by material slot
    # Materials: 0:eyelash, 1:generic, 2:pupil, 3:human_eyes(sclera), 4:cornea, 5:Iris_V4, 6:skin3, 7:tongue, 8:teeth, 9:nails
    submesh_defs = {
        "skin": ([6, 9, 1], mesh_data["uv_body"]),
        "eyelash": ([0], mesh_data["uv_body"]),
        "sclera": ([3], mesh_data["uv_eyes"]),
        "iris": ([5], mesh_data["uv_iris"]),
        "pupil": ([2], mesh_data["uv_iris"]),
        "cornea": ([4], mesh_data["uv_cornea"]),
        "mouth": ([7, 8], mesh_data["uv_body"]),
    }

    # Build top-4 normalized LBS skinning weights per vertex
    bone_idx_by_name = {b["name"]: i for i, b in enumerate(bones)}
    head_bone_idx = bone_idx_by_name["head"]
    vgroups = json.loads((CACHE / vgroups_file).read_text(encoding="utf-8"))
    per_vert_weights = [[] for _ in range(n_verts)]
    for bname, pairs in vgroups.items():
        bidx = bone_idx_by_name.get(bname)
        if bidx is None:
            continue
        for vi, w in pairs:
            if w > 1e-4 and 0 <= vi < n_verts:
                per_vert_weights[vi].append((w, bidx))

    skin_indices = bytearray(n_verts * 4)
    skin_weights = []
    # Semantic body-part mask from exact artist vertex groups:
    # 0=torso/pelvis/head, 1=left_arm, 2=right_arm, 3=left_leg, 4=right_leg, 5=feet, 6=hands
    part_mask = bytearray(n_verts)
    LEFT_ARM_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if n.endswith("_L") and any(k in n for k in ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))}
    RIGHT_ARM_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if n.endswith("_R") and any(k in n for k in ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))}
    HAND_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if any(k in n for k in ("hand_", "thumb", "index", "middle", "ring", "pinky"))}
    LEFT_LEG_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if n.endswith("_L") and any(k in n for k in ("thigh", "calf"))}
    RIGHT_LEG_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if n.endswith("_R") and any(k in n for k in ("thigh", "calf"))}
    FOOT_BONES = {bone_idx_by_name[n] for n in bone_idx_by_name if any(k in n for k in ("foot_", "toes_"))}

    unweighted = 0
    for vi in range(n_verts):
        wl = per_vert_weights[vi]
        if not wl:
            # Eyes, corneas, eyelashes, teeth, tongue belong cleanly to the head bone!
            unweighted += 1
            skin_indices[vi * 4] = head_bone_idx
            skin_weights.extend((1.0, 0.0, 0.0, 0.0))
            part_mask[vi] = 0
            continue
        wl.sort(key=lambda x: -x[0])
        top4 = wl[:4]
        wsum = sum(w for w, _ in top4) or 1.0
        for slot in range(4):
            if slot < len(top4):
                w, bidx = top4[slot]
                skin_indices[vi * 4 + slot] = bidx
                skin_weights.append(w / wsum)
            else:
                skin_indices[vi * 4 + slot] = 0
                skin_weights.append(0.0)

        # Compute dominant semantic region
        w_la = sum(w for w, b in wl if b in LEFT_ARM_BONES)
        w_ra = sum(w for w, b in wl if b in RIGHT_ARM_BONES)
        w_ha = sum(w for w, b in wl if b in HAND_BONES)
        w_ll = sum(w for w, b in wl if b in LEFT_LEG_BONES)
        w_rl = sum(w for w, b in wl if b in RIGHT_LEG_BONES)
        w_ft = sum(w for w, b in wl if b in FOOT_BONES)
        if w_ha > 0.45:
            part_mask[vi] = 6
        elif w_la > 0.45:
            part_mask[vi] = 1
        elif w_ra > 0.45:
            part_mask[vi] = 2
        elif w_ft > 0.45:
            part_mask[vi] = 5
        elif w_ll > 0.45:
            part_mask[vi] = 3
        elif w_rl > 0.45:
            part_mask[vi] = 4
        else:
            part_mask[vi] = 0

    print(f"[{gender}] verts={n_verts}, unweighted(eyes/teeth->head)={unweighted}")

    # Dynamic joint vertex indices for each skeleton bone (so pivots follow every morph accurately!)
    joints_raw = json.loads((CACHE / joints_file).read_text(encoding="utf-8"))
    bone_joint_verts = {}
    for b in bones:
        bn = b["name"]
        hv = joints_raw.get(f"{bn}_head")
        tv = joints_raw.get(f"{bn}_tail")
        if hv or tv:
            bone_joint_verts[bn] = {
                "head": [int(x) for x in hv] if hv else [],
                "tail": [int(x) for x in tv] if tv else [],
            }

    # Select curated anatomical morph targets
    all_morphs = json.loads((CACHE / morphs_file).read_text(encoding="utf-8"))
    selected_morphs = {}
    for k, entries in all_morphs.items():
        if any(k.startswith(pref) for pref in WANTED_MORPH_PREFIXES):
            # Filter out tiny <0.05mm noise deltas to keep binary compact & ultra-fast
            idxs = []
            deltas = []
            for item in entries:
                vi, dx, dy, dz = int(item[0]), float(item[1]), float(item[2]), float(item[3])
                if dx * dx + dy * dy + dz * dz > 2.5e-9:
                    idxs.append(vi)
                    deltas.extend((dx, dy, dz))
            if idxs:
                selected_morphs[k] = (idxs, deltas)

    print(f"[{gender}] selected {len(selected_morphs)} anatomical morph targets")

    # Write binary buffer (4-byte aligned segments)
    bin_chunks = bytearray()

    def push_bytes(data: bytes, count: int):
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(data)
        return {"offset": offset, "length": count, "bytes": len(data)}

    # Base positions in native Blender coords (float32 * n_verts * 3)
    flat_pos = []
    for p in base_verts:
        flat_pos.extend((float(p[0]), float(p[1]), float(p[2])))
    meta = {
        "numVerts": n_verts,
        "basePositions": push_bytes(struct.pack(f"<{len(flat_pos)}f", *flat_pos), len(flat_pos)),
        "skinIndices": push_bytes(bytes(skin_indices), len(skin_indices)),
        "skinWeights": push_bytes(struct.pack(f"<{len(skin_weights)}f", *skin_weights), len(skin_weights)),
        "partMask": push_bytes(bytes(part_mask), len(part_mask)),
        "submeshes": {},
        "targets": {},
        "boneJointVerts": bone_joint_verts,
    }

    for sname, (mats, uvarr) in submesh_defs.items():
        r2s, uvs, indices = build_submesh(mesh_data, mats, uvarr)
        meta["submeshes"][sname] = {
            "renderToSource": push_bytes(struct.pack(f"<{len(r2s)}H", *r2s), len(r2s)),
            "uvs": push_bytes(struct.pack(f"<{len(uvs)}f", *uvs), len(uvs)),
            "indices": push_bytes(struct.pack(f"<{len(indices)}H", *indices), len(indices)),
        }
        print(f"  submesh {sname:8s}: rVerts={len(r2s):5d}, tris={len(indices)//3:5d}")

    for mname, (idxs, deltas) in sorted(selected_morphs.items()):
        meta["targets"][mname] = {
            "indices": push_bytes(struct.pack(f"<{len(idxs)}H", *idxs), len(idxs)),
            "deltas": push_bytes(struct.pack(f"<{len(deltas)}f", *deltas), len(deltas)),
        }

    bin_path = OUT_DIR / f"mblab-{gender}.bin"
    bin_path.write_bytes(bin_chunks)
    print(f"Wrote {bin_path} ({len(bin_chunks)/1e6:.2f} MB)")
    return meta


# ---------------------------------------------------------------------------
# 4. Optimize 4K MB-Lab PBR Textures for Instant WebGL Loading
# ---------------------------------------------------------------------------

def export_textures():
    tex_jobs = [
        ("textures/hum_f_asian_albedo.png", "f_asian_albedo.jpg", 1024, "JPEG", 90),
        ("textures/hum_m_asian_albedo.png", "m_asian_albedo.jpg", 1024, "JPEG", 90),
        ("textures/human_female_bump.png", "f_bump.jpg", 1024, "JPEG", 85),
        ("textures/human_male_bump.png", "m_bump.jpg", 1024, "JPEG", 85),
        ("textures/human_female_roughness.png", "f_roughness.jpg", 1024, "JPEG", 84),
        ("textures/human_male_roughness.png", "m_roughness.jpg", 1024, "JPEG", 84),
        ("textures/human_female_eyelash.png", "f_eyelash.png", 512, "PNG", None),
        ("textures/human_male_eyelash.png", "m_eyelash.png", 512, "PNG", None),
        ("textures/iris_color.png", "iris_color.png", 512, "PNG", None),
        ("textures/sclera_color.png", "sclera_color.jpg", 512, "JPEG", 88),
        ("textures/eyes_albedo.png", "eyes_albedo.jpg", 512, "JPEG", 88),
        ("textures/human_female_lipmap.png", "f_lipmap.png", 512, "PNG", None),
    ]
    total_kb = 0
    for src_rel, dst_name, size, fmt, q in tex_jobs:
        img = Image.open(CACHE / src_rel)
        if fmt == "JPEG":
            img = img.convert("RGB")
        else:
            img = img.convert("RGBA")
        img = img.resize((size, size), Image.Resampling.LANCZOS)
        dst = OUT_DIR / dst_name
        if fmt == "JPEG":
            img.save(dst, format="JPEG", quality=q, optimize=True)
        else:
            img.save(dst, format="PNG", optimize=True)
        kb = dst.stat().st_size // 1024
        total_kb += kb
        print(f"  texture {dst_name:22s}: {size}x{size} ({kb} KB)")
    print(f"Total web PBR textures: {total_kb} KB")


def main():
    reader = BlendReader(CACHE / "humanoid_library.blend")
    bones = reader.extract_armature("ARMBLab_skeleton_base_fk")
    print(f"Extracted {len(bones)} skeleton bones from ARMBLab_skeleton_base_fk")

    # Pack official MB-Lab poses (filtering out near-identity rotations to keep JSON lean!)
    pose_files = {
        "apose": "poses/rest_poses/a-pose.json",
        "natural": "poses/rest_poses/ii-pose.json",
        "standing": "poses/female_poses/standing_symmetric.json",
        "editorial": "poses/female_poses/standing_basic.json",
    }
    poses = {}
    for pname, rel in pose_files.items():
        raw_p = json.loads((CACHE / rel).read_text(encoding="utf-8"))
        compact = {}
        for bname, quat in raw_p.items():
            w, x, y, z = [float(v) for v in quat]
            if abs(w - 1.0) > 1e-4 or abs(x) + abs(y) + abs(z) > 1e-4:
                compact[bname] = [round(w, 6), round(x, 6), round(y, 6), round(z, 6)]
        poses[pname] = compact
        print(f"  pose {pname:10s}: {len(compact)} active bones")

    female_meta = pack_gender(reader, bones, "female")
    male_meta = pack_gender(reader, bones, "male")
    export_textures()

    manifest = {
        "version": 1,
        "source": "MB-Lab (ManuelBastioniLAB) East-Asian f_as01 & m_as01",
        "bones": bones,
        "poses": poses,
        "female": female_meta,
        "male": male_meta,
    }
    json_path = OUT_DIR / "mblab-pack.json"
    json_path.write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {json_path} ({json_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
