"""Thêm một địa chỉ IP vào khối trang chính của Caddyfile + đưa các hàm đăng nhập qua bộ giới hạn. Dùng bởi them-dia-chi.sh."""
import re, sys

RPC = "\thandle /rest/v1/rpc/* {\n\t\treverse_proxy 127.0.0.1:3001\n\t}\n\n"
GUARD = "\t\t@rpc path_regexp (?i)rpc\n\t\trespond @rpc 403\n"
REST = "\thandle_path /rest/v1/* {\n"


def convert(s, ip):
    s = s.replace("\r\n", "\n")
    m = re.search(r"^(?!http://|[({#\s])([^\n{]+?)[ \t]*\{[ \t]*$", s, re.M)
    if not m:
        raise SystemExit("Không tìm thấy khối trang chính trong Caddyfile")
    names = [x for x in re.split(r"[,\s]+", m.group(1)) if x]
    if ip not in names:
        names.append(ip)
    head, body = s[: m.start()], s[m.end():]
    end = body.index("\n}")  # hết khối trang chính (dấu } ở đầu dòng)
    site, rest = body[:end], body[end:]
    if REST not in site:
        raise SystemExit("Caddyfile khác mẫu (không có khối /rest/v1/*) — hãy gửi nội dung file để sửa tay")
    if "/rest/v1/rpc/*" not in site:
        site = site.replace(REST, RPC + REST + GUARD, 1)
    # Có IP trong danh sách thì phải dùng chứng chỉ riêng của Caddy
    if not re.search(r"^\ttls ", site, re.M):
        site = "\n\ttls internal" + site
    return head + ", ".join(names) + " {" + site + rest


if __name__ == "__main__":
    path, ip = sys.argv[1:3]
    text = convert(open(path, encoding="utf-8").read(), ip)
    open(path, "w", encoding="utf-8", newline="\n").write(text)
