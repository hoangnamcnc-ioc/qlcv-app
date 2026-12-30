#!/usr/bin/env bash
# KHAI HỘP THƯ GỬI EMAIL (nhắc việc, mã quên mật khẩu):   sudo bash /opt/qlcv/app/deploy/cau-hinh-email.sh
# Hỏi địa chỉ + mật khẩu ứng dụng, GỬI THỬ một thư; gửi được mới lưu vào /etc/qlcv/api.env và khởi động lại dịch vụ.
set -euo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"; ENVF="${ENVF:-/etc/qlcv/api.env}"
[ -w "$ENVF" ] || { echo "Cần chạy bằng root: sudo bash $0"; exit 1; }
read -rp "Máy chủ gửi thư [smtp.gmail.com]: " HOST; HOST="${HOST:-smtp.gmail.com}"
read -rp "Cổng [465]: " PORT; PORT="${PORT:-465}"
read -rp "Địa chỉ thư dùng để gửi: " MUSER
read -rsp "Mật khẩu ứng dụng (gõ hoặc dán, không hiện trên màn hình): " PASS; echo
[ "$HOST" = smtp.gmail.com ] && PASS="${PASS// /}"   # Gmail hiện mật khẩu ứng dụng thành 4 nhóm có dấu cách
read -rp "Gửi thư thử tới địa chỉ [$MUSER]: " TO; TO="${TO:-$MUSER}"
printf '%s' "$HOST" | grep -Eq '^[A-Za-z0-9.-]+$' && printf '%s' "$PORT" | grep -Eq '^[0-9]+$' || { echo "Máy chủ hoặc cổng không hợp lệ"; exit 1; }
for m in "$MUSER" "$TO"; do printf '%s' "$m" | grep -Eq '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$' || { echo "Địa chỉ thư không hợp lệ: $m"; exit 1; }; done
[ -n "$PASS" ] || { echo "Chưa nhập mật khẩu"; exit 1; }
case "$PASS" in *[\"\\\'\`\$]*) echo "Mật khẩu có ký tự \" ' \\ \` hoặc \$: hãy dùng mật khẩu ứng dụng khác"; exit 1;; esac
SECURE=false; [ "$PORT" = 465 ] && SECURE=true
FROM="QLCV DAK LAK IOC <$MUSER>"
echo "Đang gửi thư thử…"
cd "$APP"
RESEND_API_KEY= SMTP_HOST="$HOST" SMTP_PORT="$PORT" SMTP_SECURE="$SECURE" SMTP_USER="$MUSER" SMTP_PASS="$PASS" MAIL_FROM="$FROM" TO="$TO" timeout 60 node --input-type=module -e '
import { sendMail } from "./api/_lib/mail.js";
const t = "Thư thử từ QLCV. Nhận được thư này là máy chủ đã gửi email được.";
const r = await sendMail({ to: process.env.TO, subject: "QLCV: thư thử", text: t, html: "<p>" + t + "</p>" });
if (!r.ok) { console.error("LỖI: " + r.error); process.exit(1); }
process.exit(0);' || { echo "CHƯA gửi được thư, chưa lưu gì. Lỗi 535/BadCredentials: sai địa chỉ hoặc mật khẩu ứng dụng. ETIMEDOUT/ECONNREFUSED hoặc chờ lâu: mạng cơ quan chặn cổng $PORT ra ngoài, nhờ CNTT mở."; exit 1; }
cp -p "$ENVF" "$ENVF.bak"
TMP="$(mktemp)"; grep -Ev '^(SMTP_HOST|SMTP_PORT|SMTP_SECURE|SMTP_USER|SMTP_PASS|MAIL_FROM)=' "$ENVF" > "$TMP" || true
printf 'SMTP_HOST=%s\nSMTP_PORT=%s\nSMTP_SECURE=%s\nSMTP_USER=%s\nSMTP_PASS="%s"\nMAIL_FROM="%s"\n' "$HOST" "$PORT" "$SECURE" "$MUSER" "$PASS" "$FROM" >> "$TMP"
cat "$TMP" > "$ENVF"; rm -f "$TMP"   # giữ nguyên chủ sở hữu và quyền của tệp
${RESTART:-systemctl restart qlcv-api}
echo "ĐÃ LƯU. Kiểm tra hộp thư $TO (cả mục Thư rác)."
