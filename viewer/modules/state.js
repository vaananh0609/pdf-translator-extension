// Global State Management for PDF Translator Viewer

const PDFViewerState = {
    // PDF Document State
    pdfDoc: null,
    totalPages: 0,
    pdfUrl: null,
    
    // Text Extraction State
    extractedTexts: {},
    pageTextItems: {},
    ocrResults: {},
    
    // Translation State
    translationCache: new Map(),
    lazyTranslationObserver: null,
    pendingTranslateTimers: new Map(),
    translatedPages: new Set(),
    
    // Format Preservation System
    pageViewports: {},
    pageTranslationData: {},
    pageTranslationMeta: {},
    
    // Image Extraction State
    pageImages: {}, // { pageNum: [array of image objects with bounding box] }
    
    // UI State
    isDownloadInProgress: false,
    currentDisplayMode: 'side-by-side',
    initialSourceLanguage: 'auto',
    initialTargetLanguage: 'vi',
    
    // Scroll Sync
    scrollSyncListeners: null
};

// Export for use in other modules
if (typeof window !== 'undefined') {
    window.PDFViewerState = PDFViewerState;
}

