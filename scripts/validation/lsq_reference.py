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
print("LEV ELLING NETWORK (fixed BM1 = 100.000, sigma = 10 mm per sqrt(km))")
fixed = {"BM1": 100.000}
unknowns = ["A", "B", "C"]
# from, to, observed dh (m), distance (m)
obs = [
    ("BM1", "A", 1.254, 800.0),
    ("A", "B", -0.482, 650.0),
    ("B", "C", 2.103, 900.0),
    ("C", "BM1", -2.862, 1100.0),
    ("A", "C", 1.628, 1200.0),
]
sig_per_sqrt_km = 10.0  # mm

# Approximate heights from the first observations that reach each point.
approx = {"A": fixed["BM1"] + obs[0][2], "B": fixed["BM1"] + obs[0][2] + obs[1][2], "C": fixed["BM1"] + obs[0][2] + obs[1][2] + obs[2][2]}
print("approx", {k: round(v, 4) for k, v in approx.items()})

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
