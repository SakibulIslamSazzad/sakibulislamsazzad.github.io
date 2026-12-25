/* Local, dependency-free parsing of delimited scientific text. */
(function (root) {
  "use strict";
  const missing = /^(?:nan|n\/a|na|null|none|--|-)$/i;
  function number(value, decimal = ".") {
    if (value === null || value === undefined) return null;
    let s = String(value).trim().replace(/\u2212/g, "-");
    if (!s || missing.test(s)) return null;
    if (decimal === ",") s = s.replace(",", ".");
    s = s.replace(/([\d.])[dD]([+-]?\d+)$/, "$1e$2");
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function tokenize(text, delimiter) {
    if (delimiter === "space") {
      return text.split(/\r?\n/).map(line => (line.match(/"(?:[^"]|"")*"|\S+/g) || [])
        .map(cell => cell.replace(/^"|"$/g, "").replace(/""/g, '"'))).filter(row => row.length);
    }
    const rows = [];
    let row = [], value = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quoted && text[i + 1] === '"') { value += '"'; i++; }
        else if (quoted || !value.trim()) quoted = !quoted;
        else value += c;
      } else if (!quoted && c === delimiter) { row.push(value.trim()); value = ""; }
      else if (!quoted && (c === "\n" || c === "\r")) {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(value.trim());
        if (row.some(cell => cell !== "")) rows.push(row);
        row = []; value = "";
      } else value += c;
    }
    if (quoted) throw new Error("An opening quote has no closing quote. Check the delimiter or file contents.");
    row.push(value.trim());
    if (row.some(cell => cell !== "")) rows.push(row);
    return rows;
  }

  function detect(text, decimal) {
    let best = "space", bestScore = -1;
    for (const candidate of ["\t", ";", ",", "|", "space"]) {
      if (decimal === "," && candidate === ",") continue;
      let rows;
      try { rows = tokenize(text.split("\n").slice(0, 100).join("\n"), candidate); }
      catch { continue; }
      const counts = new Map();
      for (const row of rows) {
        if (row.length > 1 && row.some(v => number(v, decimal) !== null)) {
          counts.set(row.length, (counts.get(row.length) || 0) + 1);
        }
      }
      const score = Math.max(0, ...counts.values());
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    return best;
  }

  function parse(text, options = {}) {
    if (text.includes("\0")) throw new Error("This appears to be binary or incorrectly decoded text. Use a TXT or CSV export.");
    const decimal = options.decimal || ".";
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).slice(options.skip || 0);
    const filtered = lines.filter(line => !/^\s*(?:#|%|\/\/)/.test(line)).join("\n");
    let delimiter = options.delimiter || "auto";
    if (delimiter === "auto") delimiter = detect(filtered, decimal);
    if (delimiter === "tab") delimiter = "\t";
    const records = tokenize(filtered, delimiter);
    if (!records.length) throw new Error("No data found. Check the file and import options.");
    let start = 0, headers, skipped = 0;
    if (options.header === "yes") {
      headers = records[0]; start = 1;
    } else if (options.header !== "no") {
      const widths = new Map();
      for (const row of records) if (row.some(v => number(v, decimal) !== null)) widths.set(row.length, (widths.get(row.length) || 0) + 1);
      const commonWidth = [...widths].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
      const firstNumeric = records.findIndex(row => row.length === commonWidth && row.some(v => number(v, decimal) !== null));
      if (firstNumeric < 0) throw new Error("No numeric values found. Check the delimiter and decimal separator.");
      start = firstNumeric;
      if (start > 0 && records[start - 1].length === records[start].length) {
        headers = records[start - 1]; skipped = start - 1;
      } else skipped = start;
    }
    const width = headers ? headers.length : records[start]?.length;
    if (!width) throw new Error("The header has no data rows.");
    if (width > 2048) throw new Error("More than 2,048 columns. Split this file into smaller tables.");
    headers = Array.from({ length: width }, (_, i) => String(headers?.[i] || `Column ${i + 1}`));
    const rows = [];
    let ragged = 0;
    for (let i = start; i < records.length; i++) {
      const row = records[i];
      if (row.length > width) { ragged++; continue; }
      if (row.length < width) ragged++;
      rows.push(Array.from({ length: width }, (_, j) => {
        const cell = row[j] ?? "";
        const n = number(cell, decimal);
        return n !== null ? n : (!String(cell).trim() || missing.test(cell) ? null : String(cell));
      }));
      if (rows.length > 200000 || rows.length * width > 2000000) {
        throw new Error("This table exceeds 200,000 rows or 2 million cells. Split it into smaller files.");
      }
    }
    if (!rows.length || !rows.some(row => row.some(v => typeof v === "number"))) {
      throw new Error("No numeric data rows found. Check import settings.");
    }
    const delimiterName = delimiter === "\t" ? "tab" : delimiter === "space" ? "whitespace" : delimiter;
    return { headers, rows, delimiter: delimiterName, skipped, ragged };
  }

  function grid(rows, xColumn, yColumn, zColumn, xMultiplier = 1, yMultiplier = 1, zMultiplier = 1) {
    const points = rows.filter(row => [xColumn, yColumn, zColumn].every(i => typeof row[i] === "number"));
    if (!points.length) throw new Error("Choose numeric X, Y and Z columns for the grid.");
    const xs = [...new Set(points.map(row => row[xColumn] * xMultiplier))].sort((a, b) => a - b);
    const ys = [...new Set(points.map(row => row[yColumn] * yMultiplier))].sort((a, b) => a - b);
    if (xs.length * ys.length > 1000000) throw new Error("This grid exceeds 1 million cells. Use 3D scatter for unstructured points.");
    const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
    const z = ys.map(() => Array(xs.length).fill(null));
    for (const row of points) {
      const i = yi.get(row[yColumn] * yMultiplier), j = xi.get(row[xColumn] * xMultiplier);
      if (z[i][j] !== null) throw new Error("Duplicate X,Y coordinates found. Resolve duplicates or use 3D scatter.");
      z[i][j] = row[zColumn] * zMultiplier;
    }
    return { x: xs, y: ys, z, missing: xs.length * ys.length - points.length };
  }

  const api = { parse, number, grid, tokenize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PlotData = api;
})(typeof globalThis === "undefined" ? window : globalThis);
