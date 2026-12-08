# ITE302c · Ôn tập & Thi thử

Web luyện thi tĩnh (Vite, JS thuần). Đề được bundle sẵn vào web; tiến độ, lịch sử thi và đề tự thêm lưu trong `localStorage` của trình duyệt.

- **Ôn tập**: giao diện giống thi thử (bảng câu hỏi, câu trước/sau) kèm nút **Kiểm tra** để xem đáp án từng câu; lọc câu làm sai / chưa làm / đánh dấu ★; xem toàn bộ đáp án có tìm kiếm.
- **Thi thử**: chọn số câu & thời gian, trộn câu và đáp án, bảng câu hỏi, gắn cờ, tự nộp khi hết giờ, tải lại trang vẫn làm tiếp; xem lại kết quả và lịch sử.
- Phím tắt: `1–9` chọn đáp án, `Enter` kiểm tra / câu tiếp (ôn tập), `← →` chuyển câu (thi thử).

## Chạy

```sh
pnpm install
pnpm dev       # http://localhost:5173
pnpm test      # test parser + kiểm tra mọi file đề
pnpm build     # ra dist/
```

## Thêm / sửa đề

Mỗi file `src/exams/*.json` là một đề, web tự nhận khi build. Tạo từ file markdown (định dạng `### Câu N`, `- A. ...`, `**Đáp án: AB**`):

```sh
pnpm convert "../SU26 - RE/SU26-RE.md"   # → src/exams/su26-re.json
```

## Deploy

Push lên nhánh `main` → GitHub Actions (`.github/workflows/deploy.yml`) chạy test, build và deploy lên GitHub Pages.
