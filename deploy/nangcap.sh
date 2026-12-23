#!/usr/bin/env bash
# NÂNG CẤP QLCV TRÊN MÁY CHỦ — một lệnh duy nhất:   sudo bash /opt/qlcv/app/deploy/nangcap.sh
# Làm lần lượt: (1) sao lưu  (2) kéo mã mới  (3) chạy các file SQL MỚI trong supabase/ (chỉ chạy mỗi file một lần)  (4) build giao diện + khởi động lại.
# Tùy chọn:  --khong-sao-luu  (bỏ qua bước 1)   --chi-xem  (chỉ liệt kê file SQL sẽ chạy, không làm gì)
set -euo pipefail
APP=/opt/qlcv/app; DB=qlcv-db
cd "$APP"   # chạy được từ mọi thư mục (tài khoản qlcv không vào được thư mục riêng của người gọi sudo)
BACKUP=1; DRY=0
for a in "$@"; do case "$a" in --khong-sao-luu) BACKUP=0;; --chi-xem) DRY=1;; esac; done
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng root: sudo bash $0"; exit 1; }
psqlq() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }

echo "== 1/4 Sao lưu =="
if [ "$BACKUP" = 1 ] && [ "$DRY" = 0 ]; then sudo -u qlcv bash "$APP/deploy/backup.sh"; else echo "(bỏ qua)"; fi

echo "== 2/4 Kéo mã mới =="
cd "$APP"
if [ "$DRY" = 0 ]; then sudo -u qlcv git pull --ff-only; else sudo -u qlcv git fetch --quiet || true; fi

echo "== 3/4 File SQL mới =="
psqlq -qc "create table if not exists public._qlcv_migrations (name text primary key, applied_at timestamptz default now())"
# Các file đã nằm sẵn trong schema.sql (deploy/db/baseline.txt) luôn được coi là ĐÃ chạy — ghi một lần bằng một câu lệnh
# (không dùng vòng lặp đọc từng dòng vì docker exec -i sẽ nuốt phần còn lại của danh sách).
{ echo "insert into public._qlcv_migrations(name) values"; sed "s/.*/('&')/" "$APP/deploy/db/baseline.txt" | paste -sd, -; echo "on conflict do nothing;"; } | psqlq -q
PENDING=$(cd "$APP/supabase" && ls [0-9]*.sql 2>/dev/null | python3 -c '
import sys,re
skip={"01","41","46","99"}
fs=[l.strip() for l in sys.stdin if l.strip()]
k=lambda f:(int(re.match(r"(\d+)",f).group(1)), (re.match(r"\d+([a-z]?)",f).group(1)))
for f in sorted(fs,key=k):
    if re.match(r"(\d+)",f).group(1) not in skip: print(f)')
N=0
for f in $PENDING; do
  if [ "$(psqlq -Atc "select count(*) from public._qlcv_migrations where name='$f'")" = "0" ]; then
    N=$((N+1)); echo " - $f"
    if [ "$DRY" = 0 ]; then
      psqlq -q < "$APP/supabase/$f"
      psqlq -qc "insert into public._qlcv_migrations(name) values ('$f')"
    fi
  fi
done
[ "$N" = 0 ] && echo "(không có file SQL mới)"
# Đang bật khóa quyền ghi (deploy/db/khoa-quyen-ghi.sh) → áp lại để phủ cả bảng mới
if [ "$DRY" = 0 ] && [ -f /etc/qlcv/khoa-ghi.on ]; then psqlq -q < "$APP/deploy/db/rls-bat.sql"; echo "(đã áp lại khóa quyền ghi)"; fi
[ "$DRY" = 0 ] && psqlq -qc "notify pgrst, 'reload schema'" || true

echo "== 4/4 Build giao diện và khởi động lại =="
if [ "$DRY" = 0 ]; then bash "$APP/deploy/update.sh"; else echo "(chế độ --chi-xem: không làm gì)"; fi
echo "Nâng cấp xong: $(date)"
