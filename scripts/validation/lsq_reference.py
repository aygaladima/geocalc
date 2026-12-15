#!/usr/bin/env python3
"""Independent least-squares reference values for the GeoCalc validation tests.

This script does not import GeoCalc. It solves the two least-squares examples
with its own normal-equation solver (pure Python, no third-party packages):

  1. a levelling network with one fixed benchmark and weighted height differences;
  2. a two-dimensional network with distance and azimuth observations, iterated
     from approximate coordinates.

Run it with any Python 3.9+ interpreter and compare its output with
tests/validation-least-squares.test.ts.
"""
from __future__ import annotations

import math

# ---------------------------------------------------------------- linear algebra


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(len(b))) for j in range(len(b[0]))] for i in range(len(a))]


def transpose(a):
    return [list(r) for r in zip(*a)]


def mat_vec(a, v):
    return [sum(a[i][k] * v[k] for k in range(len(v))) for i in range(len(a))]


def inverse(a):
    n = len(a)
    m = [row[:] + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        m[col], m[piv] = m[piv], m[col]
        p = m[col][col]
        m[col] = [x / p for x in m[col]]
        for r in range(n):
            if r != col and m[r][col]:
                f = m[r][col]
                m[r] = [x - f * y for x, y in zip(m[r], m[col])]
    return [row[n:] for row in m]


def eigenvalues_sym2(a):
    """Eigenvalues of a symmetric 2x2 matrix, largest first."""
    tr = a[0][0] + a[1][1]
    det = a[0][0] * a[1][1] - a[0][1] * a[1][0]
    disc = math.sqrt(max(tr * tr / 4.0 - det, 0.0))
    return tr / 2.0 + disc, tr / 2.0 - disc


def chi2_quantile2(p):
    """Quantile of chi-square with 2 degrees of freedom: F(x) = 1 - exp(-x/2)."""
    return -2.0 * math.log(1.0 - p)


# ------------------------------------------------------------ levelling network

print("Python", __import__("sys").version.split()[0])
print()
def solve_level(fixed, unknowns, obs, sig_per_sqrt_km, approx):
    """Weighted least-squares adjustment of height differences.

    fixed: name -> height; unknowns: names in order; obs: (from, to, dh, distance m);
    sig_per_sqrt_km: a-priori sigma of a 1 km line in mm; approx: name -> approx height.
    """
    rows = []
    for frm, to, dh, dist in obs:
        a = [0.0] * len(unknowns)
        if to in unknowns:
            a[unknowns.index(to)] += 1.0
        if frm in unknowns:
            a[unknowns.index(frm)] -= 1.0
        h_to = approx.get(to, fixed.get(to))
        h_frm = approx.get(frm, fixed.get(frm))
        l = dh - (h_to - h_frm)
        p = 1.0 / (sig_per_sqrt_km ** 2 * (dist / 1000.0))
        rows.append((a, l, p, dist))

    n = len(unknowns)
    atpa = [[sum(r[2] * r[0][i] * r[0][j] for r in rows) for j in range(n)] for i in range(n)]
    atpl = [sum(r[2] * r[0][i] * r[1] for r in rows) for i in range(n)]
    qxx = inverse(atpa)
    x = mat_vec(qxx, atpl)
    v = [sum(r[0][i] * x[i] for i in range(n)) - r[1] for r in rows]
    m = len(rows)
    dof = m - n
    vtpv = sum(r[2] * (vi * 1000.0) ** 2 for r, vi in zip(rows, v))  # v in mm, p in 1/mm^2
    s02 = vtpv / dof
    s0 = math.sqrt(s02)

    print("adjusted heights")
    for name, val in zip(unknowns, x):
        print("  %s %.4f" % (name, approx[name] + val))
    print("sigma heights (mm)")
    for i, name in enumerate(unknowns):
        print("  %s %.2f" % (name, s0 * math.sqrt(qxx[i][i])))
    print("s0^2 %.3f  s0 %.3f" % (s02, s0))
    print("implied sigma per sqrt(km) %.2f mm" % (s0 * sig_per_sqrt_km))
    print("vtpv %.3f  chi-square 95%% two-sided %.3f to %.3f" % (vtpv, chi2_quantile2(0.025), chi2_quantile2(0.975)))
    print("residuals")
    for (frm, to, dh, dist), r, vi in zip(obs, rows, v):
        ri = 1.0 - r[2] * sum(r[0][i] * qxx[i][j] * r[0][j] for i in range(n) for j in range(n))
        sig_i = sig_per_sqrt_km * math.sqrt(dist / 1000.0)
        w = abs(vi * 1000.0) / (sig_i * math.sqrt(ri))
        print("  %s-%s residual %.2f mm  r %.3f  w %.2f" % (frm, to, vi * 1000.0, ri, w))


print("LEV ELLING NETWORK (fixed BM1 = 100.000, sigma = 10 mm per sqrt(km))")
solve_level(
    {"BM1": 100.000},
    ["A", "B", "C"],
    [
        ("BM1", "A", 1.254, 800.0),
        ("A", "B", -0.482, 650.0),
        ("B", "C", 2.103, 900.0),
        ("C", "BM1", -2.862, 1100.0),
        ("A", "C", 1.628, 1200.0),
    ],
    10.0,
    {"A": 101.254, "B": 100.772, "C": 102.875},
)

print()
print("LEV ELLING NETWORK 2 (fixed A = 124.180, sigma = 1 mm per sqrt(km))")
solve_level(
    {"A": 124.180},
    ["B", "C"],
    [
        ("A", "B", 6.14, 1000.0),
        ("B", "C", 8.34, 1000.0),
        ("C", "A", -14.48, 1000.0),
        ("C", "B", -8.35, 1000.0),
        ("B", "A", -6.16, 1000.0),
    ],
    1.0,
    {"B": 130.320, "C": 138.660},
)

# ---------------------------------------------------------------- 2D network

print()
print("2D NETWORK (fixed A and B; distances and azimuths)")
fixed2 = {"A": (1000.0, 1000.0), "B": (1200.0, 1000.0)}
unknowns2 = ["P", "Q"]
approx2 = {"P": (1105.0, 1145.0), "Q": (1285.0, 1155.0)}
# from, to, type, value, sigma
obs2 = [
    ("A", "P", "D", 180.281, 0.005),
    ("B", "P", "D", 180.274, 0.005),
    ("B", "Q", "D", 178.889, 0.005),
    ("P", "Q", "D", 180.275, 0.005),
    ("A", "P", "B", 33 + 41 / 60 + 27 / 3600, 5.0),
    ("P", "Q", "B", 86 + 49 / 60 + 10 / 3600, 5.0),
]

coords = dict(fixed2)
coords.update(approx2)
for it in range(10):
    rows = []
    for frm, to, typ, val, sig in obs2:
        ef, nf = coords[frm]
        et, nt = coords[to]
        de, dn = et - ef, nt - nf
        d = math.hypot(de, dn)
        a = [0.0] * (2 * len(unknowns2))
        idx = {name: i for i, name in enumerate(unknowns2)}
        if typ == "D":
            l = val - d
            if to in idx:
                a[2 * idx[to]] = de / d
                a[2 * idx[to] + 1] = dn / d
            if frm in idx:
                a[2 * idx[frm]] = -de / d
                a[2 * idx[frm] + 1] = -dn / d
            p = 1.0 / sig ** 2
        else:
            az = math.atan2(de, dn)
            l = math.radians(val) - az
            while l > math.pi:
                l -= 2 * math.pi
            while l < -math.pi:
                l += 2 * math.pi
            if to in idx:
                a[2 * idx[to]] = dn / d ** 2
                a[2 * idx[to] + 1] = -de / d ** 2
            if frm in idx:
                a[2 * idx[frm]] = -dn / d ** 2
                a[2 * idx[frm] + 1] = de / d ** 2
            p = 1.0 / math.radians(sig / 3600.0) ** 2
        rows.append((a, l, p))
    n2 = 2 * len(unknowns2)
    atpa = [[sum(r[2] * r[0][i] * r[0][j] for r in rows) for j in range(n2)] for i in range(n2)]
    atpl = [sum(r[2] * r[0][i] * r[1] for r in rows) for i in range(n2)]
    qxx = inverse(atpa)
    x = mat_vec(qxx, atpl)
    for i, name in enumerate(unknowns2):
        e, nn = coords[name]
        coords[name] = (e + x[2 * i], nn + x[2 * i + 1])
    if max(abs(xi) for xi in x) < 1e-9:
        break

print("iterations", it + 1)
v = [sum(r[0][i] * x[i] for i in range(n2)) - r[1] for r in rows]
dof = len(rows) - n2
vtpv = sum(r[2] * vi * vi for r, vi in zip(rows, v))
s0 = math.sqrt(vtpv / dof)
print("adjusted coordinates")
for i, name in enumerate(unknowns2):
    print("  %s E %.9f N %.9f" % (name, coords[name][0], coords[name][1]))
print("sigma E, N (m)")
for i, name in enumerate(unknowns2):
    print("  %s %.4f %.4f" % (name, s0 * math.sqrt(qxx[2 * i][2 * i]), s0 * math.sqrt(qxx[2 * i + 1][2 * i + 1])))
print("s0 %.3f  vtpv %.3f" % (s0, vtpv))
print("error ellipses (95%)")
for i, name in enumerate(unknowns2):
    cov = [[qxx[2 * i][2 * i] * s0 ** 2, qxx[2 * i][2 * i + 1] * s0 ** 2], [qxx[2 * i + 1][2 * i] * s0 ** 2, qxx[2 * i + 1][2 * i + 1] * s0 ** 2]]
    la, lb = eigenvalues_sym2(cov)
    k = math.sqrt(chi2_quantile2(0.95))
    # azimuth of the major axis: from the eigenvector of the largest eigenvalue
    if abs(cov[0][1]) > 1e-15:
        ang = math.degrees(math.atan2(cov[0][1], la - cov[0][0]))
    else:
        ang = 90.0 if cov[0][0] < cov[1][1] else 0.0
    print("  %s a %.4f b %.4f azimuth %.6f" % (name, k * math.sqrt(la), k * math.sqrt(lb), ang % 180.0))
print("residuals")
for (frm, to, typ, val, sig), r, vi in zip(obs2, rows, v):
    ri = 1.0 - r[2] * sum(r[0][i] * qxx[i][j] * r[0][j] for i in range(n2) for j in range(n2))
    if typ == "D":
        print("  %s-%s D residual %.2f mm  r %.3f  w %.2f" % (frm, to, vi * 1000.0, ri, abs(vi) / (sig * math.sqrt(ri))))
    else:
        print("  %s-%s B residual %.2f arcsec  r %.3f  w %.2f" % (frm, to, math.degrees(vi) * 3600.0, ri, abs(vi) / (math.radians(sig / 3600.0) * math.sqrt(ri))))

# ------------------------------------------------------------ site calibration

print()
print("SITE CALIBRATION (four-parameter similarity and plane height model)")
cal = [
    ("CP1", 420153.274, 1002455.118, 468.912, 107846.755, 119335.321, 440.536),
    ("CP2", 421870.553, 1003012.640, 471.350, 109563.076, 119896.530, 443.004),
    ("CP3", 422310.901, 1001180.372, 466.778, 110007.310, 118064.960, 438.464),
    ("CP4", 420788.116, 1000540.905, 473.204, 108485.704, 117422.226, 444.856),
    ("CP5", 421512.440, 1001840.230, 469.605, 109207.370, 118723.224, 441.273),
]
n = len(cal)
eg = sum(r[1] for r in cal) / n
ng = sum(r[2] for r in cal) / n
el = sum(r[4] for r in cal) / n
nl = sum(r[5] for r in cal) / n
print("centroids GNSS %.3f %.3f  local %.3f %.3f" % (eg, ng, el, nl))
# centred similarity: l_E = a*Eg - b*Ng ; l_N = b*Eg + a*Ng
s11 = s12 = s22 = 0.0
r1 = r2 = 0.0
for _, e, nn, _, le, ln, _ in cal:
    x = e - eg
    y = nn - ng
    s11 += x * x + y * y
    s22 += x * x + y * y
    s12 += 0.0
    r1 += x * (le - el) + y * (ln - nl)
    r2 += -y * (le - el) + x * (ln - nl)
# normal matrix [[s11, 0],[0, s11]] in this parametrisation?  Derive properly:
# rows for E: [x, -y], for N: [y, x]  -> AtA = [[sum(x²+y²), sum(-xy+yx)=0],[0, sum(x²+y²)]]
ata = [[s11, 0.0], [0.0, s11]]
atl = [r1, r2]
q = inverse(ata)
a = q[0][0] * atl[0] + q[0][1] * atl[1]
b = q[1][0] * atl[0] + q[1][1] * atl[1]
scale = math.hypot(a, b)
rot = math.degrees(math.atan2(b, a))
te = el - a * eg + b * ng
tn = nl - b * eg - a * ng
print("a %.10f b %.10f" % (a, b))
print("scale %.8f  rotation deg %.9f" % (scale, rot))
print("translation E %.3f N %.3f" % (te, tn))
res = []
for name, e, nn, h, le, ln, lh in cal:
    fe = a * e - b * nn + te
    fn = b * e + a * nn + tn
    res.append((name, le - fe, ln - fn))
for name, ve, vn in res:
    print("  %s vE %.4f vN %.4f" % (name, ve, vn))
rms_e = math.sqrt(sum(r[1] ** 2 for r in res) / n)
rms_n = math.sqrt(sum(r[2] ** 2 for r in res) / n)
print("RMS E %.4f N %.4f horizontal %.4f" % (rms_e, rms_n, math.sqrt(rms_e ** 2 + rms_n ** 2)))

# height plane: dH = A + B*x + C*y with x,y scaled E,N from the centroid
span = 1374.972955592
rows = []
for name, e, nn, h, le, ln, lh in cal:
    x = (e - eg) / span
    y = (nn - ng) / span
    rows.append(([1.0, x, y], lh - h, name))
ata = [[sum(r[0][i] * r[0][j] for r in rows) for j in range(3)] for i in range(3)]
atl = [sum(r[0][i] * r[1] for r in rows) for i in range(3)]
q3 = inverse(ata)
coef = mat_vec(q3, atl)
print("height plane A %.6f B %.6f C %.6f" % tuple(coef))
for a_, l_, name in rows:
    v = sum(a_[i] * coef[i] for i in range(3)) - l_
    print("  %s vH %.4f" % (name, -v))
rms_h = math.sqrt(sum((sum(r[0][i] * coef[i] for i in range(3)) - r[1]) ** 2 for r in rows) / n)
print("RMS H %.4f" % rms_h)

# ---------------------------------------------------------------- GNSS network

print()
print("GNSS NETWORK (ECEF linear adjustment, fixed CORS1 and CORS2, sigma = 5 mm)")
WGS_A = 6378137.0
WGS_F = 1.0 / 298.257223563
WGS_E2 = WGS_F * (2.0 - WGS_F)


def geodetic(x, y, z):
    lon = math.atan2(y, x)
    p = math.hypot(x, y)
    lat = math.atan2(z, p * (1.0 - WGS_E2))
    for _ in range(10):
        n = WGS_A / math.sqrt(1.0 - WGS_E2 * math.sin(lat) ** 2)
        h = p / math.cos(lat) - n
        lat = math.atan2(z, p * (1.0 - WGS_E2 * n / (n + h)))
    n = WGS_A / math.sqrt(1.0 - WGS_E2 * math.sin(lat) ** 2)
    h = p / math.cos(lat) - n
    return math.degrees(lat), math.degrees(lon), h


fixed_net = {"CORS1": (9.0579, 7.4951, 476.2), "CORS2": (9.10308719, 7.60425486, 519.459)}
net_obs = [
    ("CORS1", "P1", -280.6214, 1224.2553, 822.2900, 0.005),
    ("CORS1", "P2", 51.6762, -2323.9151, 1523.5452, 0.005),
    ("P1", "P2", 332.3088, -3548.1680, 701.2465, 0.005),
    ("P2", "P3", -36.4807, 6481.9219, -4857.6565, 0.005),
    ("CORS2", "P3", 2331.5682, -7640.6472, -8276.4904, 0.005),
    ("CORS2", "P1", 2035.7320, -10574.4054, -4120.0769, 0.005),
    ("P1", "P3", 295.8321, 2933.7566, -4156.4111, 0.005),
]


def ecef(lat_deg, lon_deg, h):
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    n = WGS_A / math.sqrt(1.0 - WGS_E2 * math.sin(lat) ** 2)
    return ((n + h) * math.cos(lat) * math.cos(lon), (n + h) * math.cos(lat) * math.sin(lon), (n * (1 - WGS_E2) + h) * math.sin(lat))


fixed_xyz = {k: ecef(*v) for k, v in fixed_net.items()}
free = ["P1", "P2", "P3"]
idx = {name: i for i, name in enumerate(free)}
rows = []
for frm, to, dx, dy, dz, sig in net_obs:
    for comp in range(3):
        a = [0.0] * (3 * len(free))
        if to in idx:
            a[3 * idx[to] + comp] = 1.0
        if frm in idx:
            a[3 * idx[frm] + comp] = -1.0
        fixed_term = 0.0
        if to in fixed_xyz:
            fixed_term += fixed_xyz[to][comp]
        if frm in fixed_xyz:
            fixed_term -= fixed_xyz[frm][comp]
        l = (dx, dy, dz)[comp] - fixed_term
        rows.append((a, l, 1.0 / sig ** 2, frm, to, comp))
n3 = 3 * len(free)
atpa = [[sum(r[2] * r[0][i] * r[0][j] for r in rows) for j in range(n3)] for i in range(n3)]
atpl = [sum(r[2] * r[0][i] * r[1] for r in rows) for i in range(n3)]
qxx = inverse(atpa)
x = mat_vec(qxx, atpl)
v = [sum(r[0][i] * x[i] for i in range(n3)) - r[1] for r in rows]
dof = len(rows) - n3
vtpv = sum(r[2] * vi * vi for r, vi in zip(rows, v))
s0 = math.sqrt(vtpv / dof)
print("observations %d unknowns %d dof %d" % (len(rows), n3, dof))
print("s0^2 %.3f s0 %.3f vtpv %.3f" % (s0 ** 2, s0, vtpv))
for i, name in enumerate(free):
    pt = (x[3 * i], x[3 * i + 1], x[3 * i + 2])
    lat, lon, h = geodetic(*pt)
    print("  %s X %.4f Y %.4f Z %.4f  lat %.9f lon %.9f h %.4f" % (name, pt[0], pt[1], pt[2], lat, lon, h))
for name in fixed_net:
    lat, lon, h = fixed_net[name]
    print("  %s fixed lat %.9f lon %.9f h %.4f" % (name, lat, lon, h))
print("precision (mm), covariance from stated sigma (s0 not applied)")
for i, name in enumerate(free):
    cov = [[qxx[3 * i + r][3 * i + c] for c in range(3)] for r in range(3)]
    lat, lon, _ = geodetic(x[3 * i], x[3 * i + 1], x[3 * i + 2])
    phi = math.radians(lat)
    lam = math.radians(lon)
    rot = [[-math.sin(lam), math.cos(lam), 0.0], [-math.sin(phi) * math.cos(lam), -math.sin(phi) * math.sin(lam), math.cos(phi)], [math.cos(phi) * math.cos(lam), math.cos(phi) * math.sin(lam), math.sin(phi)]]
    enu = mat_mul(mat_mul(rot, cov), transpose(rot))
    se = math.sqrt(enu[0][0]) * 1000.0
    sn = math.sqrt(enu[1][1]) * 1000.0
    su = math.sqrt(enu[2][2]) * 1000.0
    la, lb = eigenvalues_sym2([[enu[0][0], enu[0][1]], [enu[1][0], enu[1][1]]])
    k = math.sqrt(chi2_quantile2(0.95))
    ang = math.degrees(math.atan2(enu[0][1], la - enu[0][0])) % 180.0
    print("  %s sE %.1f sN %.1f sU %.1f  a %.1f b %.1f az %.6f  vert95 %.1f" % (name, se, sn, su, k * math.sqrt(la) * 1000.0, k * math.sqrt(lb) * 1000.0, ang, 1.96 * su))
print("residuals (mm) and v/sigma")
for (frm, to, dx, dy, dz, sig), r, vi in zip(net_obs, rows[::3], v[::3]):
    print("  %s -> %s vX %.2f vY %.2f vZ %.2f" % (frm, to, vi * 1000.0, v[net_obs.index((frm, to, dx, dy, dz, sig)) * 3 + 1] * 1000.0, v[net_obs.index((frm, to, dx, dy, dz, sig)) * 3 + 2] * 1000.0))
