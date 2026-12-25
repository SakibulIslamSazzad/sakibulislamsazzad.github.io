/* Baseline RGB TIFF encoding and pixel-density metadata; no server required. */
(function (root) {
  "use strict";
  function tiff(rgba, width, height, dpi = 300) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 24000000) {
      throw new Error("TIFF dimensions must be positive integers, up to 24 megapixels.");
    }
    if (rgba.length !== width * height * 4) throw new Error("Pixel buffer size does not match the TIFF dimensions.");
    const count = 14;
    const bitsOffset = 8 + 2 + count * 12 + 4;
    const xResolution = bitsOffset + 6;
    const yResolution = xResolution + 8;
    const pixelOffset = yResolution + 8;
    const bytes = new Uint8Array(pixelOffset + width * height * 3);
    const view = new DataView(bytes.buffer);
    bytes[0] = 73; bytes[1] = 73;
    view.setUint16(2, 42, true); view.setUint32(4, 8, true);
    view.setUint16(8, count, true);
    const entries = [
      [256, 4, 1, width], [257, 4, 1, height], [258, 3, 3, bitsOffset],
      [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, pixelOffset],
      [274, 3, 1, 1], [277, 3, 1, 3], [278, 4, 1, height],
      [279, 4, 1, width * height * 3], [282, 5, 1, xResolution],
      [283, 5, 1, yResolution], [284, 3, 1, 1], [296, 3, 1, 2],
    ];
    entries.forEach(([tag, type, n, value], i) => {
      const offset = 10 + i * 12;
      view.setUint16(offset, tag, true); view.setUint16(offset + 2, type, true);
      view.setUint32(offset + 4, n, true);
      if (type === 3 && n === 1) view.setUint16(offset + 8, value, true);
      else view.setUint32(offset + 8, value, true);
    });
    for (let i = 0; i < 3; i++) view.setUint16(bitsOffset + i * 2, 8, true);
    for (const offset of [xResolution, yResolution]) {
      view.setUint32(offset, dpi, true); view.setUint32(offset + 4, 1, true);
    }
    for (let i = 0, j = pixelOffset; i < rgba.length; i += 4) {
      const alpha = rgba[i + 3] / 255;
      for (let channel = 0; channel < 3; channel++) bytes[j++] = Math.round(rgba[i + channel] * alpha + 255 * (1 - alpha));
    }
    return bytes;
  }

  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ -1) >>> 0;
  }

  function pngDensity(bytes, dpi) {
    const chunk = new Uint8Array(21), view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    chunk.set([112, 72, 89, 115], 4); // pHYs
    const density = Math.round(dpi / 0.0254);
    view.setUint32(8, density); view.setUint32(12, density); chunk[16] = 1;
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const chunks = [bytes.subarray(0, 8)];
    const input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let offset = 8; offset < bytes.length;) {
      const length = input.getUint32(offset);
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      if (type !== "pHYs") chunks.push(bytes.subarray(offset, offset + length + 12));
      if (type === "IHDR") chunks.push(chunk);
      offset += length + 12;
    }
    return new Blob(chunks, { type: "image/png" });
  }

  function jpegDensity(bytes, dpi) {
    // Add a JFIF density marker if the canvas encoder did not provide one.
    let result = bytes;
    if (!(bytes[2] === 255 && bytes[3] === 224 && String.fromCharCode(...bytes.subarray(6, 10)) === "JFIF")) {
      const marker = new Uint8Array([255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
      result = new Uint8Array(bytes.length + marker.length);
      result.set(bytes.subarray(0, 2)); result.set(marker, 2); result.set(bytes.subarray(2), 20);
    } else result = bytes.slice();
    result[13] = 1;
    const view = new DataView(result.buffer);
    view.setUint16(14, dpi); view.setUint16(16, dpi);
    return new Blob([result], { type: "image/jpeg" });
  }

  async function fromCanvas(canvas, format, dpi) {
    if (format === "tiff") {
      const rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      return new Blob([tiff(rgba, canvas.width, canvas.height, dpi)], { type: "image/tiff" });
    }
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("The browser could not encode this image.")), `image/${format}`, 0.98));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return format === "png" ? pngDensity(bytes, dpi) : jpegDensity(bytes, dpi);
  }

  const api = { tiff, crc32, pngDensity, jpegDensity, fromCanvas };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PlotExport = api;
})(typeof globalThis === "undefined" ? window : globalThis);
