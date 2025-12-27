// Popup script for PDF Translator Extension

document.addEventListener('DOMContentLoaded', function() {
    const saveBtn = document.getElementById('saveBtn');
    const keyInput = document.getElementById('msTranslatorKey');
    const regionInput = document.getElementById('msTranslatorRegion');
    const status = document.getElementById('status');

    const setStatus = (message, isError = false) => {
        if (!status) return;
        status.textContent = message || '';
        status.classList.toggle('error', !!isError);
    };

    const storage = globalThis.chrome?.storage?.local;
    if (!storage) {
        setStatus('Không truy cập được chrome.storage (môi trường không phải extension).', true);
        saveBtn?.setAttribute('disabled', 'disabled');
        return;
    }

    storage.get(['msTranslatorKey', 'msTranslatorRegion'], (items) => {
        const data = items || {};
        if (keyInput) keyInput.value = data.msTranslatorKey || '';
        if (regionInput) regionInput.value = data.msTranslatorRegion || 'southeastasia';
    });

    saveBtn.addEventListener('click', function() {
        const key = (keyInput?.value || '').trim();
        const region = (regionInput?.value || '').trim();

        storage.set(
            {
                msTranslatorKey: key,
                msTranslatorRegion: region
            },
            () => {
                const err = globalThis.chrome?.runtime?.lastError;
                if (err) {
                    setStatus(`Lưu thất bại: ${err.message}`, true);
                    return;
                }

                setStatus('Đã lưu cấu hình (chỉ lưu trên máy bạn).');
            }
        );
    });
});