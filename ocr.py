from flask import Flask, request, jsonify
from PIL import Image
import pytesseract
import io
import fitz  # PyMuPDF (để render PDF)
import os

app = Flask(__name__)

# Nếu Tesseract không có trong PATH, cấu hình tự động các đường dẫn phổ biến trên Windows
def configure_tesseract_paths():
    # Ưu tiên biến môi trường nếu đã được thiết lập
    tesseract_bin_env = os.environ.get("TESSERACT_BIN")
    tessdata_prefix_env = os.environ.get("TESSDATA_PREFIX")

    candidate_roots = []
    if tesseract_bin_env:
        candidate_roots.append(os.path.dirname(tesseract_bin_env))
    # Các vị trí cài đặt phổ biến
    user_home = os.path.expanduser("~")
    candidate_roots += [
        r"C:\\Program Files\\Tesseract-OCR",
        os.path.join(user_home, r"AppData\\Local\\Programs\\Tesseract-OCR"),
    ]

    chosen_root = None
    chosen_exe = None
    chosen_tessdata = None

    # Nếu có TESSDATA_PREFIX env và tồn tại eng.traineddata, dùng luôn
    if tessdata_prefix_env:
        eng_path = os.path.join(tessdata_prefix_env, "tessdata", "eng.traineddata") if not tessdata_prefix_env.lower().endswith("tessdata") else os.path.join(tessdata_prefix_env, "eng.traineddata")
        if os.path.exists(eng_path):
            chosen_root = tessdata_prefix_env if tessdata_prefix_env.lower().endswith("tessdata") else os.path.dirname(eng_path)

    # Dò các root phổ biến để tìm tessdata hợp lệ
    if not chosen_root:
        for root in candidate_roots:
            tessdata_dir = os.path.join(root, "tessdata")
            eng_file = os.path.join(tessdata_dir, "eng.traineddata")
            if os.path.exists(eng_file):
                chosen_root = root
                chosen_tessdata = tessdata_dir
                exe_guess = os.path.join(root, "tesseract.exe")
                if os.path.exists(exe_guess):
                    chosen_exe = exe_guess
                break

    # Nếu vẫn chưa tìm được, giữ nguyên cấu hình mặc định nhưng in cảnh báo
    if not chosen_root:
        print("⚠️ Could not auto-detect Tesseract tessdata. Set TESSDATA_PREFIX or install Tesseract.")

    # Áp dụng cấu hình
    if chosen_exe:
        pytesseract.pytesseract.tesseract_cmd = chosen_exe
    else:
        # fallback mặc định thường gặp
        pytesseract.pytesseract.tesseract_cmd = r"C:\\Program Files\\Tesseract-OCR\\tesseract.exe"

    # Thiết lập TESSDATA_PREFIX trỏ tới thư mục chứa tessdata
    if chosen_root:
        os.environ["TESSDATA_PREFIX"] = chosen_root
        print(f"🔧 TESSDATA_PREFIX set to: {os.environ['TESSDATA_PREFIX']}")
    else:
        # Nếu không xác định được, giữ nguyên nhưng in ra để dễ debug
        current = os.environ.get("TESSDATA_PREFIX")
        print(f"ℹ️ TESSDATA_PREFIX currently: {current}")

configure_tesseract_paths()


# 🎯 Hàm OCR cho 1 trang ảnh (giống performOCRForPage)
from pytesseract import image_to_data, Output

def perform_ocr_for_page(image_bytes, lang='eng+vie'):
    try:
        image = Image.open(io.BytesIO(image_bytes))

        # Lấy dữ liệu OCR chi tiết
        data = image_to_data(
            image,
            lang=lang,
            config="--psm 4",  # nhiều dòng
            output_type=Output.DICT
        )

        # Gom text theo dòng dựa trên vị trí 'top'
        lines = {}
        for i in range(len(data['text'])):
            text = data['text'][i].strip()
            if not text:
                continue

            left = int(data['left'][i])
            top = int(data['top'][i])
            width = int(data['width'][i])
            height = int(data['height'][i])
            right = left + width
            bottom = top + height

            line_key = round(top / 10) * 10
            if line_key not in lines:
                lines[line_key] = {
                    "words": [],
                    "min_left": left,
                    "max_right": right,
                    "min_top": top,
                    "max_bottom": bottom,
                    "max_height": height
                }

            entry = lines[line_key]
            entry["words"].append(text)
            entry["min_left"] = min(entry["min_left"], left)
            entry["max_right"] = max(entry["max_right"], right)
            entry["min_top"] = min(entry["min_top"], top)
            entry["max_bottom"] = max(entry["max_bottom"], bottom)
            entry["max_height"] = max(entry["max_height"], height)

        # Chuyển thành danh sách JSON, sắp xếp theo Y từ nhỏ → lớn
        sorted_lines = sorted(lines.items(), key=lambda x: x[0])  # [(y, entry)]
        ocr_result = []
        for _, entry in sorted_lines:
            words = entry.get("words", [])
            if not words:
                continue

            top_val = int(entry.get("min_top", 0))
            bottom_val = int(entry.get("max_bottom", top_val))
            height_val = max(1, bottom_val - top_val)
            left_val = int(entry.get("min_left", 0))
            right_val = int(entry.get("max_right", left_val))
            width_val = max(1, right_val - left_val)

            ocr_result.append({
                "text": " ".join(words),
                "y": top_val,
                "top": top_val,
                "bottom": bottom_val,
                "height": height_val,
                "x": left_val,
                "left": left_val,
                "right": right_val,
                "width": width_val,
                "words": words
            })

        return ocr_result

    except Exception as e:
        print(f"❌ OCR failed: {e}")
        return []

# 🧾 Hàm OCR cho toàn bộ file PDF (giống performOCROnAllPages)
def perform_ocr_on_all_pages(pdf_bytes, lang='eng+vie'):
    result = {}
    try:
        pdf_doc = fitz.open(stream=pdf_bytes, filetype="pdf")

        for i, page in enumerate(pdf_doc, start=1):
            # Render trang thành ảnh
            pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))  # tăng độ phân giải
            img_bytes = pix.tobytes("png")

            page_lines = perform_ocr_for_page(img_bytes, lang)
            result[i] = page_lines

        pdf_doc.close()
        return result
    except Exception as e:
        print(f"❌ perform_ocr_on_all_pages failed: {e}")
        return {}


# 🧠 API OCR 1 ảnh (cho frontend gửi canvas lên)
@app.route("/api/ocr/image", methods=["POST"])
def ocr_single_image():
    try:
        file = request.files.get("file")
        lang = request.form.get("lang", "eng+vie")

        if not file:
            return jsonify({"error": "No file uploaded"}), 400

        image_bytes = file.read()

        ocr_result = perform_ocr_for_page(image_bytes, lang)

        # 🔹 Trả về object JSON, không convert thành string
        return jsonify({"status": "ok", "ocr_result": ocr_result})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500



# 🧠 API OCR file PDF (giống extractAllTexts + OCR fallback)
@app.route("/api/ocr/pdf", methods=["POST"])
def ocr_whole_pdf():
    try:
        file = request.files.get("file")
        lang = request.form.get("lang", "eng+vie")

        if not file:
            return jsonify({"error": "No PDF file uploaded"}), 400

        pdf_bytes = file.read()
        texts = perform_ocr_on_all_pages(pdf_bytes, lang)
        return jsonify({"status": "ok", "pages": texts})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500


@app.route("/")
def index():
    return "🧠 OCR Backend API is running!"


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    host = os.environ.get("HOST", "127.0.0.1")
    debug_env = str(os.environ.get("FLASK_DEBUG", "0")).strip().lower()
    debug = debug_env in ("1", "true", "yes", "y")
    app.run(host=host, port=port, debug=debug)
