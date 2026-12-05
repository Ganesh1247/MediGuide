"""
Generate a clean, studio-smooth anatomical female 3D model (public/female_body.glb)
from public/human_body.glb with:
  - Continuous C2-smooth anatomical proportions (narrower sloping shoulders,
    slender arms, natural rounded bust, hourglass waist, gentle lumbar arch,
    curved hips & rounded glutes, tapered jawline/neck, sleek calves/ankles)
  - Zero armpit/thigh seams via unified coordinate space
  - Welded-vertex spatial smooth normals so shading is identical in cleanliness
    to the Male model with zero blotches or harsh creases.
"""

import numpy as np
import trimesh
from scipy.spatial import cKDTree


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smooth_region_vertices(
    verts: np.ndarray, faces: np.ndarray, mask: np.ndarray, iterations: int = 4, lam: float = 0.45
) -> np.ndarray:
    """Taubin/Laplacian smooth only inside welded masked torso skin to erase masculine pec/ab grooves."""
    out = verts.copy()
    if not np.any(mask):
        return out

    # Build spatial adjacency over welded vertices so seams never tear during smoothing
    tree = cKDTree(out)
    pairs = tree.query_pairs(r=1e-4)
    parent = np.arange(len(out))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in pairs:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    roots = np.array([find(i) for i in range(len(out))])
    unique_roots, inv = np.unique(roots, return_inverse=True)

    n_u = len(unique_roots)
    wf = inv[faces]
    adj = [set() for _ in range(n_u)]
    for tri in wf:
        a, b, c = int(tri[0]), int(tri[1]), int(tri[2])
        adj[a].update((b, c))
        adj[b].update((a, c))
        adj[c].update((a, b))

    # Map mask weight per unique vertex using min/mean across coinciding vertices (0 at unmasked borders)
    u_pos = np.zeros((n_u, 3), dtype=np.float64)
    u_mask = np.ones(n_u, dtype=np.float64)
    for i in range(len(out)):
        ui = inv[i]
        u_pos[ui] = out[i]
        u_mask[ui] = min(u_mask[ui], float(mask[i]))

    for _ in range(iterations):
        nxt = u_pos.copy()
        for ui in range(n_u):
            w = u_mask[ui]
            if w <= 0.01 or not adj[ui]:
                continue
            nbrs = np.array(list(adj[ui]), dtype=np.int64)
            avg = u_pos[nbrs].mean(axis=0)
            nxt[ui] = u_pos[ui] + (lam * w) * (avg - u_pos[ui])
        u_pos = nxt

    return u_pos[inv]


def deform_female_coords(verts: np.ndarray) -> np.ndarray:
    x = verts[:, 0].copy()
    y = verts[:, 1].copy()
    z = verts[:, 2].copy()

    ax = np.abs(x)
    sgn = np.where(x >= 0.0, 1.0, -1.0)

    # 1. Feminine sloping narrow shoulders & delicate arm silhouette (seamless across torso/arm join)
    shoulder_band = np.exp(-((y - 1.425) ** 2) / (0.125 ** 2))
    x *= 1.0 - 0.145 * shoulder_band
    # Gentle downward slope on outer deltoids/trapezius
    deltoid_slope = np.exp(-((y - 1.445) ** 2) / (0.07 ** 2)) * smoothstep(0.055, 0.16, ax)
    y -= 0.018 * deltoid_slope

    arm_mask = smoothstep(0.185, 0.26, ax) * smoothstep(0.70, 0.88, y)
    arm_axis_y_z = -0.068 + np.maximum(0.0, 1.42 - y) * 0.035
    hand_shift = smoothstep(0.22, 0.44, ax) * 0.014
    x -= sgn * hand_shift * arm_mask
    z = np.where(
        arm_mask > 0.0,
        z * (1.0 - 0.14 * arm_mask) + arm_axis_y_z * (0.14 * arm_mask),
        z,
    )

    # 2. Hourglass waist & subtle lumbar S-curve
    torso_mask = 1.0 - smoothstep(0.15, 0.21, ax)
    waist_bell = np.exp(-((y - 1.06) ** 2) / (0.115 ** 2)) * torso_mask
    x *= 1.0 - 0.175 * waist_bell

    front_waist = smoothstep(0.0, 0.06, z)
    back_waist = smoothstep(0.0, 0.08, -z)
    spine_center = 1.0 - smoothstep(0.02, 0.12, ax)
    z -= 0.013 * waist_bell * front_waist
    z += 0.016 * waist_bell * back_waist * spine_center

    # 3. Clean, smooth anterior female bust (smooth dome on smoothed chest base)
    dy_bust = y - 1.272
    sigma_y_bust = np.where(dy_bust >= 0.0, 0.074, 0.056)
    bust_vert = np.exp(-(dy_bust ** 2) / (sigma_y_bust ** 2))
    bust_lat = np.exp(-((ax - 0.064) ** 2) / (0.054 ** 2))
    sternum_valley = smoothstep(0.006, 0.030, ax)
    bust_front = smoothstep(0.002, 0.048, z)
    bust_field = bust_vert * bust_lat * sternum_valley * bust_front * torso_mask

    upper_chest = np.exp(-((y - 1.40) ** 2) / (0.055 ** 2)) * torso_mask * smoothstep(0.005, 0.05, z)
    z -= 0.008 * upper_chest

    z += 0.044 * bust_field
    x += sgn * 0.006 * bust_field
    y -= 0.005 * bust_field

    # 4. Graceful curved female hips & rounded glutes (smooth wide span)
    hip_lat_bell = np.exp(-((y - 0.845) ** 2) / (0.145 ** 2)) * (1.0 - smoothstep(0.175, 0.24, ax))
    x *= 1.0 + 0.12 * hip_lat_bell

    glute_vert = np.exp(-((y - 0.845) ** 2) / (0.105 ** 2))
    glute_lat = np.exp(-((ax - 0.065) ** 2) / (0.072 ** 2))
    glute_cleft = smoothstep(0.008, 0.030, ax)
    glute_back = smoothstep(0.02, 0.08, -z)
    z -= 0.030 * glute_vert * glute_lat * glute_cleft * glute_back

    # 5. Sleek leg silhouette
    knee_taper = np.exp(-((y - 0.43) ** 2) / (0.09 ** 2))
    ankle_taper = np.exp(-((y - 0.11) ** 2) / (0.10 ** 2))
    leg_center = sgn * (0.102 + smoothstep(0.70, 0.0, y) * 0.035)
    leg_mask = smoothstep(0.60, 0.42, y)
    shrink = (0.07 * knee_taper + 0.11 * ankle_taper) * leg_mask
    x = leg_center + (x - leg_center) * (1.0 - shrink)

    y *= 0.962

    # 6. Slender neck & refined tapered jawline
    neck_bell = np.exp(-((y - 1.47) ** 2) / (0.048 ** 2)) * (1.0 - smoothstep(0.08, 0.14, ax))
    x *= 1.0 - 0.11 * neck_bell
    z = np.where(neck_bell > 0.01, -0.032 + (z + 0.032) * (1.0 - 0.09 * neck_bell), z)

    jaw_bell = np.exp(-((y - 1.545) ** 2) / (0.045 ** 2))
    x *= 1.0 - 0.09 * jaw_bell

    return np.column_stack([x, y, z]).astype(np.float32)


def compute_welded_smooth_normals(scene_meshes: list[tuple[str, trimesh.Trimesh]]) -> None:
    """Compute area-weighted smooth normals across all coincident vertices across UV/region seams."""
    all_verts = []
    all_face_norms = []
    vert_offsets = []
    offset = 0

    for _name, mesh in scene_meshes:
        v = np.asarray(mesh.vertices, dtype=np.float64)
        f = np.asarray(mesh.faces, dtype=np.int64)
        all_verts.append(v)

        # Compute triangle face normals weighted by 2*area
        v0 = v[f[:, 0]]
        v1 = v[f[:, 1]]
        v2 = v[f[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)

        vnorm = np.zeros_like(v)
        np.add.at(vnorm, f[:, 0], fn)
        np.add.at(vnorm, f[:, 1], fn)
        np.add.at(vnorm, f[:, 2], fn)
        all_face_norms.append(vnorm)
        vert_offsets.append((offset, offset + len(v)))
        offset += len(v)

    stacked_v = np.vstack(all_verts)
    stacked_n = np.vstack(all_face_norms)

    # Accumulate normals across welded spatial duplicates within 1e-4m
    tree = cKDTree(stacked_v)
    pairs = tree.query_pairs(r=1e-4)
    if pairs:
        welded_n = stacked_n.copy()
        # Group connected components of coincident vertices cleanly via Union-Find
        parent = np.arange(len(stacked_v))

        def find(i: int) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        for a, b in pairs:
            ra, rb = find(a), find(b)
            if ra != rb:
                if ra < rb:
                    parent[rb] = ra
                else:
                    parent[ra] = rb

        roots = np.array([find(i) for i in range(len(stacked_v))])
        root_sum = np.zeros_like(stacked_n)
        np.add.at(root_sum, roots, stacked_n)
        welded_n = root_sum[roots]
    else:
        welded_n = stacked_n

    lengths = np.linalg.norm(welded_n, axis=1, keepdims=True)
    welded_n = welded_n / np.maximum(lengths, 1e-8)

    for idx, (_name, mesh) in enumerate(scene_meshes):
        s, e = vert_offsets[idx]
        mesh.vertex_normals = welded_n[s:e]


def main():
    scene = trimesh.load("public/human_body.glb", force="scene")
    out_scene = trimesh.Scene()
    raw_meshes: list[tuple[str, trimesh.Trimesh]] = []

    all_v = []
    all_f = []
    v_slices = []
    off = 0

    for node_name in scene.graph.nodes_geometry:
        transform, geom_name = scene.graph[node_name]
        geom = scene.geometry[geom_name].copy()
        if not isinstance(geom, trimesh.Trimesh):
            continue
        geom.apply_transform(transform)
        v = np.asarray(geom.vertices, dtype=np.float64)
        f = np.asarray(geom.faces, dtype=np.int64)
        all_v.append(v)
        all_f.append(f + off)
        v_slices.append((off, off + len(v)))
        off += len(v)
        raw_meshes.append((geom_name, geom))

    stacked_v = np.vstack(all_v)
    stacked_f = np.vstack(all_f)

    # Gently smooth anterior chest & abdomen skin BEFORE female sculpting to erase muscular pec/six-pack ridges
    vx, vy, vz = stacked_v[:, 0], stacked_v[:, 1], stacked_v[:, 2]
    anterior_torso_mask = (
        smoothstep(0.95, 1.03, vy)
        * (1.0 - smoothstep(1.38, 1.45, vy))
        * (1.0 - smoothstep(0.105, 0.145, np.abs(vx)))
        * smoothstep(0.012, 0.045, vz)
    )
    smoothed_v = smooth_region_vertices(stacked_v, stacked_f, anterior_torso_mask, iterations=5, lam=0.45)

    # Apply anatomical female proportions seamlessly across unified body space
    female_v = deform_female_coords(smoothed_v)

    meshes_list: list[tuple[str, trimesh.Trimesh]] = []
    for idx, (geom_name, geom) in enumerate(raw_meshes):
        s, e = v_slices[idx]
        geom.vertices = female_v[s:e]
        meshes_list.append((geom_name, geom))

    compute_welded_smooth_normals(meshes_list)

    for geom_name, mesh in meshes_list:
        out_scene.add_geometry(mesh, node_name=geom_name, geom_name=geom_name)

    out_bytes = out_scene.export(file_type="glb")
    with open("public/female_body.glb", "wb") as f:
        f.write(out_bytes)
    print(f"Generated public/female_body.glb ({len(out_bytes)} bytes, {len(meshes_list)} meshes)")


if __name__ == "__main__":
    main()
