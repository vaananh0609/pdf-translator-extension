function calculateAverageFontSize(textItems) {
    if (!textItems || textItems.length === 0) return 12;
    const total = textItems.reduce((sum, item) => sum + (item.fontSize || 12), 0);
    return total / textItems.length;
}

function groupLinesIntoParagraphs(lineGroups, paragraphGap = 18) {
    if (!lineGroups || lineGroups.length === 0) return [];
    
    // Calculate max line width across all lines
    let maxLineWidth = 0;
    lineGroups.forEach(line => {
        let lineWidth = 0;
        line.items.forEach(item => {
            lineWidth += (item.width || 0);
        });
        maxLineWidth = Math.max(maxLineWidth, lineWidth);
    });
    
    const paragraphs = [];
    let currentParagraph = [lineGroups[0]];

    for (let i = 1; i < lineGroups.length; i++) {
        const prevLine = lineGroups[i - 1];
        const currLine = lineGroups[i];
        
        // Calculate various metrics for paragraph detection
        const verticalGap = Math.abs(prevLine.y - currLine.y) - (prevLine.height || 12);
        const horizontalAlignment = Math.abs(prevLine.items[0]?.x - currLine.items[0]?.x) || 0;
        
        // Get text content for additional analysis
        const prevText = prevLine.items.map(i => i.text).join(' ').trim();
        const currText = currLine.items.map(i => i.text).join(' ').trim();
        
        // Detect font style differences between lines
        const prevItems = prevLine.items;
        const currItems = currLine.items;
        
        // Calculate average font sizes for both lines
        const prevFontSize = prevItems.reduce((sum, item) => sum + (item.fontSize || 12), 0) / prevItems.length;
        const currFontSize = currItems.reduce((sum, item) => sum + (item.fontSize || 12), 0) / currItems.length;
        
        // Check for font weight differences
        const prevIsBold = prevItems.some(i => 
            i.fontWeight === 'bold' || (i.fontName && i.fontName.toLowerCase().includes('bold'))
        );
        const currIsBold = currItems.some(i => 
            i.fontWeight === 'bold' || (i.fontName && i.fontName.toLowerCase().includes('bold'))
        );
        
        // Check for significant font size difference (more than 15%)
        const fontSizeDiff = Math.abs(prevFontSize - currFontSize) / Math.max(prevFontSize, currFontSize);
        const hasFontSizeDiff = fontSizeDiff > 0.15;
        
        // Check for font weight difference
        const hasFontWeightDiff = prevIsBold !== currIsBold;
        
        // Check for ALL CAPS heading (prev line is all caps)
        const prevIsAllCaps = /^[A-Z][A-Z\s]+$/.test(prevText) && prevText.length >= 5;
        const currIsAllCaps = /^[A-Z][A-Z\s]+$/.test(currText) && currText.length >= 5;
        const hasAllCapsTransition = prevIsAllCaps && !currIsAllCaps; // ALL CAPS followed by normal text
        
        // Calculate prev line width to check if it's full-width
        let prevLineWidth = 0;
        prevLine.items.forEach(item => {
            prevLineWidth += (item.width || 0);
        });
        const prevLineIsMaxWidth = Math.abs(prevLineWidth - maxLineWidth) < maxLineWidth * 0.05; // Within 5% of max
        
        // Check if curr line has special markers
        const hasCurrMarker = currText.match(/^\d+\./) || currText.match(/^[A-Z][a-z]+:/) || currText.match(/^[•\-\*\+]\s/);
        
        // Check if lines should be merged (same paragraph)
        const shouldMerge = verticalGap <= paragraphGap * 0.5 && prevLineIsMaxWidth && !hasCurrMarker && !hasFontSizeDiff && !hasFontWeightDiff;
        
        const isNewParagraph = 
            !shouldMerge && (  // Only check other conditions if NOT merging
            verticalGap > paragraphGap ||
            (verticalGap > paragraphGap * 0.7 && horizontalAlignment > 20) ||
            prevText.match(/[.!?]\s*$/) && currText.match(/^[A-Z]/) ||
            currText.match(/^\d+\./) ||
            currText.match(/^[A-Z][a-z]+:/) ||
            currText.match(/^[•\-\*\+]\s/) || // Bullet points indicate new paragraph
            (verticalGap > paragraphGap * 0.5 && prevText.length < 50) ||
            hasFontSizeDiff || // Different font sizes indicate different paragraph
            hasFontWeightDiff || // Different font weights indicate different paragraph
            hasAllCapsTransition); // ALL CAPS heading followed by body text

        if (isNewParagraph) {
            paragraphs.push(currentParagraph);
            currentParagraph = [currLine];
        } else {
            currentParagraph.push(currLine);
        }
    }
    
    // Add the last paragraph
    if (currentParagraph.length) {
        paragraphs.push(currentParagraph);
    }
    
    // Don't merge short paragraphs anymore - keep them separate as they might be headings
    return paragraphs;
}

function classifyParagraphType(paragraphLines, avgFontSize) {
    // Combine all text from the paragraph
    const paragraphText = paragraphLines
        .map(line => line.items.map(i => i.text).join(' '))
        .join(' ')
        .trim();

    // Get all text items from all lines in the paragraph
    const allItems = paragraphLines.flatMap(l => l.items);
    const paragraphFontSize = allItems.reduce((s, i) => s + (i.fontSize || 12), 0) / allItems.length;

    // Check formatting characteristics
    const isBold = allItems.some(i => 
        i.fontWeight === 'bold' || 
        (i.fontName && i.fontName.toLowerCase().includes('bold'))
    );
    const isItalic = allItems.some(i => 
        i.fontStyle === 'italic' || 
        (i.fontName && i.fontName.toLowerCase().includes('italic'))
    );
    
    const textLength = paragraphText.length;
    const lineCount = paragraphLines.length;
    const wordsCount = paragraphText.split(/\s+/).length;

    // Pattern-based detection
    const isNumberedHeading = /^\d+(\.\d+)*\.?\s/.test(paragraphText);
    const isCaption = /^(Figure|Table|Fig\.|Tab\.|Hình|Bảng|Image|Chart|Graph)\s*\d+/i.test(paragraphText);
    const isListItem = /^[•\-\*]\s/.test(paragraphText) || /^\([a-z]\)\s/.test(paragraphText);
    const isReference = /^\[\d+\]/.test(paragraphText) || /^References?\s*$/i.test(paragraphText);
    const isTitle = /^[A-Z][A-Z\s]+$/.test(paragraphText) && textLength < 100; // ALL CAPS titles
    const isAllCaps = /^[A-Z][A-Z\s]+$/.test(paragraphText) && textLength >= 100; // ALL CAPS headings
    const isAbstract = /^Abstract\s*:?/i.test(paragraphText);
    const isConclusion = /^(Conclusion|Summary|Results?|Tóm tắt)\s*:?/i.test(paragraphText);
    const isSectionHeading = /^(Chapter|Section|Đề tài|Tiêu đề|Chương)\s*\d*/i.test(paragraphText);

    // Size-based classification with better thresholds
    const isLargeFont = paragraphFontSize > avgFontSize * 1.15;
    const isSmallFont = paragraphFontSize < avgFontSize * 0.85;
    const isShort = textLength < 100;
    const isVeryShort = textLength < 40;
    const isLong = textLength > 200;

    // Priority 1: Explicit captions (highest priority)
    if (isCaption || isReference) {
        return 'caption';
    }
    
    // Priority 2: Explicit headings
    if (isTitle || isAbstract || isConclusion || isSectionHeading || isAllCaps) {
        return 'heading';
    }
    
    // Priority 3: Numbered headings (like "1. Introduction")
    if (isNumberedHeading) {
        return 'heading';
    }
    
    // Priority 4: Headings based on formatting (Bold + Large font OR Bold + Short text OR Bold + 1 line)
    if ((isLargeFont && isBold) || (isBold && isVeryShort) || (isBold && lineCount === 1 && isShort) || (isBold && lineCount === 1)) {
        return 'heading';
    }
    
    // Priority 5: List items (bullet points, etc.) - treat as body text
    if (isListItem) {
        return 'body';
    }
    
    // Priority 6: Caption characteristics (Small font + Italic OR Italic + Short text)
    if ((isSmallFont && isItalic) || (isItalic && isVeryShort)) {
        return 'caption';
    }
    
    // Priority 7: Body text characteristics (Long text OR Multiple lines/words) - but not if bold
    if ((isLong || lineCount > 3 || wordsCount > 25) && !isBold) {
        return 'body';
    }
    
    // Priority 8: Bold paragraphs that didn't match earlier - treat as headings
    if (isBold) {
        return 'heading';
    }
    
    // Priority 9: Default classification based on remaining characteristics
    if ((textLength > 50 && !isVeryShort && !isItalic) || (lineCount >= 2 && textLength > 80)) {
        return 'body';
    }

    // Default to body
    return 'body';
}

function groupTextItemsByLines(textItems, tolerance = 6) {
    if (!textItems || textItems.length === 0) return [];
    
    const lines = [];
    const sortedItems = [...textItems].sort((a, b) => b.y - a.y);
    
    sortedItems.forEach((item) => {
        if (!item.text || !item.text.trim()) {
            return;
        }
        
        const itemY = item.y;
        const itemHeight = item.height || 12;
        const itemFontSize = item.fontSize || 12;
        const adjustedTolerance = Math.max(tolerance, itemFontSize * 0.3);
        
        let targetLine = lines.find(line => {
            const yDiff = Math.abs(line.y - itemY);
            return yDiff <= adjustedTolerance;
        });
        
        if (!targetLine) {
            targetLine = { 
                y: itemY, 
                height: itemHeight,
                fontSize: itemFontSize,
                items: [] 
            };
            lines.push(targetLine);
        } else {
            targetLine.height = Math.max(targetLine.height || 12, itemHeight);
            targetLine.fontSize = Math.max(targetLine.fontSize || 12, itemFontSize);
        }
        
        targetLine.items.push(item);
    });
    
    lines.sort((a, b) => b.y - a.y);
    lines.forEach((line) => {
        line.items.sort((a, b) => a.x - b.x);
    });
    
    return lines;
}
if (typeof window !== 'undefined') {
    window.ParagraphTranslator = {
        calculateAverageFontSize,
        groupLinesIntoParagraphs,
        classifyParagraphType,
        groupTextItemsByLines
    };
}

