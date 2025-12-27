function determineOCRLanguagePreference() {
    const sourceSelect = document.getElementById('sourceLanguage');
    const value = sourceSelect?.value || 'auto';
    const fallback = 'eng+vie';

    if (!value || value === 'auto') {
        return fallback;
    }

    const languageMap = {
        vi: 'vie',
        en: 'eng',
        zh: 'chi_sim',
        ja: 'jpn',
        ko: 'kor',
        fr: 'fra',
        de: 'deu',
        es: 'spa',
        ru: 'rus'
    };

    const primary = languageMap[value];
    if (!primary) {
        return fallback;
    }

    return primary === 'eng' ? 'eng' : `${primary}+eng`;
}

function createTextItemsFromOCR(ocrRaw, canvas, viewport) {
    if (!Array.isArray(ocrRaw) || !canvas) {
        return [];
    }

    const canvasWidth = canvas.width || 1;
    const defaultWidth = Math.max(40, canvasWidth - 32);
    let lastBottom = 0;

    return ocrRaw
        .filter(line => line && typeof line.text === 'string' && line.text.trim().length > 0)
        .map((line, index) => {
            const text = line.text.trim();
            const left = Number.isFinite(line.left) ? line.left : Number.isFinite(line.x) ? line.x : 16;
            const top = Number.isFinite(line.top) ? line.top : Number.isFinite(line.y) ? line.y : lastBottom + 12;
            const width = Number.isFinite(line.width) && line.width > 0 ? line.width : defaultWidth;
            const height = Number.isFinite(line.height) && line.height > 0 ? line.height : 24;

            lastBottom = Math.max(lastBottom, top + height + 4);

            let pdfLeft = left;
            let pdfBottom = top;
            let pdfRight = left + width;
            let pdfTop = top + height;

            if (viewport && typeof viewport.convertToPdfPoint === 'function') {
                try {
                    const [pt1X, pt1Y] = viewport.convertToPdfPoint(left, top);
                    const [pt2X, pt2Y] = viewport.convertToPdfPoint(left + width, top + height);
                    pdfLeft = Math.min(pt1X, pt2X);
                    pdfRight = Math.max(pt1X, pt2X);
                    pdfBottom = Math.min(pt1Y, pt2Y);
                    pdfTop = Math.max(pt1Y, pt2Y);
                } catch (convertErr) {
                    console.warn('⚠️ Failed to map OCR coordinates to PDF space:', convertErr);
                }
            }

            const pdfWidth = Math.max(1, pdfRight - pdfLeft);
            const pdfHeight = Math.max(1, pdfTop - pdfBottom);

            return {
                text,
                fontName: 'OCRFallback',
                fontFamily: 'Arial',
                fontSize: Math.max(8, Math.min(48, pdfHeight)),
                x: pdfLeft,
                y: pdfBottom,
                width: Math.max(20, pdfWidth),
                height: Math.max(12, pdfHeight),
                fontWeight: 'normal',
                fontStyle: 'normal',
                source: 'ocr'
            };
        });
}

async function extractAllTexts() {
    const state = window.PDFViewerState;
    const FontUtils = window.FontUtils;
    
    for (let pageNum = 1; pageNum <= state.totalPages; pageNum++) {
        let coordinateSpace = 'pdf';
        try {
            const page = await state.pdfDoc.getPage(pageNum);
            const textContent = await page.getTextContent();
            const viewportForPage = state.pageViewports[pageNum] || page.getViewport({ scale: 1.5 });
            if (!state.pageViewports[pageNum]) {
                state.pageViewports[pageNum] = viewportForPage;
            }
            
            let extractedText = textContent.items.map(item => item.str).join(' ');
            let formattedTextItems = textContent.items.map(item => {
                let calculatedFontSize = item.height;
                if (item.transform && item.transform.length >= 6) {
                    const [a, b] = item.transform;
                    const fontSizeFromMatrix = Math.sqrt(a * a + b * b);
                    if (fontSizeFromMatrix > 0) {
                        calculatedFontSize = fontSizeFromMatrix;
                    }
                }
                
                return {
                    text: item.str,
                    fontName: item.fontName,
                    fontSize: calculatedFontSize,
                    x: item.transform[4],
                    y: item.transform[5],
                    width: item.width,
                    height: item.height,
                    transform: item.transform,
                    fontFamily: FontUtils.extractFontFamily(item.fontName),
                    fontWeight: FontUtils.extractFontWeight(item.fontName),
                    fontStyle: FontUtils.extractFontStyle(item.fontName)
                };
            });

            const hasNativeText = extractedText && extractedText.trim().length > 0 && formattedTextItems.length > 0;

            if (!hasNativeText) {
                const canvas = document.querySelector(`#pdfCanvas [data-page-num="${pageNum}"] canvas.pdf-page`);
                if (canvas && typeof window.runOCROnCanvas === 'function') {
                    try {
                        const ocrLang = determineOCRLanguagePreference();
                        const ocrResult = await window.runOCROnCanvas(canvas, {
                            lang: ocrLang,
                            filename: `page-${pageNum}.png`
                        });

                        if (ocrResult?.text && ocrResult.text.trim().length > 0) {
                            extractedText = ocrResult.text;
                            formattedTextItems = createTextItemsFromOCR(ocrResult.raw, canvas, viewportForPage);
                            state.ocrResults[pageNum] = ocrResult;
                        }
                    } catch (ocrError) {
                        console.error(`OCR fallback failed for page ${pageNum}:`, ocrError);
                    }
                } else if (!canvas) {
                    console.warn(`⚠️ OCR fallback skipped: canvas not found for page ${pageNum}`);
                }
            }

            state.extractedTexts[pageNum] = extractedText || '';

            if (!state.pageTextItems[pageNum]) {
                state.pageTextItems[pageNum] = { textItems: formattedTextItems, coordinateSpace };
            } else {
                state.pageTextItems[pageNum].textItems = formattedTextItems;
                state.pageTextItems[pageNum].coordinateSpace = coordinateSpace;
            }
            
        } catch (error) {
            console.error(`Error extracting text from page ${pageNum}:`, error);
            state.extractedTexts[pageNum] = '';
            state.pageTextItems[pageNum] = { textItems: [], coordinateSpace: 'pdf' };
        }
    }
}

if (typeof window !== 'undefined') {
    window.TextExtractor = {
        extractAllTexts
    };
}

