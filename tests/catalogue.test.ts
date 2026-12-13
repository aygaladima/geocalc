import { describe, expect, it } from "vitest";
import { CALCULATORS } from "../src/calculators";
import {
  CATALOGUE,
  DOMAINS,
  EVIDENCE_STATUSES,
  IMPLEMENTATION_STATUSES,
  catalogueById,
  domainGroups,
  searchCatalogue,
} from "../src/catalogue";

describe("catalogue", () => {
  it("has exactly one entry for every registered calculator", () => {
    const ids = CALCULATORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CATALOGUE.map((e) => e.id).sort()).toEqual([...ids].sort());
  });

  it("has no duplicate ids and no orphan entries", () => {
    const ids = CATALOGUE.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of CATALOGUE) {
      expect(CALCULATORS.some((c) => c.id === entry.id), entry.id).toBe(true);
    }
  });

  it("places every calculator in exactly one of the four domains", () => {
    const domainIds = DOMAINS.map((d) => d.id);
    for (const entry of CATALOGUE) expect(domainIds).toContain(entry.domain);
    const grouped = domainGroups();
    expect(grouped.map((g) => g.domain.id)).toEqual(["A", "B", "C"]);
    const total = grouped.reduce((n, g) => n + g.disciplines.reduce((m, d) => m + d.items.length, 0), 0);
    expect(total).toBe(CALCULATORS.length);
  });

  it("uses only defined statuses and never self-assigns expert review", () => {
    for (const entry of CATALOGUE) {
      expect(IMPLEMENTATION_STATUSES).toContain(entry.implementation);
      expect(EVIDENCE_STATUSES).toContain(entry.evidence);
      expect(entry.evidence).not.toBe("expert-reviewed");
      expect(entry.statusBasis.length).toBeGreaterThan(10);
    }
  });

  it("gives every entry search keywords", () => {
    for (const entry of CATALOGUE) expect(entry.keywords.length).toBeGreaterThan(0);
  });

  it("finds levelling content by the abbreviation RL", () => {
    const hits = searchCatalogue("RL").map((e) => e.id);
    expect(hits).toContain("level-book");
  });

  it("finds projection tools by UTM", () => {
    const hits = searchCatalogue("UTM").map((e) => e.id);
    expect(hits).toContain("utm-wgs84");
    expect(hits).toContain("crs-convert");
  });

  it("finds the traverse by its adjustment method", () => {
    expect(searchCatalogue("bowditch").map((e) => e.id)).toContain("traverse");
  });

  it("returns nothing for a term that does not exist", () => {
    expect(searchCatalogue("zzzznotathing")).toHaveLength(0);
  });

  it("exposes the catalogue entry for a calculator id", () => {
    expect(catalogueById("traverse")?.discipline).toBe("Traverse computation");
  });
});
