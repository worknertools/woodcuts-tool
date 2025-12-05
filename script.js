/* --- Woodcut Tool JavaScript (High Performance Version) --- */

// ==========================================
// 1. Perlin 噪声辅助类和函数 (保持不变，用于粗糙纹理生成)
// ==========================================
class Vector2 {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }
  dot(other) {
    return this.x * other.x + this.y * other.y;
  }}

function Shuffle(arrayToShuffle) {
  for (let e = arrayToShuffle.length - 1; e > 0; e--) {
    const index = Math.round(Math.random() * (e - 1));
    const temp = arrayToShuffle[e];
    arrayToShuffle[e] = arrayToShuffle[index];
    arrayToShuffle[index] = temp;
  }
}
function MakePermutation() {
  const permutation = [];
  for (let i = 0; i < 256; i++) {
    permutation.push(i);
  }
  Shuffle(permutation);
  for (let i = 0; i < 256; i++) {
    permutation.push(permutation[i]);
  }
  return permutation;
}
const Permutation = MakePermutation();
function GetConstantVector(v) {
  const h = v & 3;
  if (h === 0) return new Vector2(1.0, 1.0);else
  if (h === 1) return new Vector2(-1.0, 1.0);else
  if (h === 2) return new Vector2(-1.0, -1.0);else
  return new Vector2(1.0, -1.0);
}
function Fade(t) {
  return ((6 * t - 15) * t + 10) * t * t * t;
}
function Lerp(t, a1, a2) {
  return a1 + t * (a2 - a1);
}
function Noise2D(x, y) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const topRight = new Vector2(xf - 1.0, yf - 1.0);
  const topLeft = new Vector2(xf, yf - 1.0);
  const bottomRight = new Vector2(xf - 1.0, yf);
  const bottomLeft = new Vector2(xf, yf);
  const valueTopRight = Permutation[Permutation[X + 1] + Y + 1];
  const valueTopLeft = Permutation[Permutation[X] + Y + 1];
  const valueBottomRight = Permutation[Permutation[X + 1] + Y];
  const valueBottomLeft = Permutation[Permutation[X] + Y];
  const dotTopRight = topRight.dot(GetConstantVector(valueTopRight));
  const dotTopLeft = topLeft.dot(GetConstantVector(valueTopLeft));
  const dotBottomRight = bottomRight.dot(GetConstantVector(valueBottomRight));
  const dotBottomLeft = bottomLeft.dot(GetConstantVector(valueBottomLeft));
  const u = Fade(xf);
  const v = Fade(yf);
  return Lerp(u, Lerp(v, dotBottomLeft, dotTopLeft), Lerp(v, dotBottomRight, dotTopRight));
}

// ==========================================
// 2. 核心逻辑与 DOM
// ==========================================
function getEl(id) {
  const el = document.getElementById(id);
  // 简单的空对象保护，防止报错
  if (!el) return { addEventListener: () => {}, style: {}, classList: { add: () => {}, remove: () => {} }, getContext: () => ({}), value: '' };
  return el;
}

// --- DOM Elements ---
const imageUpload = getEl('imageUpload');
const contentImg = getEl('contentImage');
const uploadArea = getEl('uploadArea');
const uploadPlaceholder = getEl('uploadPlaceholder');
const downloadPngButton = getEl('downloadPng');
const downloadJpgButton = getEl('downloadJpg');
const downloadSvgButton = getEl('downloadSvg');
const resetSettingsButton = getEl('resetSettings');
const thresholdSlider = getEl('threshold');
const thresholdValue = getEl('thresholdValue');
const edgeSlider = getEl('edgeStrength');
const edgeValue = getEl('edgeValue');
const smoothnessSlider = getEl('smoothness');
const smoothnessValue = getEl('smoothnessValue');
const detailSlider = getEl('detailLevel');
const detailValue = getEl('detailValue');
const backgroundColorInput = getEl('backgroundColor');
const foregroundColorInput = getEl('foregroundColor');
const bgDisplay = getEl('bgDisplay');
const fgDisplay = getEl('fgDisplay');
const styledCanvas = getEl('styledCanvas');
const originalCanvas = getEl('originalCanvas');
const colorPaletteSelect = getEl('colorPalette');
const stylePresetSelect = getEl('stylePreset');
const canvasStage = getEl('canvasStage');

// --- Constants & State ---
const DEFAULT_BG = '#ffffff';
const DEFAULT_FG = '#53565c';
const DEFAULT_PALETTE = 'classic';
const DEFAULT_STYLE = 'graphic';

let selectedBgColor = DEFAULT_BG;
let selectedFgColor = DEFAULT_FG;
let originalImageData = null; // 预览用的低分辨率数据
let fullImageData = null; // 原始高分辨率数据 (仅在导出时使用)
let maskData = null;
let updateScheduled = false;
let currentAspectRatio = '3:4';

// === 【性能优化关键变量：缓存池】 ===
let cachedBlurredData = null; // 缓存高斯模糊后的数据
let cachedSobelData = null; // 缓存边缘检测后的数据
let cachedIntegralImage = null; // 缓存积分图 (用于极速阈值计算)
let lastSmoothness = -1; // 记录上次的平滑度
let lastEdgeStrength = -1; // 记录上次的边缘强度

const MAX_EXPORT_DIM = 4096;
const MAX_PREVIEW_DIM = 800; // 限制预览分辨率以保证 60fps 流畅度

const colorPalettes = {
  classic: { bg: '#ffffff', fg: '#53565c' },
  'red-black': { bg: '#f5e6d3', fg: '#8b0000' },
  'blue-ochre': { bg: '#e8d5b7', fg: '#1e3a5f' },
  'green-sepia': { bg: '#ede5d8', fg: '#3a5f3a' },
  'chinese-red': { bg: '#f0e7d8', fg: '#c8102e' },
  'prussian-blue': { bg: '#e8e4d9', fg: '#003153' },
  'earth-tones': { bg: '#e9dcc9', fg: '#5d4e37' },
  'japanese-indigo': { bg: '#f0ece2', fg: '#264348' } };


const stylePresets = {
  graphic: { threshold: 50, edge: 3.0, smoothness: 30, detail: 50 },
  'vans-style': { threshold: 55, edge: 4.0, smoothness: 20, detail: 60 },
  'roche-style': { threshold: 47, edge: 2.5, smoothness: 40, detail: 45 },
  'rough-woodcut': { threshold: 51, edge: 5.0, smoothness: 10, detail: 30 } };


let scale = 1;
let dx = 0;
let dy = 0;
let isDragging = false;
let lastX, lastY;
let offscreenCanvas = document.createElement('canvas');
let offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });

// --- UI Updates ---
function updateUIValues() {
  if (thresholdSlider.id) thresholdValue.textContent = thresholdSlider.value;
  if (edgeSlider.id) edgeValue.textContent = edgeSlider.value;
  if (smoothnessSlider.id) smoothnessValue.textContent = smoothnessSlider.value;
  if (detailSlider.id) detailValue.textContent = detailSlider.value;
}

function updateCustomPickerVisuals() {
  if (backgroundColorInput.id && bgDisplay.id) {
    bgDisplay.style.backgroundColor = backgroundColorInput.value;
  }
  if (foregroundColorInput.id && fgDisplay.id) {
    fgDisplay.style.backgroundColor = foregroundColorInput.value;
  }
}

function updateCanvasBackground() {
  if (canvasStage.id) {
    canvasStage.style.backgroundColor = selectedBgColor;
  }
}

function calculateFitScale() {
  if (!offscreenCanvas.width || !offscreenCanvas.height) return 1;
  const imageW = offscreenCanvas.width;
  const imageH = offscreenCanvas.height;
  const canvasW = canvasStage.clientWidth;
  const canvasH = canvasStage.clientHeight;
  return Math.min(canvasW / imageW, canvasH / imageH);
}

function updateCanvasRatio() {
  if (!canvasStage.id) return;
  const ratio = currentAspectRatio;
  if (ratio === '4:3') {
    canvasStage.style.aspectRatio = '4 / 3';
    canvasStage.style.maxHeight = '65vh';
    canvasStage.style.maxWidth = 'calc(65vh * 1.333)';
  } else if (ratio === '1:1') {
    canvasStage.style.aspectRatio = '1 / 1';
    canvasStage.style.maxHeight = '80vh';
    canvasStage.style.maxWidth = '80vh';
  } else {
    canvasStage.style.aspectRatio = '3 / 4';
    canvasStage.style.maxHeight = '90vh';
    canvasStage.style.maxWidth = 'calc(90vh * 0.75)';
  }
  if (originalImageData) {
    scale = calculateFitScale();
    dx = 0;
    dy = 0;
  }
  updateDisplay();
}

function clearCache() {
  cachedBlurredData = null;
  cachedSobelData = null;
  cachedIntegralImage = null;
  lastSmoothness = -1;
  lastEdgeStrength = -1;
}

function resetParametersToDefault() {
  selectedBgColor = DEFAULT_BG;
  selectedFgColor = DEFAULT_FG;
  if (colorPaletteSelect.id) colorPaletteSelect.value = DEFAULT_PALETTE;
  if (stylePresetSelect.id) stylePresetSelect.value = DEFAULT_STYLE;

  const defaultPreset = stylePresets[DEFAULT_STYLE];
  if (defaultPreset) {
    thresholdSlider.value = defaultPreset.threshold;
    edgeSlider.value = defaultPreset.edge;
    smoothnessSlider.value = defaultPreset.smoothness;
    detailSlider.value = defaultPreset.detail;
  }
  if (backgroundColorInput.id) backgroundColorInput.value = DEFAULT_BG;
  if (foregroundColorInput.id) foregroundColorInput.value = DEFAULT_FG;

  clearCache(); // 重置参数时清空缓存

  updateUIValues();
  updateCustomPickerVisuals();
  updateCanvasBackground();
}

// --- 核心优化：渲染调度器 ---
// 使用 requestAnimationFrame 保证 UI 响应优先，避免卡顿
function scheduleUpdate(recomputeMask) {
  if (updateScheduled) return;
  updateScheduled = true;
  requestAnimationFrame(() => {
    updateScheduled = false;
    if (originalImageData) {
      applyWoodcutEffect(recomputeMask);
    }
  });
}

function hexToRgb(hex) {
  const normalized = hex.replace('#', '');
  const bigint = parseInt(normalized, 16);
  return {
    r: bigint >> 16 & 255,
    g: bigint >> 8 & 255,
    b: bigint & 255 };

}

// --- Event Listeners ---
if (uploadArea.id) {
  uploadArea.addEventListener('click', () => imageUpload.click());
  uploadArea.addEventListener('dragover', e => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });
  uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
  uploadArea.addEventListener('drop', e => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    handleFile(e.dataTransfer.files && e.dataTransfer.files[0]);
  });
}
if (imageUpload.id) {
  imageUpload.addEventListener('change', e => {
    handleFile(e.target.files && e.target.files[0]);
    e.target.value = '';
  });
}

function handleFile(file) {
  if (file && file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = event => {
      const img = new Image();
      img.onload = () => {
        contentImg.src = event.target.result;
        contentImg.style.display = 'block';
        uploadPlaceholder.style.display = 'none';
        uploadArea.classList.remove('empty');
        resetParametersToDefault();
        processImage(img);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }
}

document.querySelectorAll('.ratio-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.ratio-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentAspectRatio = btn.dataset.ratio;
    updateCanvasRatio();
  });
});

if (colorPaletteSelect.id) {
  colorPaletteSelect.addEventListener('change', e => {
    const palette = colorPalettes[e.target.value];
    if (palette) {
      selectedBgColor = palette.bg;
      selectedFgColor = palette.fg;
      updateCanvasBackground();
      scheduleUpdate(false);
    }
  });
}

if (stylePresetSelect.id) {
  stylePresetSelect.addEventListener('change', e => {
    const preset = stylePresets[e.target.value];
    if (preset) {
      thresholdSlider.value = preset.threshold;
      edgeSlider.value = preset.edge;
      smoothnessSlider.value = preset.smoothness;
      detailSlider.value = preset.detail;
      updateUIValues();
      // 预设改变需要重算
      scheduleUpdate(true);
    }
  });
}

document.querySelectorAll('.color-swatch').forEach(swatch => {
  swatch.addEventListener('click', e => {
    e.stopPropagation();
    const color = swatch.getAttribute('data-color');
    const target = swatch.getAttribute('data-for');
    if (!color || !target) return;

    if (target === 'bg') {
      selectedBgColor = color;
      updateCanvasBackground();
    } else if (target === 'fg') {
      selectedFgColor = color;
    }
    scheduleUpdate(false);
  });
});

if (backgroundColorInput.id) {
  backgroundColorInput.addEventListener('input', e => {
    selectedBgColor = e.target.value;
    updateCustomPickerVisuals();
    updateCanvasBackground();
    scheduleUpdate(false);
  });
}

if (foregroundColorInput.id) {
  foregroundColorInput.addEventListener('input', e => {
    selectedFgColor = e.target.value;
    updateCustomPickerVisuals();
    scheduleUpdate(false);
  });
}

// 实时响应滑块
function onSliderInput() {
  updateUIValues();
  scheduleUpdate(true);
}

[thresholdSlider, edgeSlider, smoothnessSlider, detailSlider].forEach(slider => {
  if (slider.id) {
    slider.addEventListener('input', onSliderInput);
  }
});

if (resetSettingsButton.id) {
  resetSettingsButton.addEventListener('click', () => {
    const currentRatio = currentAspectRatio;
    resetParametersToDefault();
    currentAspectRatio = currentRatio;
    document.querySelectorAll('.ratio-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.ratio === currentRatio);
    });
    updateCanvasRatio();

    originalImageData = null;
    fullImageData = null;
    maskData = null;
    clearCache();

    contentImg.src = '';
    contentImg.style.display = 'none';
    uploadPlaceholder.style.display = 'flex';
    uploadArea.classList.add('empty');
    const ctx = styledCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, styledCanvas.width, styledCanvas.height);
    offscreenCanvas.width = 0;
    offscreenCanvas.height = 0;
    updateCanvasBackground();
    scale = 1;dx = 0;dy = 0;
  });
}

// --- Preview Logic ---
function processImage(img) {
  // 1. 保存全尺寸图像，仅供导出使用
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = img.width;
  tempCanvas.height = img.height;
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.drawImage(img, 0, 0);
  fullImageData = tempCtx.getImageData(0, 0, img.width, img.height);

  // 2. 创建优化的预览图像 (限制分辨率)
  let previewWidth = img.width;
  let previewHeight = img.height;
  if (img.width > MAX_PREVIEW_DIM || img.height > MAX_PREVIEW_DIM) {
    const ratio = img.width / img.height;
    if (ratio > 1) {
      previewWidth = MAX_PREVIEW_DIM;
      previewHeight = Math.round(img.height * MAX_PREVIEW_DIM / img.width);
    } else {
      previewHeight = MAX_PREVIEW_DIM;
      previewWidth = Math.round(img.width * MAX_PREVIEW_DIM / img.height);
    }
  }
  const ctx = originalCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  originalCanvas.width = previewWidth;
  originalCanvas.height = previewHeight;
  ctx.drawImage(img, 0, 0, previewWidth, previewHeight);
  originalImageData = ctx.getImageData(0, 0, previewWidth, previewHeight);

  maskData = null;
  clearCache();
  dx = 0;dy = 0;

  applyWoodcutEffect(true);
  scale = calculateFitScale();
  updateDisplay();
}

// --- 【核心函数】应用木刻效果 (带缓存与优化) ---
function applyWoodcutEffect(recomputeMask = true) {
  if (!originalImageData) return;

  if (recomputeMask || !maskData) {
    const threshold = parseInt(thresholdSlider.value, 10);
    const edgeStrength = parseFloat(edgeSlider.value);
    const smoothness = parseInt(smoothnessSlider.value, 10);
    const detailLevel = parseInt(detailSlider.value, 10);
    const width = originalImageData.width;
    const height = originalImageData.height;

    // 1. 高斯模糊 (最耗时步骤)
    // 策略：如果“平滑度”未变且有缓存，直接跳过计算
    if (smoothness !== lastSmoothness || !cachedBlurredData) {
      cachedBlurredData = applyGaussianBlur(originalImageData.data, width, height, Math.floor(smoothness / 10));
      lastSmoothness = smoothness;
      cachedSobelData = null; // 模糊层变了，Sobel 必须作废重算
    }

    // 2. 边缘检测
    // 策略：如果“边缘强度”未变且 Sobel 缓存有效，直接跳过
    if (edgeStrength !== lastEdgeStrength || !cachedSobelData) {
      cachedSobelData = applySobel(cachedBlurredData, width, height, edgeStrength);
      lastEdgeStrength = edgeStrength;
      cachedIntegralImage = null; // 图像基础变了，积分图必须作废重算
    }

    // 3. 积分图计算 (O(N) 复杂度，只需一次)
    // 用于加速后续的自适应阈值计算
    if (!cachedIntegralImage) {
      cachedIntegralImage = computeIntegralImage(cachedSobelData, width, height);
    }

    // 4. 自适应阈值 (O(1) 复杂度 - 极速)
    // 即使拖动“细节”或“阈值”滑块，计算也是瞬间完成
    let processedData = applyFastAdaptiveThreshold(cachedSobelData, cachedIntegralImage, width, height, threshold, detailLevel);

    // 5. 形态学处理 (简单去噪)
    processedData = applyMorphology(processedData, width, height, 'open', 1);

    maskData = processedData;
  }

  if (!maskData) return;

  // 渲染：Mask -> RGBA
  const width = originalImageData.width;
  const height = originalImageData.height;
  const fgRgb = hexToRgb(selectedFgColor);

  if (offscreenCanvas.width !== width || offscreenCanvas.height !== height) {
    offscreenCanvas.width = width;
    offscreenCanvas.height = height;
  }
  const outputData = offscreenCtx.createImageData(width, height);
  const isRoughStyle = stylePresetSelect.value === 'rough-woodcut';

  if (isRoughStyle) {
    // 粗糙纹理模式 (需要噪点计算，较慢，但已尽可能优化)
    const detailLevel = parseInt(detailSlider.value, 10) || 30;
    const textureScale = 60 / Math.max(1, detailLevel);
    const inkFactor = 0.05;
    for (let i = 0; i < maskData.length; i += 4) {
      const idx = i / 4;
      const x = idx % width;
      const y = Math.floor(idx / width);

      const isMaskBlack = maskData[i] < 128;
      const woodcutNoise = (Noise2D(x / textureScale, y / textureScale) + 1) / 2;
      let isInk = false;

      if (isMaskBlack) {
        if (Math.random() > inkFactor * 0.5) isInk = true;
        if (woodcutNoise > 0.85 && Math.random() < 0.3) isInk = false;
      } else {
        if (woodcutNoise > 0.92 && Math.random() < 0.1) isInk = true;
      }

      if (isInk) {
        outputData.data[i] = fgRgb.r;
        outputData.data[i + 1] = fgRgb.g;
        outputData.data[i + 2] = fgRgb.b;
        outputData.data[i + 3] = 255;
      } else {
        outputData.data[i + 3] = 0;
      }
    }
  } else {
    // 平滑/纯色模式 (极速渲染)
    // 使用 Uint32Array 一次写入像素，提高性能
    const buf32 = new Uint32Array(outputData.data.buffer);
    const fgColorInt = 255 << 24 | fgRgb.b << 16 | fgRgb.g << 8 | fgRgb.r; // Little Endian

    for (let i = 0; i < maskData.length; i += 4) {
      if (maskData[i] < 128) {
        buf32[i / 4] = fgColorInt;
      } else {
        buf32[i / 4] = 0;
      }
    }
  }
  offscreenCtx.putImageData(outputData, 0, 0);
  updateDisplay();
}

function updateDisplay() {
  if (!styledCanvas) return;
  const w = canvasStage.clientWidth;
  const h = canvasStage.clientHeight;
  if (styledCanvas.width !== w || styledCanvas.height !== h) {
    styledCanvas.width = w;
    styledCanvas.height = h;
  }
  const ctx = styledCanvas.getContext('2d');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.clearRect(0, 0, w, h);
  if (!offscreenCanvas.width) return;
  ctx.save();
  ctx.translate(w / 2 + dx, h / 2 + dy);
  ctx.scale(scale, scale);
  ctx.translate(-offscreenCanvas.width / 2, -offscreenCanvas.height / 2);
  ctx.drawImage(offscreenCanvas, 0, 0);
  ctx.restore();
}

// --- Image Processing Algorithms ---

function applyGaussianBlur(data, w, h, r) {
  if (r < 1) return new Uint8ClampedArray(data);
  const output = new Uint8ClampedArray(data.length);
  const size = r * 2 + 1;
  const kernel = new Float32Array(size);
  const sigma = r / 2;
  let sum = 0;
  // 生成高斯核
  for (let i = 0; i < size; i++) {
    const x = i - r;
    kernel[i] = Math.exp(-(x * x) / (2 * sigma * sigma));
    sum += kernel[i];
  }
  for (let i = 0; i < size; i++) kernel[i] /= sum;

  // 两步分离高斯模糊 (Two-pass Gaussian Blur) - 比单步快得多
  const temp = new Float32Array(data.length);

  // Pass 1: Horizontal
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let tr = 0,tg = 0,tb = 0;
      for (let k = -r; k <= r; k++) {
        const px = Math.min(w - 1, Math.max(0, x + k));
        const idx = (y * w + px) * 4;
        const weight = kernel[k + r];
        tr += data[idx] * weight;
        tg += data[idx + 1] * weight;
        tb += data[idx + 2] * weight;
      }
      const i = (y * w + x) * 4;
      temp[i] = tr;temp[i + 1] = tg;temp[i + 2] = tb;temp[i + 3] = data[i + 3];
    }
  }
  // Pass 2: Vertical
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let tr = 0,tg = 0,tb = 0;
      for (let k = -r; k <= r; k++) {
        const py = Math.min(h - 1, Math.max(0, y + k));
        const idx = (py * w + x) * 4;
        const weight = kernel[k + r];
        tr += temp[idx] * weight;
        tg += temp[idx + 1] * weight;
        tb += temp[idx + 2] * weight;
      }
      const i = (y * w + x) * 4;
      output[i] = tr;output[i + 1] = tg;output[i + 2] = tb;output[i + 3] = temp[i + 3];
    }
  }
  return output;
}

function applySobel(data, w, h, str) {
  const output = new Uint8ClampedArray(data.length);
  const w4 = w * 4;

  for (let y = 1; y < h - 1; y++) {
    const rowOffset = y * w4;
    const prevRow = rowOffset - w4;
    const nextRow = rowOffset + w4;

    for (let x = 1; x < w - 1; x++) {
      const i = rowOffset + x * 4;

      // 使用简化的亮度计算来加速：L = 0.3r + 0.59g + 0.11b
      const getLuma = idx => data[idx] * 0.3 + data[idx + 1] * 0.59 + data[idx + 2] * 0.11;

      const tl = getLuma(prevRow + (x - 1) * 4);
      const tc = getLuma(prevRow + x * 4);
      const tr = getLuma(prevRow + (x + 1) * 4);

      const cl = getLuma(rowOffset + (x - 1) * 4);
      const cr = getLuma(rowOffset + (x + 1) * 4);

      const bl = getLuma(nextRow + (x - 1) * 4);
      const bc = getLuma(nextRow + x * 4);
      const br = getLuma(nextRow + (x + 1) * 4);

      const px = tr + 2 * cr + br - (tl + 2 * cl + bl);
      const py = bl + 2 * bc + br - (tl + 2 * tc + tr);

      let edge = Math.sqrt(px * px + py * py) * str;
      edge = edge > 255 ? 255 : edge < 0 ? 0 : edge;

      const val = edge > 80 ? 255 : 0;
      output[i] = output[i + 1] = output[i + 2] = val;
      output[i + 3] = data[i + 3];
    }
  }
  return output;
}

// --- 积分图生成 (加速阈值计算的关键) ---
function computeIntegralImage(data, w, h) {
  const integral = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    let sumRow = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // 只需要亮度信息
      const luma = Math.floor(data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11);
      sumRow += luma;
      if (y === 0) {
        integral[y * w + x] = sumRow;
      } else {
        integral[y * w + x] = integral[(y - 1) * w + x] + sumRow;
      }
    }
  }
  return integral;
}

// --- 基于积分图的快速自适应阈值 (O(1)复杂度) ---
function applyFastAdaptiveThreshold(data, integral, w, h, thresh, detail) {
  const output = new Uint8ClampedArray(data.length);

  // 计算局部窗口半径
  let nDetail = detail > 10 ? Math.ceil(detail / 20) : detail;
  nDetail = Math.max(1, Math.min(5, nDetail));
  const r = Math.max(3, 7 - nDetail);

  const thresholdMul = 0.5 + thresh / 100;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - r);
      const y1 = Math.max(0, y - r);
      const x2 = Math.min(w - 1, x + r);
      const y2 = Math.min(h - 1, y + r);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      // 通过积分图快速获取矩形区域总和：Sum = D + A - B - C
      const A = x1 > 0 && y1 > 0 ? integral[(y1 - 1) * w + (x1 - 1)] : 0;
      const B = y1 > 0 ? integral[(y1 - 1) * w + x2] : 0;
      const C = x1 > 0 ? integral[y2 * w + (x1 - 1)] : 0;
      const D = integral[y2 * w + x2];

      const mean = (D + A - B - C) / count;
      const localTh = mean * thresholdMul;

      const idx = (y * w + x) * 4;
      const lum = data[idx] * 0.3 + data[idx + 1] * 0.59 + data[idx + 2] * 0.11;

      const val = lum >= localTh * 0.9 ? 255 : 0;
      output[idx] = output[idx + 1] = output[idx + 2] = val;
      output[idx + 3] = data[idx + 3];
    }
  }
  return output;
}

function applyMorphology(data, w, h, op, size) {
  const process = (inp, mode) => {
    const out = new Uint8ClampedArray(inp.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let val = mode === 'erode' ? 255 : 0;
        // 仅检查十字形邻域以提高速度
        for (let ky = -size; ky <= size; ky++) {
          const py = Math.min(h - 1, Math.max(0, y + ky));
          const v = inp[(py * w + x) * 4];
          if (mode === 'erode') val = Math.min(val, v);else val = Math.max(val, v);
        }
        for (let kx = -size; kx <= size; kx++) {
          const px = Math.min(w - 1, Math.max(0, x + kx));
          const v = inp[(y * w + px) * 4];
          if (mode === 'erode') val = Math.min(val, v);else val = Math.max(val, v);
        }
        const i = (y * w + x) * 4;
        out[i] = out[i + 1] = out[i + 2] = val;
        out[i + 3] = inp[i + 3];
      }
    }
    return out;
  };
  if (op === 'open') return process(process(data, 'erode'), 'dilate');
  if (op === 'close') return process(process(data, 'dilate'), 'erode');
  return data;
}

// --- RASTER EXPORT (PNG/JPG) ---
function exportRasterImage(type, filename) {
  if (!fullImageData) return alert('请先上传图片');

  // 导出时使用原始大图，因此需要等比例缩放参数
  // 例如：预览图宽 800，原图宽 4000，则参数需要 x5
  const scaleFactor = fullImageData.width / originalImageData.width;
  const baseSmoothness = parseInt(smoothnessSlider.value, 10);
  const scaledSmoothness = Math.floor(baseSmoothness / 10 * scaleFactor);
  const scaledMorphSize = Math.max(1, Math.floor(1 * scaleFactor));
  const th = parseInt(thresholdSlider.value, 10);
  const ed = parseFloat(edgeSlider.value);
  const dt = parseInt(detailSlider.value, 10);

  // 导出计算流程 (不使用缓存，一次性计算)
  let processed = applyGaussianBlur(fullImageData.data, fullImageData.width, fullImageData.height, scaledSmoothness);
  processed = applySobel(processed, fullImageData.width, fullImageData.height, ed);
  // 即使是一次性计算，积分图也比旧算法快
  const integral = computeIntegralImage(processed, fullImageData.width, fullImageData.height);
  processed = applyFastAdaptiveThreshold(processed, integral, fullImageData.width, fullImageData.height, th, dt);
  processed = applyMorphology(processed, fullImageData.width, fullImageData.height, 'open', scaledMorphSize);

  const ratioParts = currentAspectRatio.split(':');
  const aspect = parseInt(ratioParts[0]) / parseInt(ratioParts[1]);
  let eW, eH;
  if (aspect >= 1) {eW = MAX_EXPORT_DIM;eH = Math.round(eW / aspect);} else
  {eH = MAX_EXPORT_DIM;eW = Math.round(eH * aspect);}

  const cvs = document.createElement('canvas');
  cvs.width = eW;cvs.height = eH;
  const ctx = cvs.getContext('2d');
  if (type === 'image/jpeg') {ctx.fillStyle = selectedBgColor;ctx.fillRect(0, 0, eW, eH);}
  const offCvs = document.createElement('canvas');
  offCvs.width = fullImageData.width;offCvs.height = fullImageData.height;
  const offCtx = offCvs.getContext('2d');
  const imgData = offCtx.createImageData(fullImageData.width, fullImageData.height);
  const fg = hexToRgb(selectedFgColor);

  const isRoughStyle = stylePresetSelect.value === 'rough-woodcut';

  if (isRoughStyle) {
    const textureScale = 60 / Math.max(1, dt);
    const inkFactor = 0.05;
    for (let i = 0; i < processed.length; i += 4) {
      const idx = i / 4;
      const x = idx % fullImageData.width;
      const y = Math.floor(idx / fullImageData.width);
      const isMaskBlack = processed[i] < 128;
      const woodcutNoise = (Noise2D(x / textureScale, y / textureScale) + 1) / 2;
      let isInk = false;
      if (isMaskBlack) {
        if (Math.random() > inkFactor * 0.5) isInk = true;
        if (woodcutNoise > 0.85 && Math.random() < 0.3) isInk = false;
      } else {
        if (woodcutNoise > 0.92 && Math.random() < 0.1) isInk = true;
      }
      if (isInk) {
        imgData.data[i] = fg.r;imgData.data[i + 1] = fg.g;imgData.data[i + 2] = fg.b;imgData.data[i + 3] = 255;
      } else {
        imgData.data[i + 3] = 0;
      }
    }
  } else {
    for (let i = 0; i < processed.length; i += 4) {
      if (processed[i] < 128) {
        imgData.data[i] = fg.r;imgData.data[i + 1] = fg.g;imgData.data[i + 2] = fg.b;imgData.data[i + 3] = 255;
      } else {
        imgData.data[i + 3] = 0;
      }
    }
  }
  offCtx.putImageData(imgData, 0, 0);

  const fit = Math.min(eW / fullImageData.width, eH / fullImageData.height);
  const dw = fullImageData.width * fit;
  const dh = fullImageData.height * fit;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(offCvs, (eW - dw) / 2, (eH - dh) / 2, dw, dh);

  const link = document.createElement('a');
  link.download = filename;
  link.href = cvs.toDataURL(type, 0.95);
  link.click();
}

if (downloadPngButton.id) {
  downloadPngButton.addEventListener('click', () => {
    exportRasterImage('image/png', `woodcut_export_${Date.now()}.png`);
  });
}
if (downloadJpgButton.id) {
  downloadJpgButton.addEventListener('click', () => {
    exportRasterImage('image/jpeg', `woodcut_export_${Date.now()}.jpg`);
  });
}

// --- SVG EXPORT (直线矢量化) ---
function traceBitmapToSVGPath(maskData, width, height) {
  const w = width;
  const h = height;
  const grid = new Uint8Array(w * h);
  for (let i = 0; i < maskData.length; i += 4) {
    grid[i / 4] = maskData[i] < 128 ? 1 : 0;
  }
  const getVal = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    return grid[y * w + x];
  };

  const visitedVertical = new Uint8Array((w + 1) * h);
  let pathString = "";

  function getPathData(points) {
    if (points.length < 2) return "";
    let d = `M${points[0].x},${points[0].y} `;
    for (let i = 1; i < points.length; i++) {
      d += `L${points[i].x},${points[i].y} `;
    }
    d += "Z ";
    return d;
  }

  // 轮廓追踪算法
  for (let y = 0; y < h; y++) {
    for (let x = 0; x <= w; x++) {
      const pLeft = getVal(x - 1, y);
      const pRight = getVal(x, y);

      if (pLeft !== pRight && !visitedVertical[y * (w + 1) + x]) {
        let points = [];
        let currX = x,currY = y;
        let dx = 0,dy = pLeft === 1 ? -1 : 1;

        const startX = currX,startY = currY;
        points.push({ x: currX, y: currY });

        if (dx === 0) {
          const markY = dy === 1 ? currY : currY - 1;
          if (markY >= 0 && markY < h) visitedVertical[markY * (w + 1) + currX] = 1;
        }

        let loopSafe = 0;
        const maxLoops = w * h * 4;

        do {
          const tryDirs = [
          { dx: dy, dy: -dx },
          { dx: dx, dy: dy },
          { dx: -dy, dy: dx }];


          let moveFound = false;
          for (let d of tryDirs) {
            let l, r;
            if (d.dx === 1) {l = getVal(currX, currY - 1);r = getVal(currX, currY);} else
            if (d.dx === -1) {l = getVal(currX - 1, currY);r = getVal(currX - 1, currY - 1);} else
            if (d.dy === 1) {l = getVal(currX, currY);r = getVal(currX - 1, currY);} else
            {l = getVal(currX - 1, currY - 1);r = getVal(currX, currY - 1);}

            if (l === 1 && r === 0) {
              dx = d.dx;dy = d.dy;moveFound = true;break;
            }
          }
          if (!moveFound) {dx = -dx;dy = -dy;}

          currX += dx;currY += dy;
          points.push({ x: currX, y: currY });

          if (dx === 0) {
            const vy = dy === 1 ? currY - 1 : currY;
            if (currX >= 0 && currX <= w && vy >= 0 && vy < h) {
              visitedVertical[vy * (w + 1) + currX] = 1;
            }
          }
          loopSafe++;
        } while ((currX !== startX || currY !== startY) && loopSafe < maxLoops);

        // 共线简化
        if (points.length > 2) {
          const simplified = [points[0]];
          for (let i = 1; i < points.length - 1; i++) {
            const prev = simplified[simplified.length - 1];
            const curr = points[i];
            const next = points[i + 1];
            const dir1x = curr.x - prev.x;
            const dir1y = curr.y - prev.y;
            const dir2x = next.x - curr.x;
            const dir2y = next.y - curr.y;
            if (dir1x !== dir2x || dir1y !== dir2y) {
              simplified.push(curr);
            }
          }
          simplified.push(points[points.length - 1]);
          pathString += getPathData(simplified);
        }
      }
    }
  }
  return pathString;
}

if (downloadSvgButton.id) {
  downloadSvgButton.addEventListener('click', () => {
    if (!maskData || !originalImageData) return alert('请先上传图片');

    const w = originalImageData.width;
    const h = originalImageData.height;
    const pathData = traceBitmapToSVGPath(maskData, w, h);

    const ratioParts = currentAspectRatio.split(':');
    const aspect = parseInt(ratioParts[0]) / parseInt(ratioParts[1]);
    let eW, eH;
    if (aspect >= 1) {eW = MAX_EXPORT_DIM;eH = Math.round(eW / aspect);} else
    {eH = MAX_EXPORT_DIM;eW = Math.round(eH * aspect);}

    const fitScale = Math.min(eW / w, eH / h);
    const tx = (eW - w * fitScale) / 2;
    const ty = (eH - h * fitScale) / 2;
    const svg = `
<svg width="${eW}" height="${eH}" viewBox="0 0 ${eW} ${eH}" xmlns="http://www.w3.org/2000/svg" shape-rendering="geometricPrecision">
    <rect width="100%" height="100%" fill="${selectedBgColor}" />
    <g transform="translate(${tx}, ${ty}) scale(${fitScale})">
        <path d="${pathData}" fill="${selectedFgColor}" fill-rule="evenodd"/>
    </g>
</svg>`;

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;a.download = 'woodcut-sharp.svg';
    a.click();
    URL.revokeObjectURL(url);
  });
}

// Init
updateUIValues();
updateCustomPickerVisuals();
updateCanvasBackground();
initializeStylePresets();

function initializeStylePresets() {
  if (!stylePresetSelect.id) return;
  stylePresetSelect.innerHTML = '';
  const names = {
    graphic: '图形风格',
    'vans-style': 'VANS风格',
    'roche-style': 'Roche风格',
    'rough-woodcut': '粗糙木刻(纹理)' };

  for (const key in stylePresets) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = names[key] || key;
    stylePresetSelect.appendChild(opt);
  }
  stylePresetSelect.value = DEFAULT_STYLE;
}

canvasStage.addEventListener('mousedown', e => {isDragging = true;lastX = e.clientX;lastY = e.clientY;canvasStage.style.cursor = 'grabbing';});
canvasStage.addEventListener('mousemove', e => {if (isDragging) {dx += e.clientX - lastX;dy += e.clientY - lastY;lastX = e.clientX;lastY = e.clientY;updateDisplay();}});
canvasStage.addEventListener('mouseup', () => {isDragging = false;canvasStage.style.cursor = 'grab';});
canvasStage.addEventListener('mouseleave', () => {isDragging = false;canvasStage.style.cursor = 'grab';});
window.addEventListener('resize', updateDisplay);