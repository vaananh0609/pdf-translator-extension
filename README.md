# PDF Translator Extension

Extension dịch song song PDF trong Edge/Chrome.

## Security note (important)
- **Không commit key/token lên GitHub.** Repo này đã được chỉnh để không hard-code Microsoft Translator key.
- Nếu trước đó bạn đã từng để key trong file và commit (hoặc chia sẻ), **hãy revoke/rotate key đó trong Azure**.

## Configure Microsoft Translator
1. Mở extension popup.
2. Dán **Microsoft Translator Key** và **Region**.
3. Bấm **Lưu cấu hình**.

Cấu hình được lưu trong `chrome.storage.local` (chỉ trên máy của bạn), không nằm trong source code.

## Open local PDFs (file://)
Với PDF nằm trên máy (URL kiểu `file:///...`), bạn cần bật thêm quyền:
- Mở `edge://extensions` (hoặc `chrome://extensions`)
- Tìm **PDF Translator**
- Bật **Allow access to file URLs**

## OCR backend (optional)
Repo có kèm `ocr.py` (Flask) để OCR khi cần.

Mặc định server chạy **localhost-only** và **debug off**.

Run:
```bash
python ocr.py
```

Optional env:
- `HOST` (default `127.0.0.1`)
- `PORT` (default `5000`)
- `FLASK_DEBUG` (`1/true/yes` để bật debug)

## Permissions
- Extension cần `host_permissions` cho các URL dạng `*.pdf*` để inject nút mở viewer.
- OCR gọi tới `http://localhost:5000` / `http://127.0.0.1:5000`.

