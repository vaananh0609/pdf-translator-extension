function drawParagraphOnKonva(layer, paragraph) {
    if (!paragraph || !paragraph.text) return;

    const padding = paragraph.padding || {};
    const paddingLeft = padding.left ?? 4;
    const paddingRight = padding.right ?? 4;
    const paddingTop = padding.top ?? 2;
    const paddingBottom = padding.bottom ?? 2;

    const baseFontSize = paragraph.fontSize || 14;
    const fontStyle = paragraph.fontStyle && paragraph.fontStyle !== 'normal' ? `${paragraph.fontStyle} ` : '';
    const fontWeight = paragraph.fontWeight && paragraph.fontWeight !== 'normal' ? `${paragraph.fontWeight} ` : '';
    const fontFamily = paragraph.fontFamily || 'Arial';

    const x = Math.max(0, paragraph.x || 0);
    const y = Math.max(0, paragraph.y || 0);
    const width = Math.max(20, paragraph.width || 200);
    const lineHeight = paragraph.lineHeight || 1.6;

    // Add background if needed
    if (paragraph.background) {
        const bg = new Konva.Rect({
            x: x,
            y: y,
            width: width,
            height: 500, // Will be adjusted
            fill: paragraph.background,
            cornerRadius: 2
        });
        layer.add(bg);
    }

    // Create text with Konva
    const textNode = new Konva.Text({
        x: x + paddingLeft,
        y: y + paddingTop,
        width: width - paddingLeft - paddingRight,
        text: paragraph.text,
        fontSize: baseFontSize,
        fontFamily: fontFamily,
        fontStyle: fontStyle.trim(),
        fontVariant: 'normal',
        align: paragraph.textAlign || 'left',
        verticalAlign: 'top',
        lineHeight: lineHeight,
        fill: paragraph.color || '#000000',
        wrap: 'word',
        ellipsis: false
    });
    layer.add(textNode);

    // Adjust background height based on text height
    if (paragraph.background) {
        const textHeight = textNode.height();
        layer.children[layer.children.length - 2].height(textHeight + paddingTop + paddingBottom);
    }
}

async function drawImageOnKonva(layer, imageItem) {
    if (!imageItem || !imageItem.src) return;
    
    const x = Math.max(0, imageItem.x || 0);
    const y = Math.max(0, imageItem.y || 0);
    const width = Math.max(1, imageItem.width || 100);
    const height = Math.max(1, imageItem.height || 100);
    
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        
        img.onload = function() {
            try {
                const imageNode = new Konva.Image({
                    x: x,
                    y: y,
                    image: img,
                    width: width,
                    height: height
                });
                layer.add(imageNode);
                resolve();
            } catch (error) {
                console.warn('Error drawing image:', error);
                reject(error);
            }
        };
        
        img.onerror = function() {
            console.warn('Cannot load image for export:', imageItem.src);
            const placeholder = new Konva.Rect({
                x: x,
                y: y,
                width: width,
                height: height,
                fill: '#f0f0f0',
                stroke: '#ccc',
                strokeWidth: 1
            });
            layer.add(placeholder);
            
            const text = new Konva.Text({
                x: x,
                y: y,
                width: width,
                height: height,
                text: 'Image',
                fontSize: 12,
                fontFamily: 'Arial',
                align: 'center',
                verticalAlign: 'middle',
                fill: '#999'
            });
            layer.add(text);
            resolve();
        };
        
        img.src = imageItem.src;
    });
}

function dataURLToUint8Array(dataURL) {
    const base64 = dataURL.split(',')[1];
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function createPdfFromJpegImages(pages) {
    if (!pages || pages.length === 0) {
        return new Uint8Array();
    }

    const encoder = new TextEncoder();
    const objects = new Map();
    const pageObjectNumbers = [];
    let nextObjectNumber = 3; // 1: Catalog, 2: Pages

    const pxToPt = value => (value / 96) * 72;

    pages.forEach((page, index) => {
        const imageObjectNumber = nextObjectNumber++;
        const contentObjectNumber = nextObjectNumber++;
        const pageObjectNumber = nextObjectNumber++;

        const widthPt = pxToPt(page.width);
        const heightPt = pxToPt(page.height);
        const imageName = `Im${index}`;

        const imageHeader = `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.data.length} >>\nstream\n`;
        const imageFooter = `\nendstream\n`;
        objects.set(imageObjectNumber, [encoder.encode(imageHeader), page.data, encoder.encode(imageFooter)]);

        const contentStream = `q ${widthPt.toFixed(2)} 0 0 ${heightPt.toFixed(2)} 0 0 cm /${imageName} Do Q\n`;
        const contentBytes = encoder.encode(contentStream);
        const contentHeader = `<< /Length ${contentBytes.length} >>\nstream\n`;
        const contentFooter = `\nendstream\n`;
        objects.set(contentObjectNumber, [encoder.encode(contentHeader), contentBytes, encoder.encode(contentFooter)]);

        const pageDict = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}] /Resources << /XObject << /${imageName} ${imageObjectNumber} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentObjectNumber} 0 R >>\n`;
        objects.set(pageObjectNumber, [encoder.encode(pageDict)]);

        pageObjectNumbers.push(pageObjectNumber);
    });

    const kids = pageObjectNumbers.map(num => `${num} 0 R`).join(' ');
    const pagesDict = `<< /Type /Pages /Count ${pageObjectNumbers.length} /Kids [ ${kids.trim()} ] >>\n`;
    objects.set(2, [encoder.encode(pagesDict)]);

    const catalogDict = '<< /Type /Catalog /Pages 2 0 R >>\n';
    objects.set(1, [encoder.encode(catalogDict)]);

    const header = encoder.encode('%PDF-1.4\n');
    const chunks = [header];
    let offset = header.length;
    const offsets = new Array(nextObjectNumber);
    offsets[0] = 0;

    for (let objNum = 1; objNum < nextObjectNumber; objNum++) {
        offsets[objNum] = offset;
        const objHeader = encoder.encode(`${objNum} 0 obj\n`);
        chunks.push(objHeader);
        offset += objHeader.length;

        const parts = objects.get(objNum) || [encoder.encode('<<>>\n')];
        parts.forEach(part => {
            chunks.push(part);
            offset += part.length;
        });

        const endObj = encoder.encode('endobj\n');
        chunks.push(endObj);
        offset += endObj.length;
    }

    const xrefStart = offset;
    const xrefHeader = encoder.encode(`xref\n0 ${nextObjectNumber}\n`);
    chunks.push(xrefHeader);
    offset += xrefHeader.length;

    const freeEntry = encoder.encode('0000000000 65535 f \n');
    chunks.push(freeEntry);
    offset += freeEntry.length;

    for (let objNum = 1; objNum < nextObjectNumber; objNum++) {
        const entry = encoder.encode(`${offsets[objNum].toString().padStart(10, '0')} 00000 n \n`);
        chunks.push(entry);
        offset += entry.length;
    }

    const trailer = encoder.encode(`trailer\n<< /Size ${nextObjectNumber} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);
    chunks.push(trailer);

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const pdfBytes = new Uint8Array(totalLength);
    let position = 0;
    chunks.forEach(chunk => {
        pdfBytes.set(chunk, position);
        position += chunk.length;
    });

    return pdfBytes;
}

function getTranslatedFileName() {
    const state = window.PDFViewerState;
    if (!state.pdfUrl) {
        return 'translated.pdf';
    }

    try {
        const decoded = decodeURIComponent(state.pdfUrl);
        const fileName = decoded.split(/[\\/]/).pop() || 'document.pdf';
        const base = fileName.replace(/\.pdf$/i, '');
        return `${base || 'document'}-translated.pdf`;
    } catch (error) {
        return 'translated.pdf';
    }
}

async function downloadTranslatedPDF() {
    const state = window.PDFViewerState;
    
    if (state.isDownloadInProgress) {
        return;
    }

    if (!state.pdfDoc) {
        alert('Không tìm thấy tài liệu PDF để tải.');
        return;
    }

    const downloadButton = document.getElementById('downloadTranslatedPdf');

    try {
        state.isDownloadInProgress = true;
        if (downloadButton) {
            downloadButton.disabled = true;
            downloadButton.dataset.originalText = downloadButton.textContent;
            downloadButton.textContent = 'Đang chuẩn bị...';
        }

        await window.Translation.translateAllPagesForExport();

        const pagesForPdf = [];

        for (let pageNum = 1; pageNum <= state.totalPages; pageNum++) {
            const viewport = state.pageViewports[pageNum];
            if (!viewport) {
                continue;
            }

            const meta = state.pageTranslationMeta[pageNum] || {};
            const canvasWidth = Math.round(meta.pdfWidth || viewport.width);
            const canvasHeight = Math.round(meta.overlayHeight || viewport.height);

            // Use Konva Stage for better text rendering
            const stage = new Konva.Stage({
                container: document.createElement('div'),
                width: canvasWidth,
                height: canvasHeight
            });
            const layer = new Konva.Layer();
            stage.add(layer);

            // Add white background
            const bg = new Konva.Rect({
                x: 0,
                y: 0,
                width: canvasWidth,
                height: canvasHeight,
                fill: '#ffffff'
            });
            layer.add(bg);

            const pageData = state.pageTranslationData[pageNum] || [];
            
            for (const item of pageData) {
                if (item.type === 'image') {
                    await drawImageOnKonva(layer, item);
                } else {
                    drawParagraphOnKonva(layer, item);
                }
            }

            layer.draw();
            const dataUrl = stage.toDataURL({ mimeType: 'image/jpeg', quality: 0.92 });
            const imageBytes = dataURLToUint8Array(dataUrl);

            pagesForPdf.push({
                data: imageBytes,
                width: canvasWidth,
                height: canvasHeight
            });
            
            stage.destroy();
        }

        if (pagesForPdf.length === 0) {
            throw new Error('Không có nội dung dịch để xuất.');
        }

        const pdfBytes = createPdfFromJpegImages(pagesForPdf);
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = getTranslatedFileName();
        document.body.appendChild(link);
        link.click();

        setTimeout(() => {
            document.body.removeChild(link);
            URL.revokeObjectURL(blobUrl);
        }, 200);
    } catch (error) {
        console.error('❌ Failed to download translated PDF:', error);
        alert('Không thể tải file PDF đã dịch. Vui lòng thử lại sau.');
    } finally {
        if (downloadButton) {
            downloadButton.disabled = false;
            if (downloadButton.dataset.originalText) {
                downloadButton.textContent = downloadButton.dataset.originalText;
                delete downloadButton.dataset.originalText;
            }
        }
        state.isDownloadInProgress = false;
    }
}

if (typeof window !== 'undefined') {
    window.PDFExport = {
        downloadTranslatedPDF
    };
}

