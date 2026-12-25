(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { files: [], active: 0, type: "line", synthetic: true, revision: 0, exportReady: false, legendNames: new Map(), nextFileId: 0 };
  const palettes = {
    Viridis: ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"],
    Jet: ["#000080", "#0000ff", "#0080ff", "#00ffff", "#80ff80", "#ffff00", "#ff8000", "#ff0000", "#800000"],
    Plasma: ["#0d0887", "#5c01a6", "#9c179e", "#cc4778", "#ed7953", "#fdb42f", "#f0f921"],
    Inferno: ["#000004", "#320a5e", "#781c6d", "#bb3754", "#ed6925", "#fbb61a", "#fcffa4"],
    Magma: ["#000004", "#2c115f", "#721f81", "#b73779", "#f1605d", "#feb078", "#fcfdbf"],
    Cividis: ["#00224e", "#123570", "#575d6d", "#7d7c78", "#a59c74", "#d2c060", "#fee838"],
    Turbo: ["#30123b", "#466be3", "#28bbec", "#32f298", "#a4fc3c", "#eecf3a", "#fb7e21", "#d93806", "#7a0403"],
    RdBu: ["#67001f", "#b2182b", "#ef8a62", "#f7f7f7", "#67a9cf", "#2166ac", "#053061"],
    Blues: ["#f7fbff", "#c6dbef", "#6baed6", "#2171b5", "#08306b"],
    Greys: ["#ffffff", "#d9d9d9", "#969696", "#525252", "#000000"],
  };
  const safe = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const numeric = id => Number($(id).value);
  const selectedY = () => [...$("y-columns").selectedOptions].map(option => Number(option.value));
  let renderTimer, rendering = false, renderAgain = false, exporting = false;
  let legendSignature = "", currentLegendItems = [];

  function options() {
    return { delimiter: $("delimiter").value, header: $("header").value, decimal: $("decimal").value, skip: Math.max(0, Math.floor(numeric("skip-lines") || 0)) };
  }
  function message(text, error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
  }
  function palette() {
    const colors = palettes[$("colormap").value].slice();
    return $("reverse-colors").checked ? colors.reverse() : colors;
  }
  function colorAt(t) {
    const colors = palette();
    const position = Math.max(0, Math.min(1, t)) * (colors.length - 1);
    const index = Math.min(Math.floor(position), colors.length - 2), fraction = position - index;
    const rgb = colors.slice(index, index + 2).map(hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)));
    return "#" + rgb[0].map((v, i) => Math.round(v + (rgb[1][i] - v) * fraction).toString(16).padStart(2, "0")).join("");
  }
  function colorScale() {
    const colors = palette();
    return colors.map((color, i) => [i / (colors.length - 1), color]);
  }
  function schedule() {
    if (exporting) { renderAgain = true; return; }
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 120);
  }

  function updateLegendEditor(items, grid) {
    currentLegendItems = items;
    const signature = JSON.stringify(items.map(item => [item.key, item.defaultName]));
    $("show-legend").disabled = grid || !items.length;
    $("legend-fields").disabled = !$("show-legend").checked || grid;
    $("reset-legend").disabled = grid || !items.length;
    $("legend-hint").textContent = grid
      ? "Heatmaps and surfaces use a colorbar. Edit its label under Typography & labels."
      : items.length ? "Name each plotted series. Leave a field blank to use its column name." : "Legend fields appear when a series is plotted.";
    if (signature !== legendSignature) {
      legendSignature = signature;
      $("legend-fields").replaceChildren();
      items.forEach((item, index) => {
        const label = document.createElement("label");
        const caption = document.createElement("span"); caption.className = "legend-series-label";
        const swatch = document.createElement("span"); swatch.className = "legend-swatch"; swatch.setAttribute("aria-hidden", "true");
        const text = document.createElement("span"); text.textContent = `${index + 1}. ${item.defaultName}`;
        caption.append(swatch, text);
        const input = document.createElement("input");
        input.type = "text"; input.maxLength = 160;
        input.dataset.legendKey = item.key;
        input.setAttribute("aria-label", `Legend name for series ${index + 1}: ${item.defaultName}`);
        input.placeholder = item.defaultName;
        input.value = state.legendNames.get(item.key) || "";
        input.addEventListener("input", () => {
          if (input.value.trim()) state.legendNames.set(item.key, input.value);
          else state.legendNames.delete(item.key);
          schedule();
        });
        label.append(caption, input); $("legend-fields").append(label);
      });
    }
    $("legend-fields").querySelectorAll(".legend-swatch").forEach((swatch, index) => swatch.style.backgroundColor = items[index].color);
  }

  function populateColumns() {
    const file = state.files[state.active];
    for (const id of ["x-column", "y-columns", "z-column"]) $(id).replaceChildren();
    if (!file) return;
    const indexOption = new Option("Row number (1, 2, 3…)", "-1");
    $("x-column").add(indexOption);
    file.parsed.headers.forEach((header, i) => {
      for (const id of ["x-column", "y-columns", "z-column"]) $(id).add(new Option(header, String(i)));
    });
    const count = file.parsed.headers.length;
    $("x-column").value = count > 1 ? "0" : "-1";
    $("y-columns").options[Math.min(1, count - 1)].selected = true;
    $("z-column").value = String(Math.min(2, count - 1));
  }

  function showDatasets(resetColumns = true) {
    $("dataset-list").replaceChildren();
    state.files.forEach((file, i) => {
      const button = document.createElement("button");
      button.className = "dataset" + (i === state.active ? " active" : "");
      button.type = "button";
      button.setAttribute("aria-pressed", String(i === state.active));
      const title = document.createElement("strong"); title.textContent = file.name;
      const detail = document.createElement("small"); detail.textContent = `${file.parsed.rows.length.toLocaleString()} rows · ${file.parsed.headers.length} cols · ${file.parsed.delimiter}`;
      button.append(title, detail);
      button.addEventListener("click", () => { state.active = i; state.revision++; showDatasets(); schedule(); });
      $("dataset-list").append(button);
    });
    if (resetColumns) populateColumns();
    const file = state.files[state.active];
    const head = $("data-table").querySelector("thead"), body = $("data-table").querySelector("tbody");
    head.replaceChildren(); body.replaceChildren();
    if (file) {
      const tr = document.createElement("tr");
      file.parsed.headers.slice(0, 50).forEach(header => { const th = document.createElement("th"); th.textContent = header; tr.append(th); });
      head.append(tr);
      file.parsed.rows.slice(0, 8).forEach(row => {
        const tr = document.createElement("tr");
        row.slice(0, 50).forEach(value => { const td = document.createElement("td"); td.textContent = value === null ? "—" : String(value); tr.append(td); });
        body.append(tr);
      });
    }
    $("table-count").textContent = file ? `${file.parsed.rows.length.toLocaleString()} rows${file.parsed.headers.length > 50 ? " · first 50 columns shown" : ""}` : "";
    $("data-badge").textContent = state.synthetic ? "SYNTHETIC EXAMPLE" : file?.name || "NO DATA";
  }

  function setType(type) {
    state.type = type; state.revision++;
    const grid = type === "heatmap" || type === "surface";
    document.querySelectorAll(".plot-tab").forEach(button => {
      const active = button.dataset.type === type;
      button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active));
    });
    $("matrix-field").hidden = !grid;
    const matrix = grid && $("grid-format").value === "matrix";
    $("x-field").hidden = matrix; $("y-field").hidden = matrix;
    $("z-field").hidden = !(type === "3d" || (grid && !matrix));
    $("z-label-field").hidden = !(grid || type === "3d");
    $("overlay").disabled = grid;
    $("normalize").disabled = grid;
    schedule();
  }

  function resetAxes() {
    for (const id of ["x-min", "x-max", "y-min", "y-max", "x-step", "y-step"]) $(id).value = "";
    $("log-x").checked = false; $("log-y").checked = false;
    $("x-multiplier").value = "1"; $("y-multiplier").value = "1";
    $("normalize").checked = false;
  }

  async function loadFiles(files) {
    const errors = [];
    if (files.length > 10 || state.files.length + files.length > 10) { message("Load up to 10 files at a time. Clear existing files to start a new set.", true); return; }
    if (state.synthetic) state.files = [];
    state.synthetic = false;
    for (const file of files) {
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error("File exceeds 20 MB.");
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
        const raw = new TextDecoder(encoding).decode(buffer);
        state.files.push({ name: file.name, raw, parsed: PlotData.parse(raw, options()) });
      } catch (error) { errors.push(`${file.name}: ${error.message}`); }
    }
    state.active = 0; state.revision++;
    showDatasets();
    if (state.files[0]) {
      $("x-label").value = state.files[0].parsed.headers[0];
      $("y-label").value = state.files[0].parsed.headers[Math.min(1, state.files[0].parsed.headers.length - 1)];
    }
    state.importErrors = errors;
    schedule();
    $("file-input").value = "";
  }

  function demo(kind) {
    resetAxes(); $("overlay").checked = false;
    $("delimiter").value = "auto"; $("header").value = "auto"; $("decimal").value = "."; $("skip-lines").value = "0";
    let text, name;
    if (kind === "matrix") {
      const rows = [];
      for (let y = 0; y < 28; y++) {
        const row = [];
        for (let x = 0; x < 36; x++) row.push((Math.exp(-((x - 17) ** 2 / 95 + (y - 13) ** 2 / 52)) + 0.2 * Math.exp(-((x - 6) ** 2 + (y - 21) ** 2) / 24)).toFixed(5));
        rows.push(row.join(","));
      }
      text = rows.join("\n"); name = "synthetic-field.csv";
      $("x-label").value = "X index"; $("y-label").value = "Y index"; $("grid-format").value = "matrix";
      setType("heatmap");
    } else if (kind === "bar") {
      text = "Sample,Signal A,Signal B\nControl,2.4,3.1\nDevice A,4.8,4.2\nDevice B,6.3,5.5\nDevice C,5.1,6.7";
      name = "synthetic-samples.csv"; $("x-label").value = "Sample"; $("y-label").value = "Signal (a.u.)"; setType("bar");
    } else if (kind === "3d") {
      const rows = ["X,Y,Z"];
      for (let i = 0; i < 180; i++) { const t = i / 15; rows.push(`${Math.cos(t)},${Math.sin(t)},${t / 3}`); }
      text = rows.join("\n"); name = "synthetic-helix.csv";
      $("x-label").value = "X"; $("y-label").value = "Y"; $("z-label").value = "Z"; setType("3d");
    } else {
      const rows = ["Wavelength (nm),Signal A,Signal B"];
      for (let x = 1100; x <= 1500; x++) rows.push(`${x},${(0.015 + 1 / (1 + ((x - 1278) / 6.5) ** 2)).toFixed(6)},${(0.01 + 0.65 / (1 + ((x - 1303) / 9) ** 2)).toFixed(6)}`);
      text = rows.join("\n"); name = "synthetic-spectrum.csv";
      $("x-label").value = "Wavelength (nm)"; $("y-label").value = "Signal (a.u.)"; setType("line");
    }
    state.files = [{ name, raw: text, parsed: PlotData.parse(text, options()) }];
    state.synthetic = true; state.active = 0; state.importErrors = []; state.revision++;
    showDatasets();
    if (kind === "spectrum" || kind === "bar") for (const option of $("y-columns").options) option.selected = Number(option.value) > 0;
    schedule();
  }

  function axis(id, label, values, font, size, is3d) {
    const logarithmic = $("log-" + id).checked;
    const lower = $(id + "-min").value, upper = $(id + "-max").value;
    const axis = {
      title: { text: safe(label), font, standoff: size * 0.6 }, tickfont: font,
      type: logarithmic ? "log" : undefined, showline: true, linewidth: 1.5,
      linecolor: "#18251e", mirror: !is3d, ticks: "outside", ticklen: 5,
      showgrid: $("show-grid").checked, gridcolor: "#e1e7df", zeroline: false,
      automargin: true,
    };
    if (lower !== "" || upper !== "") {
      let min = Infinity, max = -Infinity;
      for (const value of values) if (typeof value === "number" && Number.isFinite(value) && (!logarithmic || value > 0)) { min = Math.min(min, value); max = Math.max(max, value); }
      const a = lower === "" ? min : Number(lower), b = upper === "" ? max : Number(upper);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a >= b) throw new Error(`${id.toUpperCase()} minimum must be smaller than maximum. Provide numeric bounds.`);
      if (logarithmic && a <= 0) throw new Error(`Logarithmic ${id.toUpperCase()} bounds must be positive.`);
      axis.range = logarithmic ? [Math.log10(a), Math.log10(b)] : [a, b];
      axis.autorange = false;
    }
    const step = numeric(id + "-step");
    if (!logarithmic && $(id + "-step").value !== "") {
      if (!Number.isFinite(step) || step <= 0) throw new Error("Tick steps must be positive.");
      axis.dtick = step; axis.tick0 = lower === "" ? 0 : Number(lower);
    }
    return axis;
  }

  async function render() {
    if (exporting) { renderAgain = true; return; }
    if (rendering) { renderAgain = true; return; }
    rendering = true;
    try {
      if (!window.Plotly) throw new Error("The plotting library did not load. Refresh the page and try again.");
      const active = state.files[state.active];
      $("empty-state").hidden = Boolean(active); $("plot").hidden = !active;
      if (!active) {
        updateLegendEditor([], false);
        state.exportReady = false; $("figure-stats").textContent = "No data loaded";
        message(state.importErrors?.join(" ") || "Load a file or try an example.", Boolean(state.importErrors?.length)); return;
      }
      const type = state.type, grid = type === "heatmap" || type === "surface", is3d = type === "3d" || type === "surface";
      const xColumn = numeric("x-column"), ys = selectedY(), zColumn = numeric("z-column");
      const xm = numeric("x-multiplier"), ym = numeric("y-multiplier");
      if (!Number.isFinite(xm) || !Number.isFinite(ym) || $("x-multiplier").value === "" || $("y-multiplier").value === "") throw new Error("Enter finite data multipliers.");
      const width = Math.max(260, Math.round($("plot").parentElement.clientWidth - 2));
      const exportWidth = numeric("export-width"), exportHeight = numeric("export-height"), dpi = numeric("export-dpi");
      if (!Number.isInteger(exportWidth) || !Number.isInteger(exportHeight) || exportWidth < 400 || exportHeight < 300 || exportWidth > 8000 || exportHeight > 8000 || exportWidth * exportHeight > 24000000) throw new Error("Export size must be 400–8000 × 300–8000 pixels, up to 24 megapixels.");
      const height = Math.round(width * exportHeight / exportWidth);
      const ptScale = width / exportWidth * dpi / 72;
      const fontSize = numeric("font-size");
      if (fontSize < 6 || fontSize > 72) throw new Error("Font size must be between 6 and 72 points.");
      const size = fontSize * ptScale;
      const family = $("font-family").value + ($("font-family").value === "Times New Roman" || $("font-family").value === "Georgia" ? ", serif" : ", sans-serif");
      const font = { family, size, color: "#111c17", weight: $("bold").checked ? 700 : 400 };
      const traces = [], legendItems = [], xValues = [], yValues = [], warnings = [...(state.importErrors || [])];
      let skipped = 0, points = 0;
      const colorscale = colorScale();
      const colorbar = { title: { text: safe($("z-label").value), font }, tickfont: font, thickness: 12, outlinewidth: 0 };
      const files = !grid && $("overlay").checked ? state.files : [active];
      if (grid) {
        let result;
        if ($("grid-format").value === "matrix") {
          const z = active.parsed.rows.map(row => row.map(value => typeof value === "number" ? value * ym : null));
          if (!z.some(row => row.some(value => value !== null))) throw new Error("The matrix contains no numeric values.");
          result = { x: active.parsed.headers.map((_, i) => i * xm), y: z.map((_, i) => i), z };
          const blank = z.reduce((sum, row) => sum + row.filter(value => value === null).length, 0);
          if (blank) warnings.push(`${blank} non-numeric or missing matrix cells left blank.`);
        } else {
          result = PlotData.grid(active.parsed.rows, xColumn, ys[0], zColumn, xm, 1, ym);
          if (result.missing) warnings.push(`${result.missing} missing grid cells left blank.`);
        }
        xValues.push(...result.x); yValues.push(...result.y);
        points = result.x.length * result.y.length;
        traces.push({ ...result, type: type === "surface" ? "surface" : "heatmap", colorscale, colorbar, connectgaps: false, hoverongaps: false, zsmooth: false });
      } else {
        if (!ys.length) throw new Error("Select at least one Y column.");
        const totalTraces = files.length * ys.length;
        let index = 0;
        for (const file of files) {
          if (file.parsed.skipped) warnings.push(`${file.name}: skipped ${file.parsed.skipped} metadata rows.`);
          if (file.parsed.ragged) warnings.push(`${file.name}: ${file.parsed.ragged} rows have a different column count; extra-column rows skipped, short rows padded.`);
          for (const yColumn of (type === "3d" ? ys.slice(0, 1) : ys)) {
            if (yColumn >= file.parsed.headers.length || xColumn >= file.parsed.headers.length || (type === "3d" && zColumn >= file.parsed.headers.length)) { warnings.push(`${file.name}: missing a selected column; skipped.`); continue; }
            const rows = [];
            file.parsed.rows.forEach((row, i) => {
              const rawX = xColumn === -1 ? i + 1 : row[xColumn];
              const x = typeof rawX === "number" ? rawX * xm : rawX;
              const y = typeof row[yColumn] === "number" ? row[yColumn] * ym : null;
              const z = type === "3d" && typeof row[zColumn] === "number" ? row[zColumn] * ym : null;
              const valid = y !== null && Number.isFinite(y) && (type === "bar" ? x !== null : typeof x === "number" && Number.isFinite(x)) && (type !== "3d" || z !== null && Number.isFinite(z)) && (!$("log-x").checked || typeof x === "number" && x > 0) && (!$("log-y").checked || y > 0);
              if (valid) rows.push({ x, y, z });
              else { skipped++; rows.push({ x, y: null, z: null }); }
            });
            if (type === "line" && $("sort-x").checked) rows.sort((a, b) => a.x - b.x);
            if ($("normalize").checked) {
              let max = 0;
              for (const row of rows) if (row.y !== null) max = Math.max(max, Math.abs(row.y));
              if (max) for (const row of rows) if (row.y !== null) row.y /= max;
            }
            const x = rows.map(row => row.x), y = rows.map(row => row.y), z = rows.map(row => row.z);
            const validCount = rows.filter(row => row.y !== null).length;
            if (!validCount) { warnings.push(`${file.name}: no valid points in ${file.parsed.headers[yColumn]}.`); continue; }
            points += validCount;
            for (let i = 0; i < rows.length; i++) if (rows[i].y !== null) { xValues.push(rows[i].x); yValues.push(rows[i].y); }
            const color = $("custom-color-enabled").checked ? $("custom-color").value : colorAt(totalTraces === 1 ? numeric("color-position") / 100 : 0.2 + 0.65 * index / Math.max(1, totalTraces - 1));
            if (!file.id) file.id = ++state.nextFileId;
            const legendKey = `${file.id}:${yColumn}`;
            const defaultName = (files.length > 1 ? file.name.replace(/\.[^.]+$/, "") + " · " : "") + file.parsed.headers[yColumn];
            const name = safe(state.legendNames.get(legendKey) || defaultName);
            legendItems.push({ key: legendKey, defaultName, color });
            const marker = { size: numeric("marker-size") * ptScale, color, opacity: 0.9 };
            const line = { width: numeric("line-width") * ptScale, color, dash: $("line-dash").value };
            if (type === "bar") traces.push({ type: "bar", x, y, name, marker: { color }, opacity: 0.95 });
            else if (type === "3d") traces.push({ type: "scatter3d", x, y, z, mode: "markers", name, marker: { ...marker, color: z, colorscale, colorbar, showscale: true } });
            else traces.push({ type: "scatter", mode: type === "line" ? ($("line-markers").checked ? "lines+markers" : "lines") : "markers", x, y, name, line, marker, connectgaps: false });
            index++;
          }
        }
      }
      if (!traces.length) throw new Error("No plottable data with the selected columns and axis settings.");
      updateLegendEditor(legendItems, grid);
      if (points > 200000 && !grid) throw new Error("More than 200,000 plotted points. Select fewer columns or split the file.");
      if (skipped) warnings.push(`${skipped.toLocaleString()} invalid, missing, or non-positive log-axis points excluded; line gaps preserved.`);
      const xaxis = axis("x", $("x-label").value, xValues, font, size, is3d);
      const yaxis = axis("y", $("y-label").value, yValues, font, size, is3d);
      const layout = {
        width, height, autosize: false, font,
        title: { text: safe($("plot-title").value), font, x: 0.5, automargin: true },
        paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff",
        margin: { l: Math.max(38, size * 3), r: grid || type === "3d" ? Math.max(65, size * 3) : 22, b: Math.max(50, size * 3.2), t: $("plot-title").value ? Math.max(40, size * 2.4) : 25, pad: 3 },
        showlegend: $("show-legend").checked && !grid,
        legend: { font: { ...font, size: size * 0.8 }, x: 1, xanchor: "right", y: 1, bgcolor: "rgba(255,255,255,0.8)", borderwidth: 0 },
        barmode: "group", xaxis, yaxis,
        uirevision: `${state.type}-${state.revision}-${$("x-min").value}-${$("x-max").value}-${$("y-min").value}-${$("y-max").value}-${$("log-x").checked}-${$("log-y").checked}`,
      };
      if (is3d) layout.scene = { xaxis, yaxis, zaxis: { title: { text: safe($("z-label").value), font }, tickfont: font, showgrid: $("show-grid").checked, backgroundcolor: "#ffffff" }, aspectmode: "auto", bgcolor: "#ffffff" };
      $("plot").style.minHeight = "0";
      await Plotly.react($("plot"), traces, layout, { displaylogo: false, responsive: false, scrollZoom: false, modeBarButtonsToRemove: ["toImage", "sendDataToCloud"], showTips: false });
      state.exportReady = true;
      $("figure-kind").textContent = ({ line: "LINE PLOT", scatter: "SCATTER PLOT", bar: "BAR CHART", heatmap: "HEATMAP", "3d": "3D SCATTER", surface: "3D SURFACE" })[type];
      $("figure-stats").textContent = `${points.toLocaleString()} ${grid ? "cells" : "points"} · ${traces.length} ${traces.length === 1 ? "series" : "series"}`;
      $("color-ramp").style.background = `linear-gradient(90deg, ${palette().join(",")})`;
      message(warnings.length ? warnings.join(" ") : state.synthetic ? "Synthetic example data. Replace with your own file whenever you’re ready." : "Local data · no smoothing or interpolation · ready to export.");
    } catch (error) {
      state.exportReady = false;
      message(error.message, true);
    } finally {
      rendering = false;
      document.querySelectorAll(".export").forEach(button => button.disabled = !state.exportReady);
      if (renderAgain) { renderAgain = false; schedule(); }
    }
  }

  async function exportImage(format) {
    if (exporting) return;
    clearTimeout(renderTimer);
    while (rendering) await new Promise(resolve => setTimeout(resolve, 25));
    await render();
    if (!state.exportReady) return;
    exporting = true;
    document.querySelectorAll(".export").forEach(button => button.disabled = true);
    try {
      const width = numeric("export-width"), height = numeric("export-height"), dpi = numeric("export-dpi");
      message(`Preparing ${format.toUpperCase()} · ${width} × ${height} pixels…`);
      const graph = $("plot"), plotWidth = graph._fullLayout.width, plotHeight = graph._fullLayout.height;
      const url = await Plotly.toImage(graph, { format: "png", width: plotWidth, height: plotHeight, scale: width / plotWidth });
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("Could not render the figure.")); image.src = url; });
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d"); context.fillStyle = "#ffffff"; context.fillRect(0, 0, width, height); context.drawImage(image, 0, 0, width, height);
      const blob = await PlotExport.fromCanvas(canvas, format, dpi);
      const objectUrl = URL.createObjectURL(blob), anchor = document.createElement("a");
      const name = ($("export-name").value.trim() || "my-figure").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\.(png|tiff?|jpe?g)$/i, "");
      anchor.href = objectUrl; anchor.download = name + "." + (format === "jpeg" ? "jpg" : format === "tiff" ? "tiff" : "png");
      document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
      message(`Downloaded ${format.toUpperCase()} · ${width} × ${height} pixels · ${dpi} DPI.`);
    } catch (error) { message(`Export failed: ${error.message}`, true); }
    finally {
      exporting = false;
      document.querySelectorAll(".export").forEach(button => button.disabled = !state.exportReady);
      if (renderAgain) { renderAgain = false; schedule(); }
    }
  }

  document.querySelectorAll(".plot-tab").forEach(button => button.addEventListener("click", () => setType(button.dataset.type)));
  $("grid-format").addEventListener("change", () => setType(state.type));
  $("file-input").addEventListener("change", event => loadFiles([...event.target.files]));
  for (const event of ["dragenter", "dragover"]) $("dropzone").addEventListener(event, e => { e.preventDefault(); $("dropzone").classList.add("dragover"); });
  for (const event of ["dragleave", "drop"]) $("dropzone").addEventListener(event, e => { e.preventDefault(); $("dropzone").classList.remove("dragover"); });
  $("dropzone").addEventListener("drop", event => loadFiles([...event.dataTransfer.files]));
  $("load-example").addEventListener("click", () => demo($("example").value));
  $("clear-data").addEventListener("click", () => { state.files = []; state.active = 0; state.synthetic = false; state.importErrors = []; showDatasets(); schedule(); });
  $("reparse").addEventListener("click", () => {
    try {
      const parsed = state.files.map(file => PlotData.parse(file.raw, options()));
      state.files.forEach((file, i) => file.parsed = parsed[i]); state.importErrors = []; state.revision++; showDatasets(); schedule();
    } catch (error) { message(error.message, true); }
  });
  $("nm-preset").addEventListener("click", () => { $("x-multiplier").value = "1e9"; $("x-label").value = "Wavelength (nm)"; state.revision++; schedule(); });
  $("publication-preset").addEventListener("click", () => { $("font-family").value = "Arial"; $("font-size").value = "30"; $("bold").checked = true; $("line-width").value = "5"; $("colormap").value = "Viridis"; $("color-position").value = "65"; $("custom-color-enabled").checked = false; schedule(); });
  $("reset-view").addEventListener("click", () => { state.revision++; schedule(); });
  $("reset-legend").addEventListener("click", () => {
    for (const item of currentLegendItems) state.legendNames.delete(item.key);
    legendSignature = ""; schedule();
  });
  document.querySelectorAll(".style-panel input,.style-panel select,.data-transforms input,#x-column,#y-columns,#z-column,#overlay").forEach(input => input.addEventListener("input", () => { if (["x-column", "y-columns", "z-column", "x-multiplier", "y-multiplier", "normalize"].includes(input.id)) state.revision++; schedule(); }));
  document.querySelectorAll(".export").forEach(button => button.addEventListener("click", () => exportImage(button.dataset.format)));
  let lastWidth = 0;
  new ResizeObserver(entries => { const width = Math.round(entries[0].contentRect.width); if (width !== lastWidth) { lastWidth = width; schedule(); } }).observe($("plot").parentElement);
  demo("spectrum");
})();
