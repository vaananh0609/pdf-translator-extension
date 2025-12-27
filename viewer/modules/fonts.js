// Font & Text Style Functions

function extractFontFamily(fontName) {
  if (!fontName || typeof fontName !== 'string') return 'Arial, sans-serif';
  
  const normalizedName = fontName.toLowerCase();
  
  // Common font mappings
  const fontMappings = {
    'times': 'Times New Roman, serif',
    'timesnewroman': 'Times New Roman, serif',
    'times-roman': 'Times New Roman, serif',
    'timesroman': 'Times New Roman, serif',
    'arial': 'Arial, sans-serif',
    'arialmt': 'Arial, sans-serif',
    'helvetica': 'Helvetica, Arial, sans-serif',
    'calibri': 'Calibri, Arial, sans-serif',
    'verdana': 'Verdana, Arial, sans-serif',
    'courier': 'Courier New, monospace',
    'georgia': 'Georgia, serif',
    'trebuchet': 'Trebuchet MS, sans-serif',
    'tahoma': 'Tahoma, sans-serif',
    'palatino': 'Palatino, serif'
  };
  
  // Check for exact matches first
  for (const [key, value] of Object.entries(fontMappings)) {
    if (normalizedName.includes(key)) {
      return value;
    }
  }
  
  // Fallback based on serif/sans-serif characteristics
  if (normalizedName.includes('serif') || normalizedName.includes('times')) {
    return 'Times New Roman, serif';
  }
  
  return 'Roboto Condensed, sans-serif';
}

function extractFontWeight(fontName) {
  if (!fontName || typeof fontName !== 'string') return 'normal';
  
  const normalizedName = fontName.toLowerCase();
  
  // Bold variations
  if (normalizedName.includes('bold') || normalizedName.includes('-b') || 
      normalizedName.includes('heavy') || normalizedName.includes('black') ||
      normalizedName.includes('-bd') || normalizedName.includes('_bd') ||
      normalizedName.includes('demi') || normalizedName.includes('semibold') ||
      normalizedName.includes('demibold')) {
    return 'bold';
  }
  
  // Light variations
  if (normalizedName.includes('light') || normalizedName.includes('thin') ||
      normalizedName.includes('-l') || normalizedName.includes('_l')) {
    return '300';
  }
  
  // Medium variations
  if (normalizedName.includes('medium') || normalizedName.includes('-m') || 
      normalizedName.includes('_m')) {
    return '500';
  }
  
  return 'normal';
}

function extractFontStyle(fontName) {
  if (!fontName || typeof fontName !== 'string') return 'normal';
  
  const normalizedName = fontName.toLowerCase();
  
  if (normalizedName.includes('italic') || normalizedName.includes('oblique')) {
    return 'italic';
  }
  
  return 'normal';
}

// Export for use in other modules
if (typeof window !== 'undefined') {
    window.FontUtils = {
        extractFontFamily,
        extractFontWeight,
        extractFontStyle
    };
}

