# PDF Translator Extension (Edge/Chrome)

Tiện ích mở rộng giúp **dịch PDF song song** ngay trong trình duyệt Edge: xem **Original PDF** và **Translation** cạnh nhau, chọn ngôn ngữ nguồn/đích và (tuỳ chọn) chạy OCR khi PDF là scan.

## Demo/Screenshots

- Popup cấu hình API key:
![Popup settings](assets/popup-settings.png)
- Nút/controls được inject trên trang PDF (chọn ngôn ngữ + mở viewer):
![Injected controls](assets/injected-controls.png)
- Màn hình viewer side-by-side (trái: PDF, phải: bản dịch), original only, translation only:
    - Side-by-side:
![Viewer side-by-side](assets/viewer-side-by-side.png)
    - Original only:
![Viewer side-by-side](assets/viewer-original.png)
    - Translation only:
![Viewer side-by-side](assets/viewer-translation.png)
- Bản dịch sau khi tải về:
![Viewer side-by-side](assets/download-translated.png)

## Tính năng chính
- Phát hiện trang `.pdf` và inject nút mở **PDF Translator Viewer**.
- Chọn **source language** (có `auto`) và **target language**.
- Hiển thị **song song**: Original PDF và Translation.
- OCR backend local để nhận diện chữ khi PDF là ảnh/scan.
- Lưu cấu hình Translator key **cục bộ** bằng `chrome.storage.local`.

## Công nghệ sử dụng
- Chrome Extension Manifest V3 (service worker)
- PDF rendering: PDF.js
- Canvas/image processing: Konva
- Translation API: Microsoft Translator (Azure Cognitive Services)
- OCR backend (tuỳ chọn): Flask + Tesseract + PyMuPDF

## Cài đặt (Load unpacked)
1. Mở `edge://extensions`.
2. Bật **Developer mode**.
3. Chọn **Load unpacked** và trỏ tới thư mục project này.

## Cấu hình Microsoft Translator
Vì lý do bảo mật, repo **không** chứa API key.

1. Mở popup của extension.
2. Điền:
	 - **Microsoft Translator Key**
	 - **Region** (ví dụ: `southeastasia`)
3. Bấm **Lưu cấu hình**.

Ghi chú: cấu hình được lưu trong `chrome.storage.local` (chỉ trên máy bạn), không nằm trong source code.

## Mở PDF local (file://)
Nếu bạn mở PDF từ máy tính (URL dạng `file:///...`), cần bật quyền:
1. Mở `edge://extensions`.
2. Tìm **PDF Translator**.
3. Bật **Allow access to file URLs**.

## OCR backend (tuỳ chọn)
OCR backend chạy local để frontend gọi khi cần.
Mặc định server chạy **localhost-only** và **debug off**.

Chạy:
```bash
python ocr.py
```

Biến môi trường (optional):
- `HOST` (mặc định `127.0.0.1`)
- `PORT` (mặc định `5000`)
- `FLASK_DEBUG` (`1/true/yes` để bật debug)

## Permissions
- `host_permissions`:
	- `*://*/*.pdf*` để detect/inject trên các trang PDF.
	- `file:///*` để hỗ trợ mở PDF local (cần user bật “Allow access to file URLs”).
	- `http://localhost:*/*` + `http://127.0.0.1:*/*` để gọi OCR backend local.
- `permissions`:
	- `scripting` để inject UI vào tab PDF.
	- `storage` để lưu key/region cục bộ.
	- `activeTab` + `webNavigation` để nhận biết tab PDF và xử lý điều hướng.


## Troubleshooting
- Lỗi `Missing PDF` với `file:///...`:
	- Bật **Allow access to file URLs** cho extension.
- Dịch báo `Missing Translator Key`:
	- Mở popup và cấu hình Microsoft Translator key/region.
- OCR không hoạt động:
	- Chạy `python ocr.py` và kiểm tra server đang lắng nghe port 5000.


