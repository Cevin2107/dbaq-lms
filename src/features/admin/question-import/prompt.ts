export const QUESTION_IMPORT_PROMPT = `Chuyển toàn bộ đề và đáp án tôi cung cấp thành đúng một JSON, không kèm lời dẫn. Giữ nguyên thứ tự câu và không bịa đáp án.
Cấu trúc: {"schema_version":"dbaq-lms-v1","total_questions":1,"aiQuestions":[{"id":"Q001","type":"mcq","question":"Nội dung","options":{"A":"...","B":"...","C":"...","D":"..."},"correct_answer":"B","explanation":"Lời giải","source":null,"requires_image":false,"needs_review":false}]}.
Điền total_questions bằng số phần tử và đánh ID liên tiếp. Dùng type đúng cho từng câu:
- mcq: options có đủ A, B, C, D và correct_answer là một chữ cái.
- true_false: sub_questions gồm bốn phần tử {"order":1,"content":"Mệnh đề","answerKey":"true"}. Đáp án là chuỗi "true" hoặc "false".
- short_answer và essay: đáp án hoặc hướng dẫn giải nằm trong answer_key.
- Nếu dữ kiện là bảng, dùng Markdown trong question hoặc thêm trường table, ví dụ {"headers":["t (s)","s (m)"],"rows":[[0,0],[2,8]]}. Mỗi hàng theo đúng thứ tự cột.
Luôn có explanation, source, requires_image và needs_review. Ghi rõ tên tài liệu, trang và câu vào source nếu biết. Nếu đề cần hình mới làm được, đặt requires_image=true. Với dữ liệu thiếu hoặc không chắc, dùng null và needs_review=true. Giữ bảng Markdown, từ khóa **in đậm** và công thức LaTeX. Escape gạch chéo LaTeX đúng một lần theo JSON, ví dụ "\\\\(\\\\frac{1}{2}\\\\)".`;
