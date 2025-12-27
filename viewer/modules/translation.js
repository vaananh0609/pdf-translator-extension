function computePageCacheKey(pageNum, text, sourceLang, targetLang) {
    const sanitizedSample = (text || '').slice(0, 100).replace(/[^\w\s]/g, '');
    const simpleHash = sanitizedSample.split('').reduce((hash, char) => {
        return ((hash << 5) - hash + char.charCodeAt(0)) & 0xffffffff;
    }, 0);
    return `${pageNum}-${sourceLang || 'auto'}-${targetLang || 'vi'}-${Math.abs(simpleHash)}`;
}

function clearAllPendingTimers() {
    const state = window.PDFViewerState;
    for (const [pageNum, timerId] of state.pendingTranslateTimers) {
        clearTimeout(timerId);
    }
    state.pendingTranslateTimers.clear();
}

async function getMicrosoftTranslatorConfig() {
    const fallback = {
        endpoint: API_CONFIG?.MICROSOFT_ENDPOINT || 'https://api.cognitive.microsofttranslator.com',
        apiVersion: API_CONFIG?.API_VERSION || '3.0',
        key: API_CONFIG?.KEY || '',
        region: API_CONFIG?.REGION || ''
    };

    try {
        if (!globalThis.chrome?.storage?.local?.get) {
            return fallback;
        }

        const stored = await new Promise((resolve) => {
            globalThis.chrome.storage.local.get(
                [
                    'msTranslatorKey',
                    'msTranslatorRegion',
                    'msTranslatorEndpoint',
                    'msTranslatorApiVersion'
                ],
                (items) => resolve(items || {})
            );
        });

        return {
            endpoint: stored.msTranslatorEndpoint || fallback.endpoint,
            apiVersion: stored.msTranslatorApiVersion || fallback.apiVersion,
            key: stored.msTranslatorKey || fallback.key,
            region: stored.msTranslatorRegion || fallback.region
        };
    } catch (error) {
        console.warn('Failed to load translator config from storage:', error);
        return fallback;
    }
}

async function translateText(text, sourceLang, targetLang, pageNum) {
    try {
        if (!text || typeof text !== 'string' || text.trim().length === 0) {
            return text;
        }

        const translatorConfig = await getMicrosoftTranslatorConfig();
        if (!translatorConfig.key) {
            console.warn('Microsoft Translator key missing. Set it in the extension popup.');
            return `[Missing Translator Key] ${text}`;
        }

        const toLang = targetLang || 'vi';
        let fromLang = sourceLang && sourceLang !== 'auto' ? sourceLang : null;

        let apiUrl = `${translatorConfig.endpoint}/translate?api-version=${translatorConfig.apiVersion}&to=${toLang}`;
        if (fromLang) apiUrl += `&from=${fromLang}`;

        const requestBody = [{ "Text": text.trim() }];
        
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Ocp-Apim-Subscription-Key': translatorConfig.key,
                'Ocp-Apim-Subscription-Region': translatorConfig.region,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`❌ API Error:`, response.status, errorText);
            return `[API Error ${response.status}] ${text}`;
        }

        const data = await response.json();
        if (data[0]?.translations?.[0]?.text) {
            return data[0].translations[0].text;
        }
        return text;
    } catch (error) {
        console.error(`❌ Translation error:`, error);
        return `[Error] ${text}`;
    }
}

async function processPageTranslation(pageNum, options = {}) {
    const state = window.PDFViewerState;
    const { force = false, showLoading = true, useCache = true } = options;

    const overlay = state.pageTextItems[pageNum]?.overlay;
    const textItems = state.pageTextItems[pageNum]?.textItems || [];

    if (!overlay) {
        return null;
    }

    const rawText = state.extractedTexts[pageNum];
    if (!rawText || !rawText.trim()) {
        overlay.innerHTML = '';
        return null;
    }

    if (!state.pageImages || !state.pageImages[pageNum]) {
        try {
            const page = await state.pdfDoc.getPage(pageNum);
            const images = await window.ImageExtractor.extractImagesFromPage(page, pageNum);
            if (!state.pageImages) {
                state.pageImages = {};
            }
            state.pageImages[pageNum] = images;
        } catch (error) {
            console.error(`❌ Error extracting images for page ${pageNum}:`, error);
            if (!state.pageImages) {
                state.pageImages = {};
            }
            state.pageImages[pageNum] = [];
        }
    }

    const sourceLang = document.getElementById('sourceLanguage')?.value || 'auto';
    const targetLang = document.getElementById('targetLanguage')?.value || 'vi';
    const cacheKey = computePageCacheKey(pageNum, rawText, sourceLang, targetLang);

    if (useCache && state.translationCache.has(cacheKey) && !force) {
        await window.TranslationRenderer.renderPositionedTranslation(pageNum, overlay, textItems);
        state.translatedPages.add(pageNum);
        return { status: 'cache', cacheKey };
    }

    if (showLoading) {
        overlay.innerHTML = '<div class="translating" style="padding: 20px; text-align: center; color: #666;">🔄 Translating...</div>';
    }

    let translatedText;
    try {
        translatedText = await translateText(rawText, sourceLang, targetLang, pageNum);
    } catch (error) {
        console.warn(`Translation API failed for page ${pageNum}:`, error);
        translatedText = `[TRANSLATED] ${rawText}`;
    }

    if (!translatedText) {
        return null;
    }

    state.translationCache.set(cacheKey, translatedText);

    if (state.translationCache.size > 1000) {
        const firstKey = state.translationCache.keys().next().value;
        state.translationCache.delete(firstKey);
    }

    await window.TranslationRenderer.renderPositionedTranslation(pageNum, overlay, textItems);
    state.translatedPages.add(pageNum);

    return { status: 'translated', cacheKey };
}

async function handleIntersect(entries, observer) {
    const state = window.PDFViewerState;
    const sourceLang = document.getElementById('sourceLanguage').value;
    const targetLang = document.getElementById('targetLanguage').value;

    for (const entry of entries.slice(0, 2)) {
        if (entry.isIntersecting) {
            const pageNum = parseInt(entry.target.getAttribute('data-page-num'));
            const text = state.extractedTexts[pageNum];
            
            if (!text || !text.trim()) {
                continue;
            }
            
            const cacheKey = computePageCacheKey(pageNum, text, sourceLang, targetLang);

            if (state.translationCache.has(cacheKey)) {
                await processPageTranslation(pageNum, { showLoading: false, useCache: true });
                continue;
            }

            if (state.pendingTranslateTimers.has(pageNum)) {
                clearTimeout(state.pendingTranslateTimers.get(pageNum));
            }

            state.pendingTranslateTimers.set(pageNum, setTimeout(async () => {
                try {
                    await processPageTranslation(pageNum, { showLoading: true, useCache: true });
                } catch (error) {
                    console.error(`❌ Lazy translation failed for page ${pageNum}:`, error);
                } finally {
                    state.pendingTranslateTimers.delete(pageNum);
                }
            }, 1500));
            
        } else {
            const pageNum = parseInt(entry.target.getAttribute('data-page-num'));
            if (state.pendingTranslateTimers.has(pageNum)) {
                clearTimeout(state.pendingTranslateTimers.get(pageNum));
                state.pendingTranslateTimers.delete(pageNum);
            }
        }
    }
}

function setupLazyTranslationObserver() {
    const state = window.PDFViewerState;
    
    if (state.lazyTranslationObserver) {
        state.lazyTranslationObserver.disconnect();
        // Clear any pending timers when reconnecting
        clearAllPendingTimers();
    }

    const options = {
        root: document.getElementById('translationContent'),
        rootMargin: '200px 0px 200px 0px',
        threshold: 0.1
    };

    state.lazyTranslationObserver = new IntersectionObserver(handleIntersect, options);

    const pages = document.querySelectorAll('#translationContent .pdf-page-container');
    pages.forEach(page => {
        state.lazyTranslationObserver.observe(page);
    });
}

async function translateAllPagesForExport() {
    const state = window.PDFViewerState;
    if (!state.totalPages) return;

    for (let pageNum = 1; pageNum <= state.totalPages; pageNum++) {
        const text = state.extractedTexts[pageNum];
        if (!text || !text.trim()) {
            continue;
        }

        try {
            await processPageTranslation(pageNum, { showLoading: false, useCache: true });
        } catch (error) {
            console.error(`❌ Failed to prepare translation data for page ${pageNum}:`, error);
        }
    }
}

if (typeof window !== 'undefined') {
    window.Translation = {
        translateText,
        setupLazyTranslationObserver,
        translateAllPagesForExport
    };
}

