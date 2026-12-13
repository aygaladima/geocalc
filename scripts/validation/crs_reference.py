"""Independent CRS and datum reference values for GeoCalc validation.

This script does NOT import GeoCalc. It produces the expected values used by
tests/validation-geodesy.test.ts.

Tool versions used (recorded in docs/VALIDATION_MATRIX.md):
    python 3.x, pyproj 3.7.2, PROJ data shipped with that wheel, GeographicLib 1.58+
Run:
    python scripts/validation/crs_reference.py
"""

import math
import platform

import pyproj
from pyproj import CRS, Transformer
from geographiclib.geodesic import Geodesic

print("python", platform.python_version())
print("pyproj", pyproj.__version__)
print("PROJ", pyproj.proj_version_str)
try:
    import geographiclib
    print("geographiclib", getattr(geographiclib, "__version__", "unknown"))
except Exception as exc:  # pragma: no cover
    print("geographiclib version unavailable", exc)

# The exact operation GeoCalc implements for Minna -> WGS 84:
#   EPSG:1168 "Minna to WGS 84 (2)", geocentric translations dx=-92, dy=-93, dz=122 m.
# EPSG:1754 "Minna to WGS 84 (3)" is a 7-parameter position-vector operation that
# GeoCalc marks UNVERIFIED; it is NOT used by these tests.
MINNA_TOWGS84 = "+towgs84=-92,-93,122,0,0,0,0"

BELTS = {
    "EPSG:26391": "+proj=tmerc +lat_0=4 +lon_0=4.5 +k=0.99975 +x_0=230738.26 +y_0=0",
    "EPSG:26392": "+proj=tmerc +lat_0=4 +lon_0=8.5 +k=0.99975 +x_0=670553.98 +y_0=0",
    "EPSG:26393": "+proj=tmerc +lat_0=4 +lon_0=12.5 +k=0.99975 +x_0=1110369.7 +y_0=0",
}
ELLIPSOID = "+a=6378249.145 +rf=293.465 +units=m +no_defs"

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
        print(f'utm{zone} {name} {lat!r} {lon!r} -> {e:.9f} {n:.9f}')

print("\n# Minna belts -> WGS 84 geographic (EPSG:1168 geocentric translations)")
for crs_id, proj in BELTS.items():
    src = CRS.from_proj4(proj + " " + ELLIPSOID + " " + MINNA_TOWGS84)
    to_geo = Transformer.from_crs(src, 4326, always_xy=True)
    from_geo = Transformer.from_crs(4326, src, always_xy=True)
    for name, lat, lon in POINTS:
        # Only points inside the belt's area make sense.
        central = {"EPSG:26391": 4.5, "EPSG:26392": 8.5, "EPSG:26393": 12.5}[crs_id]
        if abs(lon - central) > 3.0:
            continue
        e_in, n_in = from_geo.transform(lon, lat)
        lon_out, lat_out = to_geo.transform(e_in, n_in)
        print(f'{crs_id} {name} input {e_in:.6f} {n_in:.6f} -> {lat_out:.9f} {lon_out:.9f}')

print("\n# Minna Mid Belt -> WGS 84 UTM 32N (EPSG:1168)")
src = CRS.from_proj4(BELTS["EPSG:26392"] + " " + ELLIPSOID + " " + MINNA_TOWGS84)
for name, lat, lon in [("Abuja", 9.0579, 7.4951), ("Enugu", 6.4432, 7.4946), ("Lokoja", 7.8024, 6.7330)]:
    e_in, n_in = Transformer.from_crs(4326, src, always_xy=True).transform(lon, lat)
    e_out, n_out = Transformer.from_crs(src, 32632, always_xy=True).transform(e_in, n_in)
    print(f'26392->32632 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}')

print("\n# Minna West Belt -> WGS 84 UTM 31N (EPSG:1168)")
srcw = CRS.from_proj4(BELTS["EPSG:26391"] + " " + ELLIPSOID + " " + MINNA_TOWGS84)
for name, lat, lon in [("Lagos", 6.5244, 3.3792), ("Ibadan", 7.3775, 3.9470)]:
    e_in, n_in = Transformer.from_crs(4326, srcw, always_xy=True).transform(lon, lat)
    e_out, n_out = Transformer.from_crs(srcw, 32631, always_xy=True).transform(e_in, n_in)
    print(f'26391->32631 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}')

print("\n# Minna East Belt -> WGS 84 UTM 33N (EPSG:1168)")
srce = CRS.from_proj4(BELTS["EPSG:26393"] + " " + ELLIPSOID + " " + MINNA_TOWGS84)
for name, lat, lon in [("Maiduguri", 11.8467, 13.1570), ("Yola", 9.2090, 12.4890)]:
    e_in, n_in = Transformer.from_crs(4326, srce, always_xy=True).transform(lon, lat)
    e_out, n_out = Transformer.from_crs(srce, 32633, always_xy=True).transform(e_in, n_in)
    print(f'26393->32633 {name} {e_in:.6f} {n_in:.6f} -> {e_out:.9f} {n_out:.9f}')

print("\n# Geodesic inverse, Geoscience Australia example")
lat1 = -37 - 57 / 60 - 3.72030 / 3600
lon1 = 144 + 25 / 60 + 29.52440 / 3600
lat2 = -37 - 39 / 60 - 10.15610 / 3600
lon2 = 143 + 55 / 60 + 35.38390 / 3600
inv = Geodesic.WGS84.Inverse(lat1, lon1, lat2, lon2)
print(f"geodesic s12 {inv['s12']:.9f} azi1 {inv['azi1']:.9f} azi2 {inv['azi2']:.9f}")

print("\n# Ellipsoid Clarke 1880 (RGS) at 9 deg 04 min")
a = 6378249.145
f = 1 / 293.465
b = a * (1 - f)
e2 = 1 - (b * b) / (a * a)
ep2 = (a * a - b * b) / (b * b)
lat = math.radians(9 + 4 / 60)
M = a * (1 - e2) / (1 - e2 * math.sin(lat) ** 2) ** 1.5
N = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
print(f"ell a {a:.6f} 1/f {1/f:.6f} b {b:.6f} e2 {e2:.13f} ep2 {ep2:.13f} M {M:.6f} N {N:.6f} sqrtMN {math.sqrt(M*N):.6f}")
