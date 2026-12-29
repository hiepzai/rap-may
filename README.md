# Rạp Mây

Rạp Mây là dự án đặt vé với giao diện React và máy chủ Python. Khách có thể tìm và xem phim, duyệt lịch chiếu bảy ngày, chọn ghế, thanh toán mô phỏng, xem, in hoặc hủy vé trước giờ chiếu. Dự án cài gói `@cop-store/ui` từ [bản đóng gói](vendor/cop-store-ui-1.3.0.tgz) của Mạnh store. Python gửi dữ liệu giao dịch qua HTTP đến dịch vụ chạy gói TypeScript `@cop-store/payment`.

| Cấu phần React | Dùng trong Rạp Mây |
| --- | --- |
| `HeaderBar`, `NavMenu`, `SkipLink` | Thanh đầu trang, menu và phím tắt tới nội dung chính |
| `SearchBar` | Tìm và chọn suất chiếu từ gợi ý |
| `PaymentSelector` | Chọn một trong bốn phương thức thanh toán |
| `OrderSummary`, `PriceBreakdown` | Tóm tắt suất chiếu, số lượng và tổng tiền |
| `StatusBadge`, `Notification`, `EmptyState` | Trạng thái vé, thông báo và màn hình chưa có vé |

```mermaid
flowchart LR
    Store[Mạnh store] --> UI[@cop-store/ui]
    Cinema[Giao diện Rạp Mây] --> UI
    Cinema --> Python[Máy chủ Python]
    Python -->|POST /payments| HTTP[Dịch vụ HTTP]
    HTTP --> Payment[@cop-store/payment]
    Store --> Payment
```

Danh sách đầy đủ và liên kết mã nguồn của 11 cấu phần nằm trong repo Mạnh store. [Mục lục cấu phần](https://github.com/hiepzai/manh-store/tree/main/packages)

## Chạy hai dự án

Dùng Node.js 22.13 trở lên và Python 3.10 trở lên. Clone hai repo vào cùng thư mục cha.

```sh
git clone https://github.com/hiepzai/manh-store.git
git clone https://github.com/hiepzai/rap-may.git
```

Mở terminal ở thư mục Mạnh store để khởi động dịch vụ thanh toán.

```sh
npm ci
npm run payment:serve
```

Mở terminal thứ hai ở thư mục Rạp Mây. Cài phụ thuộc từ `package-lock.json` riêng của dự án, sau đó build và chạy máy chủ Python.

```sh
npm ci
npm run build
python3 app.py --demo
```

Mở `http://127.0.0.1:8010/`. Chọn một phim, ngày và giờ chiếu. Đăng nhập để chọn từ một đến sáu ghế, chọn phương thức và bấm **Xác nhận đặt vé**. Mở **Vé của tôi** sau khi đăng nhập để xem lịch sử trên bất kỳ trình duyệt nào. Vé cũ trong cùng trình duyệt được liên kết vào tài khoản khách khi đăng nhập.

## Tài khoản và quyền

| Vai trò | Trang | Tên đăng nhập demo | Mật khẩu demo |
| --- | --- | --- | --- |
| Khách hàng | `/#/dang-nhap` | `user` | `12345678` |
| Quản trị viên | `/#/quan-tri` | `admin` | `12345678` |

`--demo` tạo tài khoản mẫu khi các tên đăng nhập chưa được khởi tạo. Khi chạy `python3 app.py` trên một cơ sở dữ liệu mới, mật khẩu admin ngẫu nhiên được ghi vào `.rap-may/admin-access.txt`. Khách hàng có thể tạo tài khoản ở `/#/dang-ky`.

Admin có thể thêm, sửa, ẩn phim, quản lý suất chiếu, xem danh sách khách, xác nhận thu tiền mặt tại quầy và hủy vé trước giờ chiếu. Trong mục **Vé đã đặt**, bấm **Xác nhận thu** để chuyển vé tiền mặt từ **Chờ thu tại quầy** sang **Đã thanh toán**. Suất đã có vé cần được xử lý trước khi sửa lịch. Hủy vé sẽ mở lại ghế và cập nhật giao dịch. Vé, tài khoản, phim, lịch và số dư ví được lưu trong SQLite tại `.rap-may/cinema.sqlite`.

Lịch mẫu bảy ngày được tạo khi khởi tạo dữ liệu, theo giờ Việt Nam. Sau đó admin quản lý lịch trong trang quản trị. Bốn phim và một số ghế có sẵn là dữ liệu trình diễn. Ảnh từ ImageGen nằm trong [public/films](public/films), gồm cảnh phi hành gia trên mặt trăng, đoàn tàu xuyên mây, bạn bè bên biển và phố sau mưa.

## Hợp đồng giữa hai ứng dụng

Khi chọn **Chuyển khoản**, giao diện tạo QR demo chứa số tiền và mã tham chiếu của lượt đặt. Quét bằng ứng dụng đọc QR để xem nội dung. Python gọi `POST http://127.0.0.1:8787/payments` với `method`, `amount`, `requestId`, `transferAmount` và `transferReference`. Dịch vụ đối chiếu số tiền cùng mã tham chiếu. Giao dịch bị từ chối trả mã HTTP 402 và lượt đặt không giữ ghế.

Ví thử nghiệm có 500.000 ₫ mỗi tài khoản khách. Rạp Mây lưu số dư sau khi trừ tiền và gọi `/payments/reverse` để hoàn lại tiền vào ví khi hủy vé. Thẻ có hai kết quả thử nghiệm. Tiền mặt tạo giao dịch chờ thu tại quầy, sau đó quản trị viên xác nhận thu qua `/payments/collect-cash`. Vé lưu cả mã và trạng thái giao dịch trong SQLite.
