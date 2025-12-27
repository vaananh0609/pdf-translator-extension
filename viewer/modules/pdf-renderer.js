// PDF Rendering Functions

async function renderAllPages() {
    const state = window.PDFViewerState;
    const container = document.getElementById('pdfCanvas');
    container.innerHTML = '';
    
    for (let pageNum = 1; pageNum <= state.totalPages; pageNum++) {
        await renderPage(pageNum);
    }
}

async function renderPage(pageNum) {
    const state = window.PDFViewerState;
    
    const page = await state.pdfDoc.getPage(pageNum);
    
    // Create page container
    const pageContainer = document.createElement('div');
    pageContainer.className = 'pdf-page-container';
    pageContainer.setAttribute('data-page-num', pageNum);
    
    // Add page label
    const pageLabel = document.createElement('div');
    pageLabel.className = 'page-label';
    pageLabel.textContent = `Page ${pageNum}`;
    pageContainer.appendChild(pageLabel);
    
    // Create and render canvas
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-page';
    const context = canvas.getContext('2d');
    
    const viewport = page.getViewport({ scale: 1.5 });
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    
    // 🎯 Store viewport for coordinate calculations
    state.pageViewports[pageNum] = viewport;
    
    pageContainer.appendChild(canvas);
    document.getElementById('pdfCanvas').appendChild(pageContainer);
    
    // 🎨 Render PDF page to canvas
    await page.render({
        canvasContext: context,
        viewport: viewport
    }).promise;
}

// Export for use in other modules
if (typeof window !== 'undefined') {
    window.PDFRenderer = {
        renderAllPages
    };
}

