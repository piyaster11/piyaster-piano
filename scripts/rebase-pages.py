import re, os, sys
D = sys.argv[1]; B = "/piyaster-piano/"
n = 0
for root, _, files in os.walk(D):
    for f in files:
        if not f.endswith((".html", ".css", ".webmanifest", ".xml")): continue
        p = os.path.join(root, f); s = open(p, encoding="utf-8").read(); o = s
        def rep(m):
            global n
            url = m.group(3)
            if url.startswith("/piyaster-piano/") or url == "/piyaster-piano": return m.group(0)
            n += 1
            return m.group(1) + m.group(2) + B + url[1:] + m.group(2)
        s = re.sub(r'(\b(?:href|src|content|action|poster)=)(["\'])(/[^"\']*)\2', rep, s)
        s = re.sub(r'(url\(["\']?)(/(?!/)[^)"\']*)', lambda m: m.group(0) if m.group(2).startswith(B) else m.group(1) + B + m.group(2)[1:], s)
        if p.endswith(".webmanifest"):
            s = re.sub(r'"src":\s*"/(?!piyaster-piano/)', '"src": "' + B, s)
        if s != o: open(p, "w", encoding="utf-8").write(s)
print("rebased", n)
