# Verification and Status Policy

This document defines the only permitted meanings of implementation and evidence status in GeoCalc. UI badges, the catalogue, the README and the QA report must use these definitions.

## Implementation status

| Status | Meaning |
| --- | --- |
| `planned` | Not implemented. May appear in the UI only if clearly marked "planned"; never with a working-looking button. |
| `experimental` | Partial or early implementation. Not suitable for dependable use. |
| `beta` | Implemented and testable, but validation or review is incomplete or limited. |
| `stable` | Meets documented implementation, testing, error-handling and usability criteria. |

## Evidence status

| Status | Meaning | Who may assign it |
| --- | --- | --- |
| `source-identified` | A technical source is named but not checked in detail. | The agent, with the source recorded. |
| `source-checked` | The method or parameter has been checked against the cited source. | The agent, with the source and check recorded. |
| `independently-tested` | Results have been compared with independent reference values or implementations, including edge cases. | The agent, with the reference and test named. |
| `expert-reviewed` | A named, qualified human has reviewed the method and outputs. | **Only that human.** The agent must never assign it. |

The two axes are independent: a calculator can be `stable` and `independently-tested`, or `beta` and `source-checked`. They must never be collapsed into one badge.

## Rules

1. A status without a source, test or reviewer is invalid.
2. Round-trip agreement is necessary but not sufficient for a transformation; an independent reference point is also required.
3. Display precision is not measurement accuracy and must not be presented as such.
4. No tolerance profile may be described as official unless its jurisdiction, edition and source are recorded.
5. When a method changes, old calculation records are not silently recomputed; the record keeps the method version it was produced with.
