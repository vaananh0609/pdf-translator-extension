async function extractImagesFromPage(page, pageNum) {
    const images = [];
    
    try {
        if (typeof pdfjsLib === 'undefined') {
            console.error(`❌ Page ${pageNum}: pdfjsLib is not available`);
            return images;
        }
        
        const viewport = page.getViewport({ scale: 1.0 });
        const hiddenCanvas = document.createElement('canvas');
        hiddenCanvas.style.cssText = 'position:absolute;left:-9999px;top:-9999px';
        document.body.appendChild(hiddenCanvas);
        
        let renderSuccess = false;
        try {
            hiddenCanvas.width = viewport.width;
            hiddenCanvas.height = viewport.height;
            await page.render({ canvasContext: hiddenCanvas.getContext('2d'), viewport }).promise;
            renderSuccess = true;
            await new Promise(r => requestAnimationFrame(r));
            await new Promise(r => setTimeout(r, 100));
        } catch (renderError) {
            console.warn(`⚠️ Page ${pageNum}: Render failed:`, renderError.message);
        }
        
        await new Promise(resolve => setTimeout(resolve, renderSuccess ? 200 : 400));
        
        const imageReferences = [];
        const formReferences = [];
        
        try {
            const resources = await page.dict?.getAsync('Resources');
            const xObjectDict = await resources?.getAsync('XObject');
            if (xObjectDict) {
                const xObjectKeys = xObjectDict.getKeys();
                for (const key of xObjectKeys) {
                    try {
                        const xObject = await xObjectDict.get(key);
                        const subtype = await xObject?.getAsync('Subtype');
                        const subtypeName = subtype?.name || (typeof subtype === 'string' ? subtype : null);
                        if (subtypeName === 'Image') {
                            imageReferences.push({ name: key, transform: [1, 0, 0, 1, 0, 0] });
                        } else if (subtypeName === 'Form') {
                            formReferences.push({ name: key, transform: [1, 0, 0, 1, 0, 0] });
                        }
                    } catch (err) {}
                }
            }
        } catch (resourceError) {}
        
        const opList = await page.getOperatorList();
        if (!opList) {
            if (imageReferences.length === 0 && formReferences.length === 0) {
                console.warn(`⚠️ Page ${pageNum}: No operator list and no images in resources`);
            }
        } else {
            const fnIds = opList.fnIds || {};
            const fnArray = opList.fnArray || [];
            const argsArray = opList.argsArray || [];
            
            const getOpName = (fn) => {
                if (typeof fn === 'string') return fn;
                if (fnIds[fn]) return fnIds[fn];
                if (typeof pdfjsLib !== 'undefined' && pdfjsLib.OPS) {
                    for (const key in pdfjsLib.OPS) {
                        if (pdfjsLib.OPS[key] === fn) return key;
                    }
                }
                if (typeof fn === 'number') {
                    const operatorMap = { 1: 'dependency', 10: 'save', 11: 'restore', 12: 'transform', 
                        13: 'paintXObject', 14: 'paintImageXObject', 15: 'paintInlineImageXObject',
                        19: 'paintFormXObject', 20: 'paintFormXObjectBegin', 63: 'Do', 64: 'Do',
                        82: 'paintFormXObject', 83: 'paintFormXObjectBegin', 84: 'paintImageXObject', 
                        85: 'paintInlineImageXObject', 86: 'paintJpegXObject' };
                    if (operatorMap[fn]) return operatorMap[fn];
                }
                return fn;
            };
            
            const getObjectName = (args) => {
                if (!args || args.length === 0) return null;
                if (typeof args[0] === 'string') return args[0];
                if (Array.isArray(args[0]) && args[0].length > 0) {
                    return typeof args[0][0] === 'string' ? args[0][0] : String(args[0][0]);
                }
                return null;
            };
            
            const getBboxFromPath = (i) => {
                for (let j = Math.max(0, i - 5); j < i; j++) {
                    if (getOpName(fnArray[j]) === 'constructPath' && argsArray[j]?.[1]?.length >= 6) {
                        const coords = argsArray[j][1];
                        const xCoords = [], yCoords = [];
                        for (let k = 0; k < coords.length; k += 2) {
                            if (k + 1 < coords.length) {
                                xCoords.push(coords[k]);
                                yCoords.push(coords[k + 1]);
                            }
                        }
                        if (xCoords.length > 0) {
                            return { minX: Math.min(...xCoords), maxX: Math.max(...xCoords), 
                                minY: Math.min(...yCoords), maxY: Math.max(...yCoords) };
                        }
                    }
                }
                return null;
            };
            
            const transformStack = [];
            let currentTransform = [1, 0, 0, 1, 0, 0];
            
            for (let i = 0; i < fnArray.length; i++) {
                const fn = fnArray[i];
                const args = argsArray[i];
                const opName = getOpName(fn);
                const opNameStr = String(opName).toLowerCase();
                
                if (opName === 'transform' || opName === 'concatMatrix' || opName === 'cm') {
                    if (args?.length >= 6) {
                        transformStack.push([...currentTransform]);
                        currentTransform = multiplyMatrix(currentTransform, args);
                    }
                } else if (opName === 'restoreState' || opName === 'restore' || opName === 'Q') {
                    if (transformStack.length > 0) currentTransform = transformStack.pop();
                } else if (opName === 'saveState' || opName === 'save' || opName === 'q') {
                    transformStack.push([...currentTransform]);
                } else if (opName === 'dependency' && args?.length > 0) {
                    const depName = getObjectName(args);
                    if (depName && (depName.toLowerCase().includes('img') || depName.toLowerCase().includes('image'))) {
                        const bbox = getBboxFromPath(i);
                        imageReferences.push({ name: depName, transform: [...currentTransform], bbox });
                        formReferences.push({ name: depName, transform: [...currentTransform], bbox });
                    }
                } else if (opName === 'setFillColorN' && args?.[0] === 'TilingPattern' && args[2]?.fnArray) {
                    const patternTransform = args[1]?.length === 6 ? args[1] : [1, 0, 0, 1, 0, 0];
                    for (let pIdx = 0; pIdx < args[2].fnArray.length; pIdx++) {
                        if (args[2].fnArray[pIdx] === 85 || String(args[2].fnArray[pIdx]).includes('inlineimage')) {
                            await extractInlineImage(args[2].argsArray[pIdx], 
                                multiplyMatrix(currentTransform, patternTransform), viewport, images);
                        }
                    }
                } else if (opNameStr.includes('image') && !opNameStr.includes('inline')) {
                    const objectName = getObjectName(args);
                    if (objectName) imageReferences.push({ name: objectName, transform: [...currentTransform] });
                } else if (opName === 'Do' || opName === 63 || opName === 64) {
                    const objectName = getObjectName(args);
                    if (objectName) {
                        imageReferences.push({ name: objectName, transform: [...currentTransform] });
                        formReferences.push({ name: objectName, transform: [...currentTransform] });
                    }
                } else if (opNameStr.includes('form')) {
                    const objectName = getObjectName(args);
                    if (objectName) formReferences.push({ name: objectName, transform: [...currentTransform] });
                } else if (opNameStr.includes('inline') || opName === 15 || opName === 85) {
                    await extractInlineImage(args, currentTransform, viewport, images);
                }
            }
        }
        
        await new Promise(resolve => setTimeout(resolve, 100));
        
        for (const ref of imageReferences) {
            await extractImageXObjectWithRetry(page, pageNum, ref.name, ref.transform, viewport, images, 3, hiddenCanvas);
        }
        for (const ref of formReferences) {
            await extractFormXObject(page, ref.name, ref.transform, viewport, images, ref.bbox, hiddenCanvas);
        }
        
        if (images.length === 0 && (imageReferences.length > 0 || formReferences.length > 0)) {
            console.warn(`⚠️ Page ${pageNum}: Found ${imageReferences.length} image refs + ${formReferences.length} form refs but extracted 0 images`);
        }
        
        if (hiddenCanvas?.parentNode) hiddenCanvas.parentNode.removeChild(hiddenCanvas);
    } catch (error) {
        console.error(`Lỗi khi phân tích operator list cho trang ${pageNum}:`, error);
        if (hiddenCanvas?.parentNode) hiddenCanvas.parentNode.removeChild(hiddenCanvas);
    }
    
    return images;
}

async function extractImageXObjectWithRetry(page, pageNum, imageName, transform, viewport, images, maxRetries = 3, fallbackCanvas = null) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            await extractImageXObject(page, pageNum, imageName, transform, viewport, images, fallbackCanvas);
            return;
        } catch (error) {
            if (error.message?.includes("isn't resolved yet") && attempt < maxRetries - 1) {
                try { await page.getOperatorList(); } catch {}
                await new Promise(r => setTimeout(r, 100 * Math.pow(2, attempt)));
            } else return;
        }
    }
}

async function extractImageXObject(page, pageNum, imageName, transform, viewport, images, fallbackCanvas = null) {
    try {
        let imgObj;
        try {
            imgObj = await page.objs.get(imageName);
        } catch (getError) {
            if (getError.message?.includes("isn't resolved yet")) throw getError;
            return;
        }
        
        if (!imgObj || (imgObj.subtype && imgObj.subtype !== 'Image')) return;
        
        const [a, b, c, d, e, f] = transform;
        const width = Math.sqrt(a * a + b * b);
        const height = Math.sqrt(c * c + d * d);
        const x = e, y = f;
        
        const [pixelX, pixelY] = viewport.convertToViewportPoint(x, y);
        const bottomRight = viewport.convertToViewportPoint(x + width, y);
        const topLeft = viewport.convertToViewportPoint(x, y + height);
        const pixelWidth = Math.abs(bottomRight[0] - pixelX);
        const pixelHeight = Math.abs(topLeft[1] - pixelY);
        
        let imageDataUrl = null;
        const imgWidth = imgObj.width || Math.round(width) || 100;
        const imgHeight = imgObj.height || Math.round(height) || 100;
        
        try {
            if (imgObj.data instanceof Uint8ClampedArray) {
                const canvas = document.createElement('canvas');
                canvas.width = imgWidth;
                canvas.height = imgHeight;
                const ctx = canvas.getContext('2d');
                let imageData;
                if (imgObj.data.length === imgWidth * imgHeight * 4) {
                    imageData = new ImageData(imgObj.data, imgWidth, imgHeight);
                } else if (imgObj.data.length === imgWidth * imgHeight * 3) {
                    const rgbaData = new Uint8ClampedArray(imgWidth * imgHeight * 4);
                    for (let i = 0; i < imgObj.data.length; i += 3) {
                        const idx = (i / 3) * 4;
                        rgbaData[idx] = imgObj.data[i];
                        rgbaData[idx + 1] = imgObj.data[i + 1];
                        rgbaData[idx + 2] = imgObj.data[i + 2];
                        rgbaData[idx + 3] = 255;
                    }
                    imageData = new ImageData(rgbaData, imgWidth, imgHeight);
                } else {
                    imageData = ctx.createImageData(imgWidth, imgHeight);
                }
                ctx.putImageData(imageData, 0, 0);
                imageDataUrl = canvas.toDataURL('image/png');
            } else if (imgObj.data instanceof ImageData) {
                const canvas = document.createElement('canvas');
                canvas.width = imgObj.data.width;
                canvas.height = imgObj.data.height;
                canvas.getContext('2d').putImageData(imgObj.data, 0, 0);
                imageDataUrl = canvas.toDataURL('image/png');
            } else if (imgObj.data instanceof Uint8Array) {
                imageDataUrl = URL.createObjectURL(new Blob([imgObj.data], { type: 'image/png' }));
            } else if (typeof imgObj.data === 'string') {
                imageDataUrl = imgObj.data;
            } else if (imgObj instanceof HTMLImageElement || imgObj instanceof HTMLCanvasElement) {
                const canvas = document.createElement('canvas');
                canvas.width = imgObj.width || imgWidth;
                canvas.height = imgObj.height || imgHeight;
                canvas.getContext('2d').drawImage(imgObj, 0, 0);
                imageDataUrl = canvas.toDataURL('image/png');
            }
        } catch (imgError) {
            console.warn(`⚠️ Page ${pageNum || '?'}: Convert image "${imageName}" failed:`, imgError.message || imgError);
        }
        
        let finalImageDataUrl = imageDataUrl;
        if (!finalImageDataUrl && fallbackCanvas) {
            finalImageDataUrl = createFallbackImageFromCanvas(fallbackCanvas, pixelX, pixelY, pixelWidth, pixelHeight);
        }

        if (finalImageDataUrl) {
            images.push({
                type: 'xobject', name: imageName, imageData: imgObj?.data || null, imageDataUrl: finalImageDataUrl,
                pdfX: x, pdfY: y, pdfWidth: width, pdfHeight: height,
                pixelX, pixelY, pixelWidth, pixelHeight,
                originalWidth: imgObj.width || Math.round(width),
                originalHeight: imgObj.height || Math.round(height),
                transform,
                needsRendering: !imageDataUrl && !!finalImageDataUrl
            });
        } else {
            console.warn(`⚠️ Page ${pageNum || '?'}: Image "${imageName}" has no convertible data format`);
        }
    } catch (error) {
        if (!error.message?.includes("isn't resolved yet")) {
            console.warn(`⚠️ Page ${pageNum || '?'}: Extract image "${imageName}" failed:`, error.message || error);
        }
    }
}

async function extractInlineImage(args, transform, viewport, images) {
    try {
        const imageDict = args[0];
        const imageData = args[1];
        if (!imageDict || !imageData) return;
        
        const width = imageDict.width || 100;
        const height = imageDict.height || 100;
        const [a, b, c, d, e, f] = transform;
        const x = e, y = f;
        
        const [pixelX, pixelY] = viewport.convertToViewportPoint(x, y);
        const viewportWidth = viewport.convertToViewportPoint(x + width, y);
        const viewportHeight = viewport.convertToViewportPoint(x, y + height);
        const pixelWidth = Math.abs(viewportWidth[0] - pixelX);
        const pixelHeight = Math.abs(viewportHeight[1] - pixelY);
        
        let imageDataUrl = null;
        try {
            const filter = imageDict.filter;
            if (filter === 'DCTDecode' || (Array.isArray(filter) && filter.includes('DCTDecode'))) {
                imageDataUrl = URL.createObjectURL(new Blob([imageData], { type: 'image/jpeg' }));
            } else {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                const imageDataArray = new Uint8ClampedArray(width * height * 4);
                if (imageDict.colorSpace === 'DeviceRGB') {
                    for (let i = 0; i < imageData.length && i < imageDataArray.length; i += 3) {
                        const idx = (i / 3) * 4;
                        imageDataArray[idx] = imageData[i];
                        imageDataArray[idx + 1] = imageData[i + 1] || 0;
                        imageDataArray[idx + 2] = imageData[i + 2] || 0;
                        imageDataArray[idx + 3] = 255;
                    }
                }
                ctx.putImageData(new ImageData(imageDataArray, width, height), 0, 0);
                imageDataUrl = canvas.toDataURL('image/png');
            }
        } catch (imgError) {
            console.warn('Convert inline image failed:', imgError);
        }
        
        if (imageDataUrl) {
            images.push({
                type: 'inline', name: `inline-${images.length}`, imageData, imageDataUrl,
                pdfX: x, pdfY: y, pdfWidth: width, pdfHeight: height,
                pixelX, pixelY, pixelWidth, pixelHeight,
                originalWidth: width, originalHeight: height, transform, imageDict
            });
        }
    } catch (error) {
        console.warn('Extract inline image failed:', error);
    }
}

async function extractFormXObject(page, formName, transform, viewport, images, bboxFromPath = null, fallbackCanvas = null) {
    try {
        let formObj = null, formDict = null;
        try {
            formObj = await page.objs.get(formName);
            try {
                const resources = await page.dict?.getAsync('Resources');
                const xObjectDict = await resources?.getAsync('XObject');
                const formRef = xObjectDict?.get(formName);
                if (formRef) formDict = await formRef;
            } catch {}
        } catch (err) {
            try {
                if (page.commonObjs?.get) formObj = await page.commonObjs.get(formName);
            } catch {
                return;
            }
        }
        
        const [a, b, c, d, e, f] = transform;
        let width = Math.sqrt(a * a + b * b);
        let height = Math.sqrt(c * c + d * d);
        let x = e, y = f;
        
        if (bboxFromPath) {
            width = bboxFromPath.maxX - bboxFromPath.minX;
            height = bboxFromPath.maxY - bboxFromPath.minY;
            x = e + bboxFromPath.minX;
            y = f + bboxFromPath.minY;
        } else if (formDict) {
            try {
                const bbox = await formDict.getAsync('BBox');
                if (bbox?.length === 4) {
                    const formWidth = bbox[2] - bbox[0];
                    const formHeight = bbox[3] - bbox[1];
                    if (formWidth > 0 && formHeight > 0) {
                        const scaleX = Math.sqrt(a * a + b * b);
                        const scaleY = Math.sqrt(c * c + d * d);
                        width = formWidth * Math.max(scaleX, 1);
                        height = formHeight * Math.max(scaleY, 1);
                        x = e + bbox[0];
                        y = f + bbox[1];
                    }
                }
            } catch {}
        }
        
        if (width < 10 || height < 10) {
            width = width < 10 ? 400 : width;
            height = height < 10 ? 300 : height;
        }
        
        const [pixelX, pixelY] = viewport.convertToViewportPoint(x, y);
        const bottomRight = viewport.convertToViewportPoint(x + width, y);
        const topLeft = viewport.convertToViewportPoint(x, y + height);
        const pixelWidth = Math.abs(bottomRight[0] - pixelX);
        const pixelHeight = Math.abs(topLeft[1] - pixelY);
        
        images.push({
            type: 'form-xobject', name: formName, formObj,
            pdfX: x, pdfY: y, pdfWidth: width, pdfHeight: height,
            pixelX, pixelY, pixelWidth, pixelHeight, transform, needsRendering: true
        });
    } catch (error) {
        if (!error.message?.includes("isn't resolved") && !error.message?.includes("not available")) {
            console.warn(`⚠️ Extract Form XObject "${formName}" failed:`, error.message || error);
        }
    }
}

function createFallbackImageFromCanvas(canvas, pixelX, pixelY, pixelWidth, pixelHeight) {
    try {
        if (!canvas || !canvas.width || !canvas.height) return null;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const safeWidth = Math.max(1, Math.round(pixelWidth));
        const safeHeight = Math.max(1, Math.round(pixelHeight));
        if (safeWidth === 0 || safeHeight === 0) return null;

        const left = Math.max(0, Math.min(canvas.width - 1, Math.round(Math.min(pixelX, pixelX + pixelWidth))));
        const top = Math.max(0, Math.min(canvas.height - 1, Math.round(Math.min(pixelY, pixelY + pixelHeight))));
        const boundedWidth = Math.max(1, Math.min(canvas.width - left, safeWidth));
        const boundedHeight = Math.max(1, Math.min(canvas.height - top, safeHeight));

        const imageData = ctx.getImageData(left, top, boundedWidth, boundedHeight);
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = boundedWidth;
        tempCanvas.height = boundedHeight;
        const tempCtx = tempCanvas.getContext('2d');
        if (!tempCtx) return null;
        tempCtx.putImageData(imageData, 0, 0);
        return tempCanvas.toDataURL('image/png');
    } catch (error) {
        return null;
    }
}

function multiplyMatrix(a, b) {
    return [
        a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
        a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
        a[0] * b[4] + a[1] * b[5] + a[4], a[2] * b[4] + a[3] * b[5] + a[5]
    ];
}

if (typeof window !== 'undefined') {
    window.ImageExtractor = { extractImagesFromPage };
}

