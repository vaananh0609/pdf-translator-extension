const OCR_LOG_PREFIX = '[OCR]';

function logWithLevel(level, ...args) {
    try {
        const fn = typeof console !== 'undefined' && console[level] ? console[level] : console.log;
        fn(...args);
    } catch (err) {}

    try {
        if (typeof window !== 'undefined' && window.DebugPanel && typeof window.DebugPanel.log === 'function') {
            const formatted = args.map(arg => {
                if (typeof arg === 'string') return arg;
                try { return JSON.stringify(arg); } catch (jsonErr) { return String(arg); }
            }).join(' ');
            const message = `${OCR_LOG_PREFIX} ${formatted}`;
            window.DebugPanel.log(message.length > 800 ? `${message.slice(0, 800)}…` : message);
        }
    } catch (panelErr) {}
}

function logDebug(...args) { logWithLevel('debug', ...args); }
function logInfo(...args) { logWithLevel('info', ...args); }
function logWarn(...args) { logWithLevel('warn', ...args); }
function logError(...args) { logWithLevel('error', ...args); }

function ensureKonvaAvailable() {
    if (typeof Konva === 'undefined') {
        throw new Error('Konva is required for OCR image generation but is not loaded.');
    }
}

function isKonvaStage(source) {
    return typeof Konva !== 'undefined' && source instanceof Konva.Stage;
}

function isKonvaNode(source) {
    return typeof Konva !== 'undefined' && source instanceof Konva.Node;
}

function ensureDocumentAvailable() {
    if (typeof document === 'undefined' || !document.body) {
        throw new Error('Document is required to create an off-screen Konva stage.');
    }
}

function waitForImageLoad(img) {
    return new Promise((resolve, reject) => {
        if (!img) {
            reject(new Error('Image element is undefined.'));
            return;
        }
        if (img.complete && img.naturalWidth) {
            resolve(img);
            return;
        }
        const onLoad = () => {
            cleanup();
            resolve(img);
        };
        const onError = (ev) => {
            cleanup();
            reject(ev instanceof Error ? ev : new Error('Image load failed'));
        };
        const cleanup = () => {
            img.removeEventListener('load', onLoad);
            img.removeEventListener('error', onError);
        };
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onError);
    });
}

async function normaliseSourceForKonva(source, options = {}) {
    if (!source) {
        throw new Error('No source provided for OCR.');
    }

    if (isKonvaStage(source)) {
        const width = typeof source.width === 'function' ? source.width() : options.width;
        const height = typeof source.height === 'function' ? source.height() : options.height;
        return { type: 'stage', stage: source, width, height };
    }

    if (isKonvaNode(source) && typeof source.toDataURL === 'function') {
        const stage = source.getStage();
        const width = options.width || (typeof source.width === 'function' ? source.width() : stage?.width());
        const height = options.height || (typeof source.height === 'function' ? source.height() : stage?.height());
        return { type: 'node', node: source, width, height };
    }

    if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
        return { type: 'image', image: source, width: source.width, height: source.height };
    }

    if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
        await waitForImageLoad(source);
        const width = source.naturalWidth || source.width;
        const height = source.naturalHeight || source.height;
        return { type: 'image', image: source, width, height };
    }

    if (typeof source === 'string') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = source;
        await waitForImageLoad(img);
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        return { type: 'image', image: img, width, height };
    }

    if (source && typeof source.canvas !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && source.canvas instanceof HTMLCanvasElement) {
        return { type: 'image', image: source.canvas, width: source.canvas.width, height: source.canvas.height };
    }

    throw new Error('Unsupported source type for OCR. Expected Konva stage/node, image URL, HTMLImageElement, or HTMLCanvasElement.');
}

async function createStageDataUrlFromSource(source, options = {}) {
    ensureKonvaAvailable();

    const normalised = await normaliseSourceForKonva(source, options);
    const pixelRatio = options.pixelRatio || 1;

    if (normalised.type === 'stage') {
        const stage = normalised.stage;
        const width = options.width || (typeof stage.width === 'function' ? stage.width() : undefined);
        const height = options.height || (typeof stage.height === 'function' ? stage.height() : undefined);
        const dataUrl = stage.toDataURL({ pixelRatio });
        return { dataUrl, width, height };
    }

    if (normalised.type === 'node') {
        const node = normalised.node;
        const dataUrl = node.toDataURL({ pixelRatio });
        return { dataUrl, width: normalised.width, height: normalised.height };
    }

    ensureDocumentAvailable();
    const { image, width, height } = normalised;
    const resolvedWidth = options.width || width;
    const resolvedHeight = options.height || height;

    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '-9999px';
    container.style.pointerEvents = 'none';
    container.style.width = `${resolvedWidth}px`;
    container.style.height = `${resolvedHeight}px`;
    document.body.appendChild(container);

    let stage;
    try {
        stage = new Konva.Stage({ container, width: resolvedWidth, height: resolvedHeight });
        const layer = new Konva.Layer();
        stage.add(layer);
        const kImage = new Konva.Image({ image, x: 0, y: 0, width: resolvedWidth, height: resolvedHeight });
        layer.add(kImage);
        layer.draw();
        const dataUrl = stage.toDataURL({ pixelRatio });
        return { dataUrl, width: resolvedWidth, height: resolvedHeight };
    } finally {
        if (stage) stage.destroy();
        if (container.parentNode) container.parentNode.removeChild(container);
    }
}

function dataUrlToBlob(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        throw new Error('Invalid data URL supplied for OCR conversion.');
    }

    const parts = dataUrl.split(',');
    if (parts.length < 2) {
        throw new Error('Malformed data URL with missing base64 payload.');
    }

    const header = parts[0];
    const base64 = parts[1];
    const mimeMatch = header.match(/data:(.*?);base64/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    return new Blob([bytes], { type: mimeType });
}

async function prepareOCRImageBlob(source, options = {}) {
    const { dataUrl, width, height } = await createStageDataUrlFromSource(source, options);
    const blob = dataUrlToBlob(dataUrl);
    logDebug(`${OCR_LOG_PREFIX} prepared image via Konva`, { width, height, size: blob.size });
    return { blob, width, height };
}

async function requestBackendOCR(source, options = {}) {
    try {
        const lang = options.lang || 'eng+vie';
        const filename = options.filename || 'page.png';
        const endpoints = options.endpoints || [
            'http://127.0.0.1:5000/api/ocr/image',
            'http://localhost:5000/api/ocr/image'
        ];

    const { blob, width, height } = await prepareOCRImageBlob(source, options);

        let lastError = null;
        for (const url of endpoints) {
            try {
        const formData = new FormData();
        formData.append('file', blob, filename);
        formData.append('lang', lang);
        if (width) formData.append('image_width', String(width));
        if (height) formData.append('image_height', String(height));

                logDebug(`${OCR_LOG_PREFIX} attempting ${url}`);
                const response = await fetch(url, { method: 'POST', body: formData });
                if (!response) {
                    throw new Error('No response from OCR endpoint (possible CORS or network error).');
                }

                logDebug(`${OCR_LOG_PREFIX} response status`, { status: response.status, statusText: response.statusText });

                const contentType = response.headers.get('content-type') || '';
                if (!response.ok) {
                    const text = await response.text().catch(() => '');
                    throw new Error(`HTTP ${response.status} from OCR endpoint: ${text}`);
                }

                if (!contentType.includes('application/json')) {
                    const text = await response.text().catch(() => '');
                    throw new Error(`Unexpected content-type from OCR endpoint: ${contentType}. Response: ${text}`);
                }

                const data = await response.json();
                logDebug(`${OCR_LOG_PREFIX} backend JSON`, { keys: Object.keys(data || {}) });

                if (data.status === 'ok') {
                    const count = Array.isArray(data.ocr_result) ? data.ocr_result.length : 0;
                    logInfo(`${OCR_LOG_PREFIX} success`, { items: count, width, height });
                    return data.ocr_result;
                }

                throw new Error(`OCR backend responded with error: ${data.message || JSON.stringify(data)}`);
            } catch (err) {
                lastError = err;
                logWarn(`${OCR_LOG_PREFIX} attempt failed for ${url}`, err instanceof Error ? err.message : err);
            }
        }

        logError(`${OCR_LOG_PREFIX} all endpoint attempts failed`, lastError ? (lastError.message || lastError) : 'Unknown error');
        return [];
    } catch (error) {
        logError(`${OCR_LOG_PREFIX} requestBackendOCR() error`, error.message || error);
        return [];
    }
}

async function checkOCRAvailable(options = {}) {
    try {
        const testImage = options.testImage || 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
        logDebug(`${OCR_LOG_PREFIX} checkOCRAvailable using test image`);
        const res = await requestBackendOCR(testImage, options);
        const ok = Array.isArray(res);
        logDebug(`${OCR_LOG_PREFIX} checkOCRAvailable result`, { ok, count: ok ? res.length : 0 });
        return { ok, resultCount: ok ? res.length : 0, raw: res };
    } catch (err) {
        logError(`${OCR_LOG_PREFIX} checkOCRAvailable error`, err.message || err);
        return { ok: false, error: err?.message || String(err) };
    }
}

function extractTextFromOCRResult(ocrResult) {
    if (!ocrResult) return '';
    try {
        if (Array.isArray(ocrResult)) {
            const parts = ocrResult.map(item => {
                if (!item) return '';
                if (typeof item === 'string') return item;
                if (item.text) return item.text;
                if (item.line) return item.line;
                if (item.words && Array.isArray(item.words)) return item.words.join(' ');
                if (item.symbols && Array.isArray(item.symbols)) return item.symbols.join('');
                try { return JSON.stringify(item); } catch (err) { return String(item); }
            }).filter(Boolean);
            return parts.join('\n');
        }
        if (typeof ocrResult === 'object') return JSON.stringify(ocrResult);
        return String(ocrResult);
    } catch (err) {
        return '';
    }
}

async function runOCROnSource(source, options = {}) {
    if (!source) {
        logError(`${OCR_LOG_PREFIX} runOCROnSource: no source provided`);
        return null;
    }
    logInfo(`${OCR_LOG_PREFIX} runOCROnSource start`, { type: typeof source, hasOptions: Object.keys(options).length > 0 });
    const raw = await requestBackendOCR(source, options);
    const text = extractTextFromOCRResult(raw);
    logInfo(`${OCR_LOG_PREFIX} runOCROnSource done`, { rawType: Array.isArray(raw) ? `array(${raw.length})` : typeof raw, textLength: text.length });
    return { raw, text };
}

async function runOCROnCanvas(canvas, options = {}) {
    if (!canvas) {
        logError(`${OCR_LOG_PREFIX} runOCROnCanvas: no canvas provided`);
        return null;
    }
    return await runOCROnSource(canvas, options);
}

async function runOCRFromImageUrl(imageUrl, options = {}) {
    if (!imageUrl) {
        logError(`${OCR_LOG_PREFIX} runOCRFromImageUrl: imageUrl required`);
        return null;
    }
    logInfo(`${OCR_LOG_PREFIX} runOCRFromImageUrl`, { imageUrl });
    return await runOCROnSource(imageUrl, options);
}

async function runOCRWithKonva(input, options = {}) {
    if (!input) {
        logError(`${OCR_LOG_PREFIX} runOCRWithKonva: input required`);
        return null;
    }
    logInfo(`${OCR_LOG_PREFIX} runOCRWithKonva`, { options });
    return await runOCROnSource(input, options);
}

try {
    if (typeof console !== 'undefined' && console.info) console.info('ocr.js loaded');
} catch (e) {}

if (typeof window !== 'undefined') {
    if (!window.requestBackendOCR) window.requestBackendOCR = requestBackendOCR;
    if (!window.checkOCRAvailable) window.checkOCRAvailable = checkOCRAvailable;
    if (!window.runOCROnCanvas) window.runOCROnCanvas = runOCROnCanvas;
    if (!window.runOCRFromImageUrl) window.runOCRFromImageUrl = runOCRFromImageUrl;
    if (!window.runOCRWithKonva) window.runOCRWithKonva = runOCRWithKonva;
    if (!window.extractTextFromOCRResult) window.extractTextFromOCRResult = extractTextFromOCRResult;
    if (!window.runOCROnSource) window.runOCROnSource = runOCROnSource;
}