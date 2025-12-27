// API Configuration for PDF Translator Extension
// Direct Microsoft Translator API only

const API_CONFIG = {
    // Microsoft Translator API
    MICROSOFT_ENDPOINT: 'https://api.cognitive.microsofttranslator.com',
    API_VERSION: '3.0',
    // IMPORTANT: Never commit real subscription keys to Git.
    // Set this via the extension popup (stored in chrome.storage.local).
    KEY: '',
    REGION: 'southeastasia'
};

// Export for use in other modules
if (typeof window !== 'undefined') {
    window.API_CONFIG = API_CONFIG;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = API_CONFIG;
}