// Background script for PDF Translator Extension
// Simple approach: Add button to PDF pages

console.log('PDF Translator Extension background script loaded');

// Initialize extension when installed
chrome.runtime.onInstalled.addListener(() => {
  console.log('PDF Translator Extension installed');
});

// Listen for tab updates to detect PDF pages
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    // Check if it's a PDF URL
    if (tab.url.toLowerCase().includes('.pdf')) {
      console.log('PDF page detected:', tab.url);
      
      // Inject a button to open custom viewer
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: addPDFViewerButton,
        args: [tab.url]
      });
    }
  }
});

// Function to inject into PDF pages
function addPDFViewerButton(pdfUrl) {
  const LANGUAGE_OPTIONS = [
    { value: 'en', label: 'English' },
    { value: 'vi', label: 'Vietnamese' },
    { value: 'zh', label: 'Chinese' },
    { value: 'ja', label: 'Japanese' },
    { value: 'ko', label: 'Korean' },
    { value: 'fr', label: 'French' },
    { value: 'de', label: 'German' },
    { value: 'es', label: 'Spanish' },
    { value: 'ru', label: 'Russian' }
  ];

  const existingContainer = document.getElementById('pdf-translator-controls');
  if (existingContainer) {
    existingContainer.remove();
  }

  const legacyButton = document.getElementById('pdf-translator-btn');
  if (legacyButton) {
    legacyButton.remove();
  }

  const container = document.createElement('div');
  container.id = 'pdf-translator-controls';
  container.style.cssText = `
    position: fixed;
    top: 80px;
    right: 20px;
    z-index: 10000;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    width: 240px;
    background: rgba(255,255,255,0.95);
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0,0,0,0.2);
    border: 1px solid rgba(0,0,0,0.1);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  `;

  const title = document.createElement('div');
  title.textContent = 'PDF Translator';
  title.style.cssText = `
    font-size: 16px;
    font-weight: 700;
    color: #0f172a;
  `;

  const instructions = document.createElement('div');
  instructions.textContent = 'Choose languages before opening the translator.';
  instructions.style.cssText = `
    font-size: 12px;
    color: #475569;
    line-height: 1.4;
  `;

  const createSelectGroup = (labelText, selectId, includeAuto = false) => {
    const group = document.createElement('label');
    group.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: #1e293b;
      font-weight: 600;
    `;

    const label = document.createElement('span');
    label.textContent = labelText;

    const select = document.createElement('select');
    select.id = selectId;
    select.style.cssText = `
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid #cbd5f5;
      background: #f8fafc;
      color: #0f172a;
      font-size: 13px;
      cursor: pointer;
      outline: none;
      transition: border-color 0.2s ease;
    `;

    select.addEventListener('focus', () => {
      select.style.borderColor = '#3b82f6';
    });

    select.addEventListener('blur', () => {
      select.style.borderColor = '#cbd5f5';
    });

    if (includeAuto) {
      const option = document.createElement('option');
      option.value = 'auto';
      option.textContent = 'Auto Detect';
      select.appendChild(option);
    }

    LANGUAGE_OPTIONS.forEach(lang => {
      const option = document.createElement('option');
      option.value = lang.value;
      option.textContent = lang.label;
      select.appendChild(option);
    });

    group.appendChild(label);
    group.appendChild(select);

    return { group, select };
  };

  const sourceGroup = createSelectGroup('Source language', 'pdf-translator-source', true);
  sourceGroup.select.value = 'auto';

  const targetGroup = createSelectGroup('Target language', 'pdf-translator-target');
  targetGroup.select.value = 'vi';

  const button = document.createElement('button');
  button.id = 'pdf-translator-btn';
  button.textContent = 'Open PDF Translator';
  button.style.cssText = `
    margin-top: 4px;
    padding: 12px 20px;
    background: #0078d4;
    color: #ffffff;
    border: none;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.3s ease;
    box-shadow: 0 6px 18px rgba(15, 118, 255, 0.25);
  `;

  button.addEventListener('mouseover', () => {
    button.style.background = '#106ebe';
    button.style.transform = 'translateY(-1px)';
  });

  button.addEventListener('mouseout', () => {
    button.style.background = '#0078d4';
    button.style.transform = 'translateY(0)';
  });

  button.addEventListener('click', () => {
    const sourceLang = sourceGroup.select.value || 'auto';
    const targetLang = targetGroup.select.value || 'vi';
    const viewerUrl = `${chrome.runtime.getURL('viewer/viewer.html')}?file=${encodeURIComponent(pdfUrl)}&sourceLang=${encodeURIComponent(sourceLang)}&targetLang=${encodeURIComponent(targetLang)}`;
    window.location.href = viewerUrl;
  });

  container.appendChild(title);
  container.appendChild(instructions);
  container.appendChild(sourceGroup.group);
  container.appendChild(targetGroup.group);
  container.appendChild(button);

  document.body.appendChild(container);

  console.log('PDF Translator controls added to page');
}