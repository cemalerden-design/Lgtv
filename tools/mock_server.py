#!/usr/bin/env python3
"""Test için sahte Xtream Codes sunucusu.

Kullanım:  python3 tools/mock_server.py <medya klasörü> [port]
Medya klasöründe şunlar beklenir:
  live/stream.m3u8 (+ parçaları)  → canlı kanalların hepsi bu HLS akışını oynatır
  movie.mp4                       → filmlerin hepsi bu dosyayı oynatır
Hesap: kullanıcı adı "test", şifre "test".
"""
import json, os, sys, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

MEDIA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
NOW = int(time.time())

CATS = [{"category_id": "1", "category_name": "Spor"}, {"category_id": "2", "category_name": "Haber"}, {"category_id": "3", "category_name": "Belgesel"}]
LIVE = [{"num": i + 1, "stream_id": i + 1, "name": n, "category_id": c, "stream_icon": "", "epg_channel_id": ""}
        for i, (n, c) in enumerate([("Test Spor 1 HD", "1"), ("Test Spor 2 HD", "1"), ("Test Haber", "2"), ("Test Belgesel", "3")])]
VOD_CATS = [{"category_id": "10", "category_name": "Yeni Filmler"}]
VOD = [{"stream_id": 100 + i, "name": n, "category_id": "10", "container_extension": "mp4", "rating": r, "added": str(NOW - i * 100), "stream_icon": ""}
       for i, (n, r) in enumerate([("Test Filmi (2025)", "7.4"), ("İkinci Film (2024)", "6.1")])]


def b64(s):
    import base64
    return base64.b64encode(s.encode()).decode()


EPG = {"epg_listings": [{"title": b64(t), "description": "", "start_timestamp": str(NOW + (k - 1) * 3600), "stop_timestamp": str(NOW + k * 3600)}
                        for k, t in enumerate(["Önceki program", "Şu anki program", "Sonraki program"])]}


class H(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send_json(self, o):
        b = json.dumps(o).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def translate_path(self, path):
        p = urlparse(path).path
        if p.startswith('/live/'):
            name = p.rsplit('/', 1)[-1]
            return os.path.join(MEDIA, 'live', 'stream.m3u8' if name.endswith('.m3u8') else name)
        if p.startswith('/movie/') or p.startswith('/series/'):
            return os.path.join(MEDIA, 'movie.mp4')
        return os.path.join(MEDIA, p.lstrip('/'))

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/player_api.php':
            a = parse_qs(u.query).get('action', [''])[0]
            if not a:
                return self.send_json({"user_info": {"auth": 1, "username": "test", "status": "Active", "exp_date": str(NOW + 86400 * 365),
                                                     "max_connections": "1", "active_cons": "0", "allowed_output_formats": ["m3u8", "ts"]},
                                       "server_info": {"url": "test", "port": str(PORT)}})
            return self.send_json({
                'get_live_categories': CATS, 'get_live_streams': LIVE, 'get_vod_categories': VOD_CATS, 'get_vod_streams': VOD,
                'get_series_categories': [], 'get_series': [], 'get_short_epg': EPG,
                'get_vod_info': {"info": {"duration_secs": "60"}, "movie_data": {"name": "Test Filmi"}},
            }.get(a, []))
        return super().do_GET()


if __name__ == '__main__':
    print(f'Sahte Xtream sunucusu: http://0.0.0.0:{PORT}  (medya: {MEDIA})', flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
