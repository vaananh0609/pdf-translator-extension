function setupScrollSync() {
    const state = window.PDFViewerState;
    const pdfContainer = document.getElementById('pdfCanvas');
    const translationContainer = document.getElementById('translationContent');

    if (!pdfContainer || !translationContainer) return;

    if (state.scrollSyncListeners) {
        pdfContainer.removeEventListener('scroll', state.scrollSyncListeners.pdfScroll);
        translationContainer.removeEventListener('scroll', state.scrollSyncListeners.translationScroll);
        state.scrollSyncListeners = null;
    }

    if (state.currentDisplayMode !== 'side-by-side') {
        return;
    }

    let isSyncingLeft = false;
    let isSyncingRight = false;

    const pdfScrollHandler = () => {
        if (isSyncingRight) return;

        isSyncingLeft = true;

        // Calculate scroll percentage
        const scrollPercent = pdfContainer.scrollTop / (pdfContainer.scrollHeight - pdfContainer.clientHeight);

        // Apply to translation container
        const targetScrollTop = scrollPercent * (translationContainer.scrollHeight - translationContainer.clientHeight);
        translationContainer.scrollTop = targetScrollTop;

        setTimeout(() => { isSyncingLeft = false; }, 10);
    };

    const translationScrollHandler = () => {
        if (isSyncingLeft) return;

        isSyncingRight = true;

        // Calculate scroll percentage
        const scrollPercent = translationContainer.scrollTop / (translationContainer.scrollHeight - translationContainer.clientHeight);

        // Apply to PDF container
        const targetScrollTop = scrollPercent * (pdfContainer.scrollHeight - pdfContainer.clientHeight);
        pdfContainer.scrollTop = targetScrollTop;

        setTimeout(() => { isSyncingRight = false; }, 10);
    };

    pdfContainer.addEventListener('scroll', pdfScrollHandler);
    translationContainer.addEventListener('scroll', translationScrollHandler);

    state.scrollSyncListeners = {
        pdfScroll: pdfScrollHandler,
        translationScroll: translationScrollHandler
    };
}

async function handleLanguageChange() {
    const state = window.PDFViewerState;
    state.translationCache.clear();
    window.Translation.setupLazyTranslationObserver();
}

function handleDisplayModeChange() {
    const newMode = document.getElementById('displayMode').value;
    switchDisplayMode(newMode);
}

function switchDisplayMode(mode) {
    const state = window.PDFViewerState;
    const splitContainer = document.getElementById('splitContainer');
    if (!splitContainer) return;

    splitContainer.classList.remove('display-original-only', 'display-side-by-side', 'display-translation-only');
    splitContainer.classList.add(`display-${mode}`);
    state.currentDisplayMode = mode;
    setupScrollSync();
}

function toggleTranslationMode(enable = true) {
    // Feature placeholder - no implementation needed currently
}

if (typeof window !== 'undefined') {
    window.UIHandlers = {
        setupScrollSync,
        handleLanguageChange,
        handleDisplayModeChange,
        switchDisplayMode,
        toggleTranslationMode
    };
}

