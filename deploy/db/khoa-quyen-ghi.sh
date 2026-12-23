#!/usr/bin/env bash
# KHÓA QUYỀN GHI TRONG CSDL.  Bật: sudo bash /opt/qlcv/app/deploy/db/khoa-quyen-ghi.sh      Tắt: thêm  --tat
# Chỉ bật sau khi đã nâng cấp (nangcap.sh) và thử đăng nhập bình thường. Đang bật thì nangcap.sh tự áp lại cho bảng mới.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); DB=qlcv-db; MARK=/etc/qlcv/khoa-ghi.on
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng root: sudo bash $0"; exit 1; }
run() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q < "$1"; }
if [ "${1:-}" = "--tat" ]; then run "$DIR/rls-tat.sql"; rm -f "$MARK"; echo "Đã TẮT khóa quyền ghi."; exit 0; fi
curl -fsS http://127.0.0.1:3001/api/session | grep -q '"enabled":true' || { echo "Máy chủ API chưa cấp được thẻ phiên (thiếu JWT_SECRET / SUPABASE_SERVICE_KEY / SUPABASE_URL trong /etc/qlcv/api.env, hoặc chưa nâng cấp). CHƯA bật gì."; exit 1; }
run "$DIR/rls-bat.sql"; touch "$MARK"
echo "Đã BẬT khóa quyền ghi. Hãy đăng nhập lại và thử: xem việc, tạo việc, duyệt việc. Có lỗi thì tắt ngay: sudo bash $0 --tat"
