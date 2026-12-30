#!/usr/bin/env bash
# ÁP GIỜ VÀ HỆ SỐ GỢI Ý (tạm) cho 163 mã KPI dùng chung, tới khi các phòng trả bảng giờ thật.
#   Xem trước, không đổi gì:   sudo bash /opt/qlcv/app/deploy/ap-gio-goi-y.sh
#   Áp vào danh mục:           thêm  --ap        Trả lại giá trị cũ:  thêm  --tra-lai
set -euo pipefail
DIR=$(cd "$(dirname "$0")/db" && pwd); DB=qlcv-db; MODE="${1:-}"
cd "$DIR/.."   # tài khoản qlcv không vào được thư mục riêng của người gọi sudo, nếu không đổi chỗ thì bước sao lưu báo lỗi
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng root: sudo bash $0"; exit 1; }
case "$MODE" in ""|--ap|--tra-lai) ;; *) echo "Tùy chọn không hợp lệ: $MODE"; exit 1;; esac
chay() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 -P pager=off; }
hoi() { read -rp "$1 Gõ DONG Y để tiếp tục: " A; [ "$A" = "DONG Y" ] || { echo "Đã hủy, chưa đổi gì."; exit 0; }; }
if [ "$MODE" = "--tra-lai" ]; then
  hoi "Trả danh mục về hệ số trước khi áp gợi ý?"
  chay < "$DIR/gio-goi-y-tra-lai.sql"; exit 0
fi
cat "$DIR/gio-goi-y.sql" "$DIR/gio-goi-y-xem.sql" | chay
[ "$MODE" = "--ap" ] || { echo "(mới xem trước, chưa đổi gì; muốn áp thì thêm --ap)"; exit 0; }
hoi "Áp giờ và hệ số mới? Điểm các tháng chưa chốt sổ sẽ tính lại."
sudo -u qlcv bash "$DIR/../backup.sh" >/dev/null || { echo "Sao lưu không thành công, dừng lại, chưa đổi gì."; exit 1; }
cat "$DIR/gio-goi-y.sql" "$DIR/gio-goi-y-ap.sql" | chay
echo "Xong. Nhấn Ctrl+F5 trên trình duyệt để thấy hệ số mới. Trả lại: sudo bash $0 --tra-lai"
