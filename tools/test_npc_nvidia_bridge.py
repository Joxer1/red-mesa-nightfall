import io
import json
from pathlib import Path
import subprocess
import sys
from time import monotonic, sleep
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from son_cikis_npc_bridge import NVIDIA, NVIDIA_DEFAULT, ProviderError, ask_nvidia, parse_nvidia_reply, listed_chat_models

class StubResponse(io.BytesIO):
    pass

def result(content):
    return {"choices": [{"message": {"content": content, "reasoning_content": "PRIVATE REASONING"}}]}

class TestNvidia(unittest.TestCase):
    def test_https_bearer_chat_and_constrained_payload(self):
        class Stub:
            def open(stub, request, timeout):
                self.assertEqual(request.full_url, NVIDIA)
                self.assertEqual(request.get_header("Authorization"), "Bearer nvapi-test-fixture")
                self.assertEqual(timeout, 48)
                data = json.loads(request.data)
                self.assertEqual(data["model"], NVIDIA_DEFAULT)
                self.assertEqual(data["messages"][-1]["role"],"user")
                self.assertEqual(data["messages"][-1]["content"], "Selam")
                self.assertEqual(data["reasoning_budget"], 256)
                self.assertFalse(data["stream"])
                self.assertNotIn("rawAudio", data)
                self.assertNotIn("tools", data)
                return StubResponse(json.dumps(result('<think>internal</think>\n```json\n{"reply":"Nasıl yardımcı olayım?"}\n```')).encode())
        text = ask_nvidia({"role": "Pompacı", "history": [{"role": "user", "text": "Selam"}], "rawAudio": "ignore"}, NVIDIA_DEFAULT, "nvapi-test-fixture", opener=Stub())
        self.assertEqual(text, "Nasıl yardımcı olayım?")

    def test_reasoning_never_read_and_credits_are_classified(self):
        for x in (None, "", "<think>unfinished", '{"reply":'):
            with self.assertRaises(ProviderError):
                parse_nvidia_reply(result(x))
        self.assertEqual(parse_nvidia_reply(result("Merhaba, hoş geldin.")), "Merhaba, hoş geldin.")
        for status, code in [(401, "provider_key"), (404, "provider_model"), (410, "provider_retired"), (429, "provider_rate")]:
            class Stub:
                def open(stub, request, timeout):
                    raise HTTPError(NVIDIA, status, "ignore", {}, io.BytesIO(b"not shown"))
            with self.assertRaises(ProviderError) as error:
                ask_nvidia({"role":"Sürücü","history":[{"role":"user","text":"Selam"}]}, NVIDIA_DEFAULT, "nvapi-test-fixture", opener=Stub())
            self.assertEqual(error.exception.code, code)

    def test_live_catalog_filters_non_chat_and_preselects_chat_models(self):
        rows=[{"id":"fastino/gliner2-pii"},{"id":"google/gemma-3-4b-it"},{"id":NVIDIA_DEFAULT},
              {"id":"nvidia/embed-qa-4"},{"id":"vendor/val","supported_endpoints":["/v1/chat/completions"]},
              {"id":"vendor/other","supported_endpoints":["/v1/decisions"]}]
        self.assertEqual(listed_chat_models({"data":rows}),[NVIDIA_DEFAULT,"google/gemma-3-4b-it","vendor/val"])

    def test_helper_refuses_old_client_without_sending_transcript(self):
        fixture = r"""
from son_cikis_npc_bridge import start
import son_cikis_npc_bridge as bridge
bridge.secrets.token_urlsafe=lambda ignored: 'fixture-only-local-token-123'
def fake(data, model, key):
 assert data['protocol']==2 and data['nvidiaConsent'] is True and key=='nvapi-test-fixture'
 return 'Tamam, buradayım.'
bridge.ask_nvidia=fake
start(18736, 'qwen/qwq-32b', True, 'http://127.0.0.1:8880', nvidia_key='nvapi-test-fixture')
"""
        server = subprocess.Popen([sys.executable, "-B", "-c", fixture], cwd=Path(__file__).parent, stdout=subprocess.DEVNULL)
        base = "http://127.0.0.1:18736"
        def post(path, data, token="fixture-only-local-token-123"):
            req = Request(base+path, data=json.dumps(data).encode(), headers={
                "Origin": "http://127.0.0.1:8880", "Authorization": "Bearer "+token, "Content-Type": "application/json"})
            with urlopen(req, timeout=3) as r:
                return json.load(r)
        try:
            end = monotonic()+8
            while True:
                try:
                    status = post("/status", {})
                    break
                except URLError:
                    if monotonic()>end or server.poll() is not None:
                        raise
                    sleep(.06)
            self.assertEqual(status["provider"], "nvidia")
            self.assertFalse(status["matchedVoice"], "cloud mode must not load Enpe even with --voice")
            data = {"role":"Pompacı","history":[{"role":"user","text":"Selam"}]}
            for body in (data, {**data,"protocol":2,"nvidiaConsent":False}):
                with self.assertRaises(HTTPError) as error:
                    post("/chat", body)
                self.assertEqual(error.exception.code, 409)
            self.assertEqual(post("/chat",{**data,"protocol":2,"nvidiaConsent":True})["reply"],"Tamam, buradayım.")
            with self.assertRaises(HTTPError) as error:
                post("/status", {}, token="nvapi-test-fixture")
            self.assertEqual(error.exception.code, 403)
        finally:
            server.terminate()
            server.wait(5)

if __name__ == "__main__":
    unittest.main()
