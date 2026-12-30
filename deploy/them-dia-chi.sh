#!/usr/bin/env bash
# MỞ THÊM ĐỊA CHỈ CHO MÁY CHỦ (vd. IP công khai để dùng từ ngoài cơ quan):
#   sudo bash /opt/qlcv/app/deploy/them-dia-chi.sh 222.255.137.195
# Địa chỉ cũ vẫn dùng bình thường. Chỉ sửa /etc/caddy/Caddyfile (có lưu bản cũ, lỗi thì tự trả lại). Chạy lại nhiều lần vẫn an toàn.
# Điều kiện: đã nâng cấp (nangcap.sh) và đã BẬT khóa quyền ghi (db/khoa-quyen-ghi.sh).
set -euo pipefail
IP="${1:-}"; F="${CADDYFILE:-/etc/caddy/Caddyfile}"
printf '%s' "$IP" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || { echo "Cú pháp: sudo bash $0 <địa chỉ IP>"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng root: sudo bash $0 $IP"; exit 1; }
[ -f /etc/qlcv/khoa-ghi.on ] || { echo "CHƯA bật khóa quyền ghi: mở ra internet lúc này thì ai cũng đọc/sửa được dữ liệu. Chạy trước: sudo bash /opt/qlcv/app/deploy/db/khoa-quyen-ghi.sh"; exit 1; }
# Máy chủ API phải là bản mới có bộ giới hạn số lần thử mật khẩu (gọi GET thì trả 405)
[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/rest/v1/rpc/login)" = 405 ] || { echo "Phần mềm chưa phải bản mới. Chạy trước: sudo bash /opt/qlcv/app/deploy/nangcap.sh"; exit 1; }
BAK="$F.$(date +%Y%m%d-%H%M%S).bak"; cp -p "$F" "$BAK"
trap 'cp -p "$BAK" "$F"; echo "CÓ LỖI — đã trả lại cấu hình cũ, chưa thay đổi gì."' ERR
python3 "$(dirname "$0")/them-dia-chi.py" "$F" "$IP"
caddy validate --config "$F" --adapter caddyfile >/dev/null
systemctl reload caddy
trap - ERR
echo "Đã mở thêm https://$IP (bản cấu hình cũ: $BAK)"
