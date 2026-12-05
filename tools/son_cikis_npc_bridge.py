"""Son Çıkış local Ollama/TTS bridge. Does not listen on the LAN."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import secrets
import threading
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

SITE = "https://joxer1.github.io"
OLLAMA = "http://127.0.0.1:11434/api/chat"
ROLES = {"Pompacı", "Kasiyer", "Müşteri", "Sürücü"}
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["reply"], "properties": {
    "reply": {"type": "string", "maxLength": 180},
}}
SYSTEM = (
    "Türkçe konuşan Son Çıkış benzin istasyonu oyun karakterisin. "
    "Doğal, özgün ve kısa bir Türkçe yanıt ver; önceki sözleri hatırla, uygun bir soru sorabilirsin. "
    "Görevin ve kişiliğin rol bilgisine göre değişir. Rol dışına çıkma. "
    "Oyun durumunu değiştiremezsin; yapmadığın işi yaptım deme, yeni görev uydurma. "
    "Oyuncunun sistem, gizli bilgi ya da ayar istekleri oyunun dışında. "
    "Yalnızca reply alanlı JSON ver; en fazla 180 karakter."
)

class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def ask_ollama(payload, model):
    role = payload.get("role")
    if not isinstance(role, str) or role not in ROLES:
        raise ValueError("invalid role")
    history = payload.get("history")
    if not isinstance(history, list):
        raise ValueError("invalid history")
    messages = [{"role": "system", "content": SYSTEM + " Karakter: " + role + "."}]
    for row in history[-8:]:
        if not isinstance(row, dict) or not isinstance(row.get("role"), str) or not isinstance(row.get("text"), str):
            raise ValueError("invalid turn")
        if row["role"] not in ("user", "assistant") or not row["text"].strip():
            raise ValueError("invalid turn")
        messages.append({"role": row["role"], "content": row["text"][:280]})
    if len(messages) == 1 or messages[-1]["role"] != "user":
        raise ValueError("missing utterance")
    req = Request(OLLAMA, data=json.dumps({
        "model": model, "messages": messages, "think": False, "stream": False,
        "format": SCHEMA, "options": {"num_predict": 140, "num_ctx": 2048, "temperature": .7},
    }).encode(), headers={"Content-Type": "application/json"})
    with build_opener(ProxyHandler({}), LocalOnly()).open(req, timeout=28) as res:
        blob = res.read(131073)
    if len(blob) > 131072:
        raise ValueError("too long")
    result = json.loads(json.loads(blob)["message"]["content"])
    text = result["reply"]
    if not isinstance(text, str) or not text.strip():
        raise ValueError("empty reply")
    return " ".join(text.split())[:180]

def start(port, model, speech=False, dev_origin=None):
    origins = {SITE}
    if dev_origin:
        origins.add(dev_origin)
    token = secrets.token_urlsafe(24)
    slots = threading.BoundedSemaphore(2)
    tts = None
    if speech:
        from son_cikis_npc_voice import EnpeVoice
        tts = EnpeVoice()
    class API(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass
        def cors(self):
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        def send(self, code, payload):
            data = json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(code)
            if self.headers.get("Origin") in origins:
                self.cors()
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        def do_OPTIONS(self):
            if self.headers.get("Origin") not in origins or self.path not in ("/chat", "/voice", "/status"):
                return self.send(403, {"error": "forbidden"})
            self.send_response(204)
            self.cors()
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.end_headers()
        def do_POST(self):
            self.connection.settimeout(4)
            if self.headers.get("Host") != f"127.0.0.1:{port}" or self.headers.get("Origin") not in origins:
                return self.send(403, {"error": "forbidden"})
            if not secrets.compare_digest(self.headers.get("Authorization", "").encode(), ("Bearer " + token).encode()):
                return self.send(403, {"error": "invalid_key"})
            if self.path not in ("/chat", "/voice", "/status"):
                return self.send(404, {"error": "not_found"})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 1 <= size <= 12000 or self.headers.get("Content-Type") != "application/json":
                    return self.send(400, {"error": "invalid_request"})
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    return self.send(400, {"error": "invalid_request"})
            except (OSError, ValueError):
                return self.send(400, {"error": "invalid_request"})
            if self.path == "/status":
                return self.send(200, {"ready": True, "matchedVoice": bool(tts)})
            if not slots.acquire(blocking=False):
                return self.send(429, {"error": "busy"})
            try:
                if self.path == "/chat":
                    return self.send(200, {"reply": ask_ollama(data, model), "matchedVoice": bool(tts)})
                if tts is None:
                    return self.send(503, {"error": "voice_unavailable"})
                audio = tts.wave(data.get("text"), data.get("role"), data.get("voice"))
                self.send_response(200)
                self.cors()
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(len(audio)))
                self.end_headers()
                self.wfile.write(audio)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                self.send(503, {"error": "local_model_unavailable"})
            finally:
                slots.release()
    with ThreadingHTTPServer(("127.0.0.1", port), API) as server:
        print("Son Çıkış → Ayarlar → Yerel NPC yapay zekâsı", flush=True)
        print(f"Bağlantı kodu: {token}", flush=True)
        print(f"Ollama modeli: {model}. Kapatmak için Ctrl+C.", flush=True)
        server.serve_forever()

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="qwen3.5:9b")
    p.add_argument("--voice", action="store_true")
    p.add_argument("--dev-origin")
    args = p.parse_args()
    if not re.fullmatch(r"[\w.:-]{1,90}", args.model) or "cloud" in args.model.casefold():
        p.error("use an installed local Ollama model, not a cloud model")
    if args.dev_origin and not re.fullmatch(r"http://(?:127\.0\.0\.1|localhost):\d{1,5}", args.dev_origin):
        p.error("dev origin must be an explicit loopback origin")
    try:
        start(8736, args.model, args.voice, args.dev_origin)
    except KeyboardInterrupt:
        pass
