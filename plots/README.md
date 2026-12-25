# Plots

A build-free, client-side scientific plotting tool at `/plots/`.

## Features

- Line, scatter, grouped bar, heatmap, 3D scatter and 3D surface plots.
- Local TXT, CSV, TSV and DAT import; multiple files and multiple Y columns.
- Comma, tab, semicolon, whitespace and pipe delimiters, optional headers, quoted CSV fields, scientific/Fortran notation, UTF-8 and BOM-marked UTF-16.
- Instrument metadata can be handled with automatic detection or explicit line skipping. Arbitrary binary/proprietary formats are not supported.
- Numeric matrices or rectangular X/Y/Z grids for heatmaps and surfaces. Duplicate coordinates are rejected; missing cells remain empty. There is no interpolation.
- Arial, Times New Roman and other installed fonts; font size in print points, bold, labels, tick spacing, log axes, limits, data scaling and optional normalization.
- A Legend section with a show/hide checkbox and one custom name per plotted series. Names remain attached to their file and Y column when selecting columns, overlaying files or changing between line, scatter and bar plots. Blank fields restore automatic names; Reset legend names clears names for the displayed series. Heatmaps and surfaces use the existing colorbar label instead.
- Viridis, Jet, Plasma, Inferno, Magma, Cividis, Turbo, RdBu, Blues and Greys. A single custom color is also available.
- PNG, baseline uncompressed RGB TIFF and JPEG downloads, with pixel dimensions and 150/300/600 DPI density metadata. TIFF encoding is implemented locally in `export.js`.
- Export rendering scales font sizes and line widths from points at the chosen DPI. Large exports are capped at 24 megapixels.

## Data privacy

Files are read with the browser File API and are not transmitted or persisted. The plotting dependency is vendored locally; no external fonts, analytics or remote processing are loaded by this page. Example datasets are synthetic and contain no experimental data. Closing or refreshing the page clears the imported data.

Limits: 10 files, 20 MB per file, 200,000 rows / 2 million cells per table; grids up to 1 million cells and ordinary plots up to 200,000 plotted points. These limits keep browser memory use bounded. Large TIFF files are expected because they are lossless and uncompressed.

Fonts must be installed on the user's operating system; unavailable fonts fall back to a browser default. 3D plots require browser WebGL support. Zoom and camera changes are retained in exported figures.

## Development

Serve the repository root with any static HTTP server, then visit `/plots/`. No build or package installation is necessary. The tool also works by opening `index.html` directly in most browsers.

The existing portfolio links to this tool through its primary navigation. GitHub Pages serves `plots/index.html` automatically at `/plots/` (and redirects `/plots` to it).

Parser and TIFF tests: `node plots/tests/core.test.cjs`.

## Dependency

Plotly.js 3.3.0, distributed under the MIT license. The full bundle is included to support both 2D and 3D plots. See `vendor/PLOTLY-LICENSE.txt`.

- [Plotly static image export](https://plotly.com/javascript/static-image-export/)
- [Plotly font settings](https://plotly.com/javascript/reference/layout/#layout-font)

Core parsing and TIFF/pixel-density utilities have no third-party dependencies.
