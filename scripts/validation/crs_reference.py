"""Independent CRS and datum reference values for GeoCalc validation.

This script does NOT import GeoCalc. It produces the expected values used by
tests/validation-geodesy.test.ts.

Every coordinate reference system and every datum operation is loaded from the
EPSG registry by its code. No projection or transformation parameter is retyped
here: if the registry entry changes, the reference values change with it, and
the difference shows up as a test failure.

The datum shift is the registry operation EPSG:1168 "Minna to WGS 84 (2)"
(geocentric translations, 15 m). It is selected by name out of the candidate
operations PROJ offers for the CRS pair, and the script asserts its accuracy.

Tool versions used (recorded in docs/VALIDATION_MATRIX.md):
    python 3.x, pyproj 3.7.2, PROJ 9.5.1 and the EPSG dataset shipped with that
    wheel, GeographicLib 2.1. pyproj 3.8.0 requires Python >= 3.12 and could not
    be run in this environment (Python 3.11.2); see the note in the matrix.
Run:
    python scripts/validation/crs_reference.py
"""

import math
import os
import platform
import sqlite3

import pyproj
from pyproj import CRS, Transformer
from pyproj.crs import CoordinateOperation
from pyproj.transformer import TransformerGroup
from geographiclib.geodesic import Geodesic

print("python", platform.python_version())
print("pyproj", pyproj.__version__)
print("PROJ", pyproj.proj_version_str)
try:
    import geographiclib
    print("geographiclib", getattr(geographiclib, "__version__", "unknown"))
except Exception as exc:  # pragma: no cover
    print("geographiclib version unavailable", exc)


def epsg_dataset_version() -> str:
    """Version of the EPSG dataset that ships with this PROJ install."""
    db = os.path.join(pyproj.datadir.get_data_dir(), "proj.db")
    con = sqlite3.connect(db)
    try:
        row = con.execute("select value from metadata where key = 'EPSG.VERSION'").fetchone()
        date = con.execute("select value from metadata where key = 'EPSG.DATE'").fetchone()
    finally:
        con.close()
    return f"{row[0] if row else 'unknown'} ({date[0] if date else 'unknown date'})"


print("EPSG dataset", epsg_dataset_version())

# --- Coordinate reference systems, loaded by EPSG code ----------------------
# Minna / Nigeria West Belt, Mid Belt and East Belt (EPSG:26391, 26392, 26393),
# WGS 84 geographic (EPSG:4326) and WGS 84 UTM zones 31N-33N (EPSG:32631-33).
BELTS = {"EPSG:26391": 26391, "EPSG:26392": 26392, "EPSG:26393": 26393}
BELT_CENTRAL = {"EPSG:26391": 4.5, "EPSG:26392": 8.5, "EPSG:26393": 12.5}

# --- Datum operation, loaded by EPSG code ----------------------------------
# EPSG:1168 "Minna to WGS 84 (2)" is the operation GeoCalc uses by default.
# EPSG:1754 "Minna to WGS 84 (3)" is the 7-parameter operation; it is valid
# only in southern Nigeria and is deliberately not used for these tests.
MINNA_TO_WGS84 = CoordinateOperation.from_epsg(1168)
print("operation EPSG:1168", MINNA_TO_WGS84.name, "| method", MINNA_TO_WGS84.method_name)
print("  accuracy", MINNA_TO_WGS84.accuracy, "m | area", MINNA_TO_WGS84.area_of_use)
print("  towgs84", MINNA_TO_WGS84.towgs84)
assert [float(v) for v in MINNA_TO_WGS84.towgs84] == [-92.0, -93.0, 122.0]
assert MINNA_TO_WGS84.accuracy == 15.0


def minna_transformer(src_code: int, dst_code: int) -> Transformer:
    """Transformer between two CRSs that routes the datum shift through EPSG:1168."""
    group = TransformerGroup(CRS.from_epsg(src_code), CRS.from_epsg(dst_code), always_xy=True)
    for candidate in group.transformers:
        if "Minna to WGS 84 (2)" in candidate.description:
            assert candidate.accuracy == 15.0, candidate.accuracy
            return candidate
    raise LookupError(f"EPSG:1168 not offered for EPSG:{src_code} -> EPSG:{dst_code}")


# Test points spread across Nigeria: (name, latitude, longitude).
POINTS = [
    ("Lagos", 6.5244, 3.3792),
    ("Ibadan", 7.3775, 3.9470),
    ("Sokoto", 13.0622, 5.2390),
    ("Abuja", 9.0579, 7.4951),
    ("Enugu", 6.4432, 7.4946),
    ("Lokoja", 7.8024, 6.7330),
    ("Yola", 9.2090, 12.4890),
    ("Maiduguri", 11.8467, 13.1570),
    ("Kano", 12.0022, 8.5919),
    ("PortHarcourt", 4.8156, 7.0134),
]

print("\n# UTM forward, WGS 84 geographic -> UTM north")
for zone in (31, 32, 33):
    transformer = Transformer.from_crs(4326, f"EPSG:326{zone}", always_xy=True)
    for name, lat, lon in POINTS:
        if not (zone * 6 - 6 <= lon < zone * 6):
            continue
        e, n = transformer.transform(lon, lat)
        print(f"utm{zone} {name} {lat!r} {lon!r} -> {e:.9f} {n:.9f}")

print("\n# Minna belts -> WGS 84 geographic (EPSG:1168 geocentric translations)")
for crs_id, code in BELTS.items():
    to_geo = minna_transformer(code, 4326)
    from_geo = minna_transformer(4326, code)
    for name, lat, lon in POINTS:
        # Only points inside the belt's area make sense.
        if abs(lon - BELT_CENTRAL[crs_id]) > 3.0:
            continue
        e_in, n_in = from_geo.transform(lon, lat)
        lon_out, lat_out = to_geo.transform(e_in, n_in)
        print(f"{crs_id} {name} input {e_in:.6f} {n_in:.6f} -> {lat_out:.9f} {lon_out:.9f}")

print("\n# Minna Mid Belt -> WGS 84 UTM 32N (EPSG:1168)")
to_utm = minna_transformer(26392, 32632)
for name, lat, lon in [("Abuja", 9.0579, 7.4951), ("Enugu", 6.4432, 7.4946), ("Lokoja", 7.8024, 6.7330)]:
    e_in, n_in = minna_transformer(4326, 26392).transform(lon, lat)
    e_out, n_out = to_utm.transform(e_in, n_in)
    print(f"26392->32632 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}")

print("\n# Minna West Belt -> WGS 84 UTM 31N (EPSG:1168)")
to_utm = minna_transformer(26391, 32631)
for name, lat, lon in [("Lagos", 6.5244, 3.3792), ("Ibadan", 7.3775, 3.9470)]:
    e_in, n_in = minna_transformer(4326, 26391).transform(lon, lat)
    e_out, n_out = to_utm.transform(e_in, n_in)
    print(f"26391->32631 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}")

print("\n# Minna East Belt -> WGS 84 UTM 33N (EPSG:1168)")
to_utm = minna_transformer(26393, 32633)
for name, lat, lon in [("Maiduguri", 11.8467, 13.1570), ("Yola", 9.2090, 12.4890)]:
    e_in, n_in = minna_transformer(4326, 26393).transform(lon, lat)
    e_out, n_out = to_utm.transform(e_in, n_in)
    print(f"26393->32633 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}")

print("\n# EPSG:1754 (7-parameter, restricted to southern Nigeria) for comparison")
op1754 = CoordinateOperation.from_epsg(1754)
print("operation EPSG:1754", op1754.name, "| method", op1754.method_name)
print("  accuracy", op1754.accuracy, "m | area", op1754.area_of_use)
print("  towgs84", op1754.towgs84)
assert [float(v) for v in op1754.towgs84] == [-111.92, -87.85, 114.5, 1.875, 0.202, 0.219, 0.032]
assert op1754.accuracy == 5.0


def transformer_via(src_code: int, dst_code: int, operation: str) -> Transformer:
    """Transformer that routes the datum shift through a named EPSG operation."""
    group = TransformerGroup(CRS.from_epsg(src_code), CRS.from_epsg(dst_code), always_xy=True)
    for candidate in group.transformers:
        if operation in candidate.description:
            return candidate
    raise LookupError(f"{operation} not offered for EPSG:{src_code} -> EPSG:{dst_code}")


shift1754 = transformer_via(26392, 4326, "Minna to WGS 84 (3)")
print("  accuracy used", shift1754.accuracy)
for e, n in [(450000.0, 50000.0), (600000.0, 200000.0), (103647.692445, 281900.800544), (400000.0, 700000.0)]:
    lon_out, lat_out = shift1754.transform(e, n)
    print(f"1754 26392->4326 E {e:.6f} N {n:.6f} -> {lat_out:.9f} {lon_out:.9f}")
reverse1754 = transformer_via(4326, 26392, "Minna to WGS 84 (3)")
for lat, lon in [(4.45, 6.51), (6.0, 5.0)]:
    e_out, n_out = reverse1754.transform(lon, lat)
    print(f"1754 4326->26392 lat {lat} lon {lon} -> {e_out:.9f} {n_out:.9f}")

print("\n# Geodesic inverse, Geoscience Australia example")
lat1 = -37 - 57 / 60 - 3.72030 / 3600
lon1 = 144 + 25 / 60 + 29.52440 / 3600
lat2 = -37 - 39 / 60 - 10.15610 / 3600
lon2 = 143 + 55 / 60 + 35.38390 / 3600
inv = Geodesic.WGS84.Inverse(lat1, lon1, lat2, lon2)
print(f"geodesic s12 {inv['s12']:.9f} azi1 {inv['azi1']:.9f} azi2 {inv['azi2']:.9f}")

print("\n# Ellipsoid Clarke 1880 (RGS) at 9 deg 04 min")
# Ellipsoid loaded from the registry: EPSG:4263 Minna uses Clarke 1880 (RGS).
ell = CRS.from_epsg(4263).datum.ellipsoid
a = ell.semi_major_metre
invf = ell.inverse_flattening
f = 1 / invf
b = a * (1 - f)
e2 = 1 - (b * b) / (a * a)
ep2 = (a * a - b * b) / (b * b)
lat = math.radians(9 + 4 / 60)
M = a * (1 - e2) / (1 - e2 * math.sin(lat) ** 2) ** 1.5
N = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
print(f"ell a {a:.6f} 1/f {1/f:.6f} b {b:.6f} e2 {e2:.13f} ep2 {ep2:.13f} M {M:.6f} N {N:.6f} sqrtMN {math.sqrt(M*N):.6f}")
