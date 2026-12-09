import type { ChangeRecord, FormatChoice, Thousands } from "./types";

export type NumberResult =
  | { kind: "missing" }
  | { kind: "number"; value: number; text: string; changes: ChangeRecord["kind"][] }
  | { kind: "bad"; why: string };

/** More digits than this cannot be read exactly, so the cell is refused. */
const MAX_DIGITS = 30;

function thousandsClass(thousands: Thousands): string {
  if (thousands === "comma") return ",";
  if (thousands === "dot") return "\\.";
  if (thousands === "space") return "[ \\u00A0\\u202F]";
  return "";
}

function isMissing(raw: string, tokens: string[]): boolean {
  const value = raw.toLowerCase();
  return tokens.some((token) => String(token ?? "").trim().toLowerCase() === value);
}

/**
 * Read one numeric cell.
 *
 * The text is returned exactly as typed unless one of the recorded changes was
 * needed. Nothing is guessed: a cell that cannot be read is reported, never
 * repaired.
 */
export function readNumber(
  cell: string,
  f: Pick<FormatChoice, "decimal" | "thousands" | "missingTokens">,
): NumberResult {
  const raw = String(cell ?? "").trim();
  if (raw === "" || isMissing(raw, f.missingTokens ?? [])) return { kind: "missing" };

  const changes: ChangeRecord["kind"][] = [];
  const push = (kind: ChangeRecord["kind"]) => {
    if (!changes.includes(kind)) changes.push(kind);
  };

  // A Unicode minus or an en dash directly before digits becomes an ordinary minus.
  let text = raw;
  if (/[\u2212\u2013](?=\d)/.test(text)) {
    text = text.replace(/[\u2212\u2013](?=\d)/g, "-");
    push("minus-sign");
  }

  // Split off the exponent first, so it is not mistaken for a decimal part.
  const exponentAt = text.search(/[eE]/);
  let mantissa = text;
  let exponent = "";
  if (exponentAt >= 0) {
    mantissa = text.slice(0, exponentAt);
    exponent = text.slice(exponentAt);
    const exponentDigits = exponent.slice(1);
    if (exponentDigits === "") return { kind: "bad", why: "the exponent is empty" };
    if (!/^[+-]?\d+$/.test(exponentDigits)) {
      return { kind: "bad", why: "the exponent is not a whole number" };
    }
  }

  // Split the mantissa at the decimal mark. The decimal mark always wins over a
  // thousands separator that uses the same character.
  const decimalAt = mantissa.indexOf(f.decimal);
  let integerPart = mantissa;
  let fractionPart = "";
  let hasDecimal = false;
  if (decimalAt >= 0) {
    integerPart = mantissa.slice(0, decimalAt);
    fractionPart = mantissa.slice(decimalAt + 1);
    hasDecimal = true;
  }

  let sign = "";
  if (/^[+-]/.test(integerPart)) {
    sign = integerPart[0];
    integerPart = integerPart.slice(1);
  }

  if (/^[-+]/.test(integerPart)) {
    return { kind: "bad", why: "the number has two signs in a row; use only one sign" };
  }

  if (f.decimal === "." && f.thousands !== "comma" && mantissa.includes(",")) {
    return {
      kind: "bad",
      why: "contains a comma; if the comma is a decimal mark, choose 'decimal comma' in the format",
    };
  }
  if (f.decimal === "," && f.thousands !== "dot" && mantissa.includes(".")) {
    return {
      kind: "bad",
      why: "contains a dot; if the dot is a thousands separator, choose 'dot' as the thousands separator, or if it is a decimal mark, choose 'decimal point' in the format",
    };
  }
  if (f.thousands !== "space" && /[ \u00A0\u202F]/.test(mantissa)) {
    return {
      kind: "bad",
      why: "contains a space; if the space is a thousands separator, choose 'space' as the thousands separator in the format",
    };
  }

  const grouping = thousandsClass(f.thousands);
  const declaredSeparators = grouping !== "";
  if (declaredSeparators && new RegExp(grouping).test(integerPart)) {
    const group = new RegExp(`^\\d{1,3}(?:${grouping}\\d{3})+$`);
    if (!group.test(integerPart)) {
      return {
        kind: "bad",
        why: "the thousands separators do not split the whole number into groups of three digits",
      };
    }
    if (f.thousands === "space") {
      if (/ /.test(integerPart)) push("thousands");
      if (/[\u00A0\u202F]/.test(integerPart)) push("odd-space");
    } else {
      push("thousands");
    }
    integerPart = integerPart.replace(new RegExp(grouping, "g"), "");
  }

  if (/^[+-]?nan$/i.test(text)) return { kind: "bad", why: "is not a number" };
  if (/^[+-]?inf(inity)?$/i.test(text)) return { kind: "bad", why: "is not a finite number" };
  if (/[a-zA-Z]/.test(mantissa)) {
    return { kind: "bad", why: "contains a letter or another character that is not part of a number" };
  }
  if (text.includes("/")) {
    return { kind: "bad", why: "contains a fraction bar (/); write the value as a decimal number" };
  }
  if (/[0-9]\s*[-+]$/.test(text)) {
    return { kind: "bad", why: "the sign is after the digits; put the minus sign before the number" };
  }

  if (integerPart !== "" && !/^\d+$/.test(integerPart)) {
    return { kind: "bad", why: "contains a character that is not part of a number" };
  }
  if (!/^\d*$/.test(fractionPart)) {
    if (fractionPart.includes(f.decimal)) {
      return { kind: "bad", why: "contains more than one decimal mark" };
    }
    return { kind: "bad", why: "contains a character that is not part of a number" };
  }
  if (integerPart === "" && fractionPart === "") {
    return { kind: "bad", why: "there is no number here" };
  }

  if (hasDecimal && f.decimal === ",") push("decimal-mark");

  const digits = `${sign}${integerPart}${fractionPart}`.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length > MAX_DIGITS) {
    return { kind: "bad", why: `the number has more than ${MAX_DIGITS} digits, so it cannot be read exactly` };
  }

  if (changes.length === 0) {
    const unchanged = Number(raw);
    if (!Number.isFinite(unchanged)) return { kind: "bad", why: "is not a number" };
    return { kind: "number", value: unchanged, text: raw, changes };
  }

  const decimalText = hasDecimal ? `.${fractionPart}` : "";
  const normalised = `${sign}${integerPart}${decimalText}${exponent}`;
  const value = Number(normalised);
  if (!Number.isFinite(value)) return { kind: "bad", why: "is not a number" };
  return { kind: "number", value, text: normalised, changes };
}
