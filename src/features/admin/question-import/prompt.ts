export function getQuestionImportPrompt(isQuiz: boolean) {
  const scope = isQuiz
    ? "Tạo Quiz trắc nghiệm một đáp án. Chỉ lấy các câu A–D trong nguồn theo đúng thứ tự. Bỏ qua câu đúng/sai, trả lời ngắn, tự luận và câu chọn nhiều đáp án; không chuyển chúng thành trắc nghiệm một đáp án."
    : "Trích đủ mọi câu của cả bốn loại có trong nguồn, kể cả các loại xen kẽ.";
  const otherTypes = isQuiz ? "" : `
- true_false: sub_questions gồm đúng bốn mục như {"order":1,"content":"Mệnh đề","answerKey":"true"}, order từ 1 đến 4. answerKey là chuỗi "true", "false" hoặc null khi chưa xác định.
- short_answer: answer_key là chuỗi kết quả cuối, dùng dấu phẩy thập phân, làm tròn theo đề và bỏ đơn vị nếu đề chỉ hỏi giá trị số.
- essay: answer_key là hướng dẫn giải và kết quả, giữ đủ các ý nhỏ.`;

  const quizRules = isQuiz ? [
    "Quy tắc riêng của Quiz",
    '- Mọi câu dùng type: "mcq". Giữ nguyên thứ tự A–D và kiểm tra correct_answer khớp vị trí phương án gốc. Không xáo phương án và không đánh dấu đáp án trong options.',
    "- Nếu thiếu phương án, giữ đủ khóa A–D và để phương án bị thiếu là chuỗi rỗng. Nếu chưa xác định được đáp án hoặc lời giải mâu thuẫn với đáp án nguồn, dùng correct_answer: null. Ghi cụ thể vấn đề, trang và phương án liên quan vào review_reason.",
    "- Mỗi câu đã giải bắt buộc có explanation bằng tiếng Việt. Trong 1–3 câu, nêu quy tắc hoặc phép tính, kết luận và nhầm lẫn thường gặp nếu có. Dùng KaTeX cho công thức. Giải thích bằng nội dung phương án, không dựa vào chữ A–D vì Quiz có thể đảo lựa chọn. Không bịa lời giải khi thiếu dữ kiện. Với câu cần hình, trong review_reason, ghi rõ đó là hình chung của câu hay hình ở lựa chọn A, B, C hoặc D.",
    "",
  ].join("\n") : "";

  return String.raw`Tạo bộ đề DBAQ LMS từ toàn bộ tài liệu và ảnh đính kèm. ${scope}

1. Trích và giải đề
- Đọc cả văn bản và hình trên từng trang. Đối chiếu PDF với ảnh nếu trùng trang và chỉ nhập mỗi câu một lần. Giữ nguyên thứ tự, đề bài, dữ kiện, ký hiệu, lựa chọn và mệnh đề. Chép dữ kiện chung đầy đủ vào từng câu liên quan. Không thêm câu, thay đổi đề hoặc suy đoán phần thiếu.
- Tự giải và kiểm tra mọi đáp án, đối chiếu đáp án gốc nếu có. Tóm tắt lời giải trong 1–2 dòng. Nếu nội dung mờ, thiếu, chưa chắc chắn hoặc đáp án đối chiếu bị lệch, đánh dấu needs_review: true và ghi đủ nguyên nhân ở review_reason. Đáp án chưa xác định dùng null. Nội dung phương án hoặc mệnh đề bị thiếu dùng chuỗi rỗng.

${quizRules}
2. Hình và bảng
- Câu có ảnh minh họa, đồ thị, biểu đồ, hình học, sơ đồ thí nghiệm, mạch điện, vectơ lực hoặc hình trong phương án/mệnh đề phải có requires_image: true và needs_review: true. Áp dụng cả cho thành phần trực quan không thể biểu diễn đầy đủ bằng văn bản và KaTeX. Giữ các cụm dẫn như “hình bên”. Kiểm tra cả trang liền kề, đọc kỹ trục, điểm, đường, góc, số liệu và đơn vị. Không mô tả để thay hình gốc. Phân biệt nguồn thiếu hình với hình không truy cập hoặc không đọc được. Nếu giải được, vẫn điền đáp án và lời giải. Nếu phương án/mệnh đề chỉ có hình, để chuỗi rỗng. Ghi số lượng và vị trí từng hình cần bổ sung trong review_reason.
- Viết bảng dữ liệu, tần số, bảng xét dấu, bảng biến thiên và bảng khác bằng LaTeX array tương thích KaTeX trong đúng trường chứa bảng. Giữ đủ tiêu đề, hàng/cột, số liệu, đơn vị, mốc, dấu, chiều biến thiên, giới hạn và cực trị. Không dùng HTML. Nếu cần ảnh gốc để khôi phục bảng, bật cả hai cờ. Nếu bảng đã chuyển chính xác, giữ requires_image: false trừ khi câu có hình khác; chỉ đánh dấu kiểm tra khi có vấn đề riêng.
- Ví dụ chuỗi JSON chứa bảng: "Cho bảng:\n\\[\\begin{array}{cc}x&y\\\\1&2\\end{array}\\]".

3. Cấu trúc và trình bày
- Mỗi câu có id liên tiếp Q001, Q002…, type, question, explanation, source, requires_image, needs_review và review_reason. source dạng "[Tên file, trang X, câu Y]" hoặc "[Ảnh số X, câu Y]"; dùng null nếu chưa rõ, không bịa nguồn. Hai cờ dùng boolean. review_reason là chuỗi nêu cụ thể tất cả vấn đề hoặc null khi không có vấn đề. requires_image: true luôn đi kèm needs_review: true.
- mcq: options có đúng bốn khóa A, B, C, D. correct_answer là một chữ cái tương ứng hoặc null.${otherTypes}
- Tiếng Việt, KaTeX: công thức trong dòng dùng \(...\), riêng dòng dùng \[...\]. Escape gạch chéo trong JSON, ví dụ "\\(\\frac{1}{x}\\)". Chỉ dùng **...** cho từ khóa quan trọng trong question hoặc sub_questions.content (ví dụ **không đúng**, **ngoại trừ**, **lớn nhất**, **làm tròn đến hàng phần mười**); tránh làm lộ đáp án và không đặt dấu sao trong công thức. Không chèn số câu hay nhãn A., a) vào nội dung.

4. Đầu ra
- Trả đúng một khối Markdown, mở bằng ba dấu backtick kèm chữ json và đóng bằng ba dấu backtick. Thụt lề 2 dấu cách. Không kèm lời dẫn, bảng đáp án riêng, ví dụ minh họa hay lược câu bằng dấu ba chấm. JSON phải đọc được bằng JSON.parse sau khi bỏ hàng rào Markdown; total_questions phải bằng số câu thực tế.
- Mẫu một câu: {"schema_version":"dbaq-lms-v1","total_questions":1,"aiQuestions":[{"id":"Q001","type":"mcq","question":"Hai cộng hai bằng bao nhiêu?","options":{"A":"2","B":"3","C":"4","D":"5"},"correct_answer":"C","explanation":"2 + 2 = 4.","source":null,"requires_image":false,"needs_review":false,"review_reason":null}]}.
- Mỗi lượt nhập từ 1 đến 100 câu và tối đa 1 MB. Nếu tài liệu vượt giới hạn, hỏi tôi chọn khoảng câu trước khi xuất; không tự cắt đề. Rà lại dữ kiện, ảnh, công thức, bảng, đáp án và số câu trước khi trả kết quả.`;
}
