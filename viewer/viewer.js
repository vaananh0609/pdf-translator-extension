document.addEventListener('DOMContentLoaded', function() {
    if (typeof pdfjsLib === 'undefined') {
        console.error('❌ PDF.js library not loaded!');
        const canvasHost = document.getElementById('pdfCanvas');
        if (canvasHost) {
            canvasHost.innerHTML = '<div class="error">PDF.js library not found</div>';
        }
        return;
    }

    pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.js');
    initializeViewer();
});

function initializeViewer() {
    const state = window.PDFViewerState;

    const urlParams = new URLSearchParams(window.location.search);
    state.pdfUrl = urlParams.get('file');
    const sourceLangParam = urlParams.get('sourceLang');
    const targetLangParam = urlParams.get('targetLang');

    const sourceSelect = document.getElementById('sourceLanguage');
    const targetSelect = document.getElementById('targetLanguage');

    const applySelectValue = (selectEl, requestedValue) => {
        if (!selectEl || !requestedValue) {
            return;
        }
        const optionExists = Array.from(selectEl.options).some(option => option.value === requestedValue);
        if (optionExists) {
            selectEl.value = requestedValue;
        }
    };

    applySelectValue(sourceSelect, sourceLangParam);
    applySelectValue(targetSelect, targetLangParam);
    state.initialSourceLanguage = sourceSelect?.value || 'auto';
    state.initialTargetLanguage = targetSelect?.value || 'vi';

    if (!state.pdfUrl) {
        const canvasHost = document.getElementById('pdfCanvas');
        if (canvasHost) {
            canvasHost.innerHTML = `
                <div class="error">
                    <h3>No PDF file specified</h3>
                    <p>Current URL: ${window.location.href}</p>
                    <p>Expected format: viewer.html?file=PDF_URL</p>
                </div>
            `;
        }
        return;
    }

    sourceSelect?.addEventListener('change', window.UIHandlers.handleLanguageChange);
    targetSelect?.addEventListener('change', window.UIHandlers.handleLanguageChange);
    document.getElementById('displayMode').addEventListener('change', window.UIHandlers.handleDisplayModeChange);
    const downloadButton = document.getElementById('downloadTranslatedPdf');
    if (downloadButton) {
        downloadButton.addEventListener('click', window.PDFExport.downloadTranslatedPDF);
    }

    loadPDF();
}

async function loadPDF() {
    const state = window.PDFViewerState;
    const pdfCanvas = document.getElementById('pdfCanvas');
    if (!pdfCanvas) {
        console.error('❌ PDF canvas element not found');
        return;
    }
    
    try {
        pdfCanvas.innerHTML = '<div class="loading" style="padding: 20px; text-align: center;">🔄 Loading PDF...</div>';
        
        const loadingTask = pdfjsLib.getDocument(decodeURIComponent(state.pdfUrl));
        state.pdfDoc = await loadingTask.promise;
        state.totalPages = state.pdfDoc.numPages;
        
        pdfCanvas.innerHTML = '<div style="padding: 20px;">✅ PDF loaded! Rendering pages...</div>';
        
        await window.PDFRenderer.renderAllPages();
        await window.TextExtractor.extractAllTexts();
        window.TranslationRenderer.generateTranslationContent();
        window.UIHandlers.setupScrollSync();
        
    } catch (error) {
        console.error('❌ PDF Load Error:', error);
        if (pdfCanvas) {
            const isFileUrl = typeof state.pdfUrl === 'string' && state.pdfUrl.startsWith('file:');
            const fileUrlHint = isFileUrl
                ? `
                    <li><strong>For local PDFs (file://):</strong> open <code>edge://extensions</code> (or <code>chrome://extensions</code>), find <strong>PDF Translator</strong>, and enable <strong>Allow access to file URLs</strong>, then reload the PDF tab.</li>
                  `
                : '';
            pdfCanvas.innerHTML = `
            <div class="error" style="padding: 20px; background: #ffe6e6; border: 1px solid #ff9999; border-radius: 5px; margin: 20px;">
                <h3 style="color: #d32f2f;">❌ Cannot Load PDF</h3>
                <p><strong>Error:</strong> ${error.message}</p>
                <p><strong>URL:</strong> ${state.pdfUrl}</p>
                <hr>
                <h4>Debug Steps:</h4>
                <ol style="text-align: left;">
                    <li>Check if the PDF file exists</li>
                    <li>Verify extension permissions</li>
                    ${fileUrlHint}
                    <li>Try a different PDF file</li>
                    <li>Check browser console for more details</li>
                </ol>
                <button onclick="location.reload()" style="padding: 10px 20px; background: #2196f3; color: white; border: none; border-radius: 4px; cursor: pointer; margin-top: 10px;">🔄 Retry</button>
            </div>
        `;
        }
    }
}

document.addEventListener('keydown', function(e) {
    if (e.key === 'h' || e.key === 'H') {
        window.UIHandlers.toggleTranslationMode();
    }
});
