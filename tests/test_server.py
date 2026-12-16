#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""玉城 账号同步服务端端到端测试（临时目录 + 真实进程）。"""
import http.client
import base64
import hashlib
import hmac
import json
import os
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.parse
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVER = os.path.join(ROOT, "server", "server.py")


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


class MockDeepSeekHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    calls = []

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            payload = {}
        self.__class__.calls.append({
            "path": self.path,
            "auth": self.headers.get("Authorization", ""),
            "payload": payload,
        })
        messages = payload.get("messages") if isinstance(payload, dict) else []
        last = ""
        if messages:
            last = str((messages[-1] or {}).get("content") or "")
        body = json.dumps({
            "choices": [{"message": {"role": "assistant", "content": "AI 测试回复：" + last}}],
        }, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        return


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.www = os.path.join(cls.tmp.name, "www")
        os.makedirs(cls.www)
        with open(os.path.join(cls.www, "index.html"), "w", encoding="utf-8") as handle:
            handle.write("<!doctype html><title>玉城</title><h1>玉城</h1>")
        cls.binary_payload = b"\x89PNG\r\n\x1a\n\xff\x00\x80binary-test"
        binary_dir = os.path.join(cls.tmp.name, "binary")
        downloads = os.path.join(cls.www, "downloads")
        os.makedirs(binary_dir)
        os.makedirs(downloads)
        os.makedirs(os.path.join(binary_dir, "downloads"))
        with open(os.path.join(binary_dir, "icon-192.png.b64"), "w", encoding="ascii") as handle:
            handle.write(base64.b64encode(cls.binary_payload).decode("ascii"))
        with open(os.path.join(binary_dir, "downloads", "test-release.apk.b64"), "w", encoding="ascii") as handle:
            handle.write(base64.b64encode(cls.binary_payload).decode("ascii"))
        for name in ("mall.html", "mall-qr.png", "share-cover.jpg"):
            shutil.copyfile(os.path.join(ROOT, "app", name), os.path.join(cls.www, name))
        os.makedirs(os.path.join(cls.www, "admin", "vendor"), exist_ok=True)
        for name in ("payqr.js",):
            shutil.copyfile(os.path.join(ROOT, "admin", name), os.path.join(cls.www, "admin", name))
        for name in ("jsqr.min.js", "qrcode.min.js", "LICENSE-jsqr.txt", "LICENSE-qrcode.txt"):
            shutil.copyfile(
                os.path.join(ROOT, "admin", "vendor", name),
                os.path.join(cls.www, "admin", "vendor", name),
            )
        cls.db_path = os.path.join(cls.tmp.name, "ledger.db")
        cls.admin_username = "admin_test"
        cls.admin_password = "admin-secret-123"
        with open(os.path.join(cls.tmp.name, "admin_setup.txt"), "w", encoding="utf-8") as handle:
            json.dump({
                "username": cls.admin_username,
                "password": cls.admin_password,
            }, handle)
        cls.guard_key_hex = secrets.token_hex(32)
        with open(os.path.join(cls.tmp.name, "app_guard.key"), "w", encoding="ascii") as handle:
            handle.write(cls.guard_key_hex)
        cls.admin_guard_key_hex = secrets.token_hex(32)
        with open(os.path.join(cls.tmp.name, "admin_guard.key"), "w", encoding="ascii") as handle:
            handle.write(cls.admin_guard_key_hex)
        # 负责人登录验证夹具：全部使用一次性假资料，真实配置只存在于线上服务器。
        cls.owner_username = "owner_test"
        cls.owner_wechat = "owner_wechat_test"
        cls.owner_email = "owner_test@example.com"
        cls.owner_phone4 = "2468"
        cls.trusted_imei_1 = "000000000000001"
        cls.trusted_imei_2 = "000000000000002"
        cls.other_imei_1 = "000000000000011"
        cls.other_imei_2 = "000000000000012"
        cls.other_imei_slot = "000000000000021"
        cls.trusted_model = "TESTMODEL"
        owner_salt = secrets.token_hex(16)

        def owner_hash(kind, value):
            text = owner_salt + "\n" + kind + "\n" + value
            return hashlib.sha256(text.encode("utf-8")).hexdigest()

        with open(os.path.join(cls.tmp.name, "admin_owner_guard.json"), "w", encoding="utf-8") as handle:
            json.dump({
                "salt": owner_salt,
                "ownerUsernameHash": owner_hash("username", cls.owner_username),
                "ownerWechatHash": owner_hash("wechat", cls.owner_wechat),
                "ownerEmailHash": owner_hash("email", cls.owner_email),
                "ownerPhoneLast4Hash": owner_hash("phone4", cls.owner_phone4),
                "trustedDevices": [
                    {"imeiHash": owner_hash("imei", cls.trusted_imei_1), "modelHash": owner_hash("model", cls.trusted_model)},
                    {"imeiHash": owner_hash("imei", cls.trusted_imei_2), "modelHash": owner_hash("model", cls.trusted_model)},
                ],
            }, handle, ensure_ascii=False)
        cls.release_sha = "a" * 64
        cls.old_release_sha = "b" * 64
        cls.admin_release_sha = "e" * 64
        with open(os.path.join(cls.tmp.name, "admin_release.json"), "w", encoding="utf-8") as handle:
            json.dump({
                "version": "1.4.0",
                "versionCode": 14,
                "sha256": cls.admin_release_sha,
                "apkUrl": "/downloads/jingji-dadan-admin-1.4.0.apk",
                "apkName": "jingji-dadan-admin-1.4.0.apk",
                "notes": "测试管理端",
                "allowedReleases": [],
            }, handle, ensure_ascii=False)
        with open(os.path.join(cls.tmp.name, "release.json"), "w", encoding="utf-8") as handle:
            json.dump({
                "version": "1.6.1",
                "versionCode": 8,
                "sha256": cls.release_sha,
                "apkUrl": "/downloads/jingji-dadan-1.6.1.apk",
                "apkName": "jingji-dadan-1.6.1.apk",
                "notes": "测试版本",
                "publishedAt": "2026-12-15T00:00:00Z",
                "allowedReleases": [
                    {
                        "version": "1.6.0",
                        "versionCode": 7,
                        "sha256": cls.old_release_sha,
                        "apkUrl": "/downloads/jingji-dadan-1.6.0.apk",
                    },
                ],
            }, handle, ensure_ascii=False)
        # 测试用 AI 密钥故意使用伪值，并拆成多行验证服务端的拼合读取。
        cls.fake_ai_key = "sk-test-" + secrets.token_hex(12)
        with open(os.path.join(cls.tmp.name, "deepseek_api_key.txt"), "w", encoding="utf-8") as handle:
            handle.write(cls.fake_ai_key[:8] + "\n" + cls.fake_ai_key[8:18] + "\n" + cls.fake_ai_key[18:] + "\n")
        cls.mock_ai = ThreadingHTTPServer(("127.0.0.1", 0), MockDeepSeekHandler)
        cls.mock_ai.daemon_threads = True
        cls.mock_ai_thread = threading.Thread(target=cls.mock_ai.serve_forever, daemon=True)
        cls.mock_ai_thread.start()
        cls.port = free_port()
        env = dict(os.environ)
        env.update({
            "DATA_DIR": cls.tmp.name,
            "WWW_DIR": cls.www,
            "DB_PATH": cls.db_path,
            "APP_GUARD_KEY_PATH": os.path.join(cls.tmp.name, "app_guard.key"),
            "DEEPSEEK_API_KEY_PATH": os.path.join(cls.tmp.name, "deepseek_api_key.txt"),
            "DEEPSEEK_API_URL": "http://127.0.0.1:%d/chat" % cls.mock_ai.server_address[1],
            "HOST": "127.0.0.1",
            "PORT": str(cls.port),
        })
        env.pop("DEEPSEEK_API_KEY", None)
        cls.proc = subprocess.Popen(
            [sys.executable, SERVER],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        deadline = time.time() + 8
        while time.time() < deadline:
            if cls.proc.poll() is not None:
                output = cls.proc.stdout.read().decode("utf-8", "replace")
                raise RuntimeError("服务进程提前退出: " + output)
            try:
                status, _headers, _body = cls.request("GET", "/api/health")
                if status == 200:
                    break
            except OSError:
                pass
            time.sleep(0.05)
        else:
            raise RuntimeError("服务没有在限定时间内启动")

    @classmethod
    def tearDownClass(cls):
        if cls.proc.poll() is None:
            cls.proc.terminate()
            try:
                cls.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                cls.proc.kill()
                cls.proc.wait(timeout=5)
        cls.mock_ai.shutdown()
        cls.mock_ai.server_close()
        cls.tmp.cleanup()

    @classmethod
    def request(cls, method, path, payload=None, token=None, raw=None, extra_headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", cls.port, timeout=10)
        headers = {"Accept": "application/json"}
        body = None
        if raw is not None:
            body = raw
            headers["Content-Type"] = "application/json"
        elif payload is not None:
            body = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = "Bearer " + token
        if extra_headers:
            headers.update(extra_headers)
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        data = response.read()
        result_headers = dict(response.getheaders())
        conn.close()
        parsed = None
        if data:
            try:
                parsed = json.loads(data.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                parsed = None
        return response.status, result_headers, (parsed if parsed is not None else data)

    def make_user(self, prefix="tester"):
        suffix = secrets.token_hex(4)
        username = prefix + "_" + suffix
        status, _headers, body = self.request("POST", "/api/register", {
            "username": username,
            "password": "secret123",
            "email": prefix.lower() + "_" + suffix + "@example.com",
            "deviceId": "device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 200, body)
        return username, body["token"]

    def make_booster(self, prefix="booster"):
        """注册后把测试账号设为认证打手，用于验证账本数据接口。"""
        username, token = self.make_user(prefix)
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "UPDATE users SET badge = 'booster' WHERE username = ?", (username,)
            )
            conn.commit()
        return username, token

    def admin_user_id(self, admin_token, username):
        status, _headers, body = self.request(
            "GET", "/api/admin/users?q=" + urllib.parse.quote(username),
            token=admin_token,
        )
        self.assertEqual(status, 200, body)
        match = next((item for item in body["users"] if item["username"] == username), None)
        self.assertIsNotNone(match, "管理员搜索不到账号: " + username)
        return match["id"]

    # ---------- 静态页面 ----------
    def test_meta_and_version_are_public(self):
        status, _headers, body = self.request("GET", "/api/meta")
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("ok"))
        self.assertEqual(body.get("guestTrialDays"), 0)
        self.assertTrue(body.get("guestUnlimited"))
        badges = {item["key"]: item for item in body.get("badges", [])}
        self.assertIn("user", badges)
        self.assertEqual(badges["user"].get("minScore"), 0)
        status, _headers, body = self.request("GET", "/api/version")
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("ok"))

    def test_market_prices_are_public_server_standard(self):
        status, _headers, body = self.request("GET", "/api/market/prices")
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("ok"))
        self.assertEqual(body.get("version"), 2)
        items = body.get("items") or []
        self.assertGreaterEqual(len(items), 12)
        first = items[0]
        for field in ("id", "service", "rank", "unit", "minCents", "maxCents"):
            self.assertIn(field, first)
        self.assertLessEqual(first["minCents"], first["maxCents"])

    def test_binary_uploads_are_restored(self):
        status, headers, body = self.request("GET", "/icon-192.png")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "image/png")
        self.assertEqual(body, self.binary_payload)
        status, _headers, body = self.request("GET", "/downloads/test-release.apk")
        self.assertEqual(status, 200)
        self.assertEqual(body, self.binary_payload)

    def test_mall_entry_page_and_qr(self):
        status, headers, body = self.request("GET", "/mall")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "text/html; charset=utf-8")
        html = body.decode("utf-8")
        self.assertIn("/?tab=mall", html)
        self.assertIn("正在进入商城", html)
        status, headers, body = self.request("GET", "/mall-qr.png")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "image/png")
        self.assertTrue(body.startswith(b"\x89PNG\r\n\x1a\n"))

    def test_static_index_and_headers(self):
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("玉城", body.decode("utf-8"))
        self.assertEqual(headers.get("Content-Type"), "text/html; charset=utf-8")
        self.assertEqual(headers.get("Cache-Control"), "no-cache")
        status, headers, _body = self.request("HEAD", "/")
        self.assertEqual(status, 200)
        self.assertTrue(int(headers.get("Content-Length", "0")) > 0)
        status, headers, body = self.request("GET", "/share-cover.jpg")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "image/jpeg")
        self.assertLessEqual(len(body), 32 * 1024)
        self.assertTrue(body.startswith(b"\xff\xd8\xff"))

    def test_static_blocks_private_files(self):
        for path in ("/server.py", "/ledger.db", "/../server.py", "/%2e%2e/server.py", "/missing.js"):
            status, _headers, _body = self.request("GET", path)
            self.assertEqual(status, 404, path)

    def test_admin_payqr_static_assets(self):
        cases = {
            "/admin/payqr.js": ("application/javascript", "PayQrMerge"),
            "/admin/vendor/jsqr.min.js": ("application/javascript", "jsQR"),
            "/admin/vendor/qrcode.min.js": ("application/javascript", "QRCode"),
            "/admin/vendor/LICENSE-jsqr.txt": ("text/plain", "Apache License"),
            "/admin/vendor/LICENSE-qrcode.txt": ("text/plain", "MIT License"),
        }
        for path, (content_type, marker) in cases.items():
            status, headers, body = self.request("GET", path)
            self.assertEqual(status, 200, path)
            self.assertIn(content_type, headers.get("Content-Type", ""), path)
            self.assertIn(marker.encode("utf-8").lower(), body.lower(), path)

    # ---------- 注册 / 登录 ----------
    def test_register_validation(self):
        email = "check_" + secrets.token_hex(4) + "@example.com"
        device = "device-" + secrets.token_hex(8)
        cases = [
            {"username": "ab", "password": "secret123", "email": email, "deviceId": device},
            {"username": "bad name", "password": "secret123", "email": email, "deviceId": device},
            {"username": "bad/name", "password": "secret123", "email": email, "deviceId": device},
            {"username": "validname" + secrets.token_hex(2), "password": "123", "email": email, "deviceId": device},
            {"username": "", "password": "secret123", "email": email, "deviceId": device},
            {"username": "validname" + secrets.token_hex(2), "password": "secret123", "deviceId": device},
            {"username": "validname" + secrets.token_hex(2), "password": "secret123", "email": "not-an-email", "deviceId": device},
            {
                "username": "validname" + secrets.token_hex(2),
                "password": "secret123",
                "email": email,
                "wechatId": "bad wechat",
                "deviceId": device,
            },
        ]
        for payload in cases:
            status, _headers, body = self.request("POST", "/api/register", payload)
            self.assertEqual(status, 400, payload)
            self.assertIsInstance(body, dict)
            self.assertIn("error", body)

    def test_register_duplicate_case_insensitive(self):
        username, _token = self.make_user("Dup")
        status, _headers, body = self.request("POST", "/api/register", {
            "username": username.lower(),
            "password": "secret123",
            "email": "dup_" + secrets.token_hex(4) + "@example.com",
            "deviceId": "device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 409)
        self.assertIn("已被注册", body["error"])

    def test_login_returns_stored_username_and_is_case_insensitive(self):
        username, token = self.make_user("Case")
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username.upper(),
            "password": "secret123",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body["username"], username)
        self.assertTrue(body["token"])
        self.assertNotEqual(body["token"], token)

    def test_login_wrong_password(self):
        username, _token = self.make_user("Wrong")
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username,
            "password": "not-the-password",
        })
        self.assertEqual(status, 401)
        self.assertNotIn("secret123", json.dumps(body))
        status, _headers, _body = self.request("POST", "/api/login", {
            "username": "no_such_user_xyz",
            "password": "whatever123",
        })
        self.assertEqual(status, 401)

    def test_malformed_json(self):
        status, _headers, body = self.request("POST", "/api/login", raw=b"{not json")
        self.assertEqual(status, 400)
        self.assertIn("error", body)

    # ---------- 鉴权 ----------
    def test_me_requires_token(self):
        for token in (None, "too-short", "x" * 40):
            status, _headers, body = self.request("GET", "/api/me", token=token)
            self.assertEqual(status, 401)
            self.assertIn("error", body)

    def test_logout_invalidates_token(self):
        _username, token = self.make_user("Logout")
        status, _headers, _body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 200)
        status, _headers, _body = self.request("POST", "/api/logout", token=token)
        self.assertEqual(status, 200)
        status, _headers, _body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 401)

    # ---------- 数据同步 ----------
    def test_data_roundtrip_and_versioning(self):
        _username, token = self.make_booster("Sync")
        status, _headers, body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 200)
        self.assertEqual(body["version"], 0)
        self.assertIsNone(body["data"])

        status, _headers, body = self.request("GET", "/api/me?since=0", token=token)
        self.assertTrue(body.get("unchanged"))

        data = {
            "version": 2,
            "users": [{"id": "u1", "name": "A"}, {"id": "u2", "name": "B"}],
            "coupons": [],
            "prices": [],
            "records": [{"id": "r1", "amountCents": 1234, "userId": "u1"}],
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["version"], 1)

        status, _headers, body = self.request("GET", "/api/me?since=1", token=token)
        self.assertEqual(status, 200)
        self.assertTrue(body.get("unchanged"))
        self.assertNotIn("data", body)

        status, _headers, body = self.request("GET", "/api/me?since=0", token=token)
        self.assertEqual(body["version"], 1)
        self.assertEqual(body["data"], data)

        data["records"].append({"id": "r2", "amountCents": 50, "userId": "u2"})
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(body["version"], 2)
        status, _headers, body = self.request("GET", "/api/me", token=token)
        self.assertEqual(body["version"], 2)
        self.assertEqual(len(body["data"]["records"]), 2)

    def test_data_is_isolated_between_users(self):
        _name_a, token_a = self.make_booster("Isola")
        _name_b, token_b = self.make_booster("Isolb")
        data = {"users": [], "coupons": [], "prices": [], "records": [{"id": "only-a"}]}
        status, _headers, _body = self.request("PUT", "/api/data", {"data": data}, token=token_a)
        self.assertEqual(status, 200)
        status, _headers, body = self.request("GET", "/api/me", token=token_b)
        self.assertEqual(status, 200)
        self.assertIsNone(body["data"])

    def test_data_validation(self):
        _username, token = self.make_user("Vali")
        bad_payloads = [
            {},
            {"data": None},
            {"data": "string"},
            {"data": {"users": [], "coupons": [], "prices": []}},
            {"data": {"users": "no", "coupons": [], "prices": [], "records": []}},
        ]
        for payload in bad_payloads:
            status, _headers, body = self.request("PUT", "/api/data", payload, token=token)
            self.assertEqual(status, 400, payload)
            self.assertIn("error", body)

    def test_bookkeeping_access_is_enforced_server_side(self):
        username, token = self.make_user("Book")
        data = {
            "version": 3,
            "users": [{"id": "u1", "name": "伪造接单人"}],
            "coupons": [{"id": "c1", "name": "伪造券", "amountCents": 100}],
            "prices": [{"id": "p1", "name": "伪造项目", "minCents": 100, "maxCents": 200, "unit": "单"}],
            "records": [{"id": "evil", "userId": "u1", "date": "2026-12-14", "amountCents": 9999, "feeCents": 0}],
            "profile": {"nickname": "普通用户", "dlId": "DL-BOOK", "bio": "", "avatar": ""},
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["data"]["records"], [])
        self.assertEqual(body["data"]["coupons"], [])
        self.assertEqual(body["data"]["prices"], [])
        self.assertEqual(body["data"]["users"], [])
        self.assertEqual(body["data"]["profile"]["nickname"], "普通用户")
        self.assertEqual(body["dlId"], "DL-BOOK")

        # 认证打手降级后不能再读取或覆盖原有账本；恢复认证后原数据仍在。
        booster_name, booster_token = self.make_booster("BookKeep")
        original = {
            "version": 3,
            "users": [{"id": "u1", "name": "原始接单人"}],
            "coupons": [],
            "prices": [],
            "records": [{"id": "keep", "userId": "u1", "date": "2026-12-14", "amountCents": 5000, "feeCents": 500}],
            "profile": {"nickname": "打手", "dlId": "DL-KEEP", "bio": "", "avatar": ""},
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": original}, token=booster_token)
        self.assertEqual(status, 200, body)
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("UPDATE users SET badge = 'user' WHERE username = ?", (booster_name,))
            conn.commit()
        status, _headers, body = self.request("GET", "/api/me", token=booster_token)
        self.assertEqual(body["data"]["records"], [])
        status, _headers, body = self.request("PUT", "/api/data", {
            "data": dict(original, records=[{"id": "new", "userId": "u1", "amountCents": 1}])
        }, token=booster_token)
        self.assertEqual(status, 200, body)
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("UPDATE users SET badge = 'booster' WHERE username = ?", (booster_name,))
            conn.commit()
        status, _headers, body = self.request("GET", "/api/me", token=booster_token)
        self.assertEqual([item["id"] for item in body["data"]["records"]], ["keep"])

    def test_save_requires_token(self):
        status, _headers, _body = self.request("PUT", "/api/data", {
            "data": {"users": [], "coupons": [], "prices": [], "records": []}
        })
        self.assertEqual(status, 401)

    def test_rate_limit_uses_cloudflare_and_rightmost_forwarded_for(self):
        shared = "198.51.100.%d" % (secrets.randbelow(200) + 1)
        payload = {"username": "nouser", "dlId": "x", "newPassword": "secret123"}
        for i in range(20):
            status, _headers, body = self.request(
                "POST", "/api/forgot", payload,
                extra_headers={"X-Forwarded-For": "203.0.113.%d, %s" % (i, shared)},
            )
            self.assertEqual(status, 400, body)
        status, _headers, _body = self.request(
            "POST", "/api/forgot", payload,
            extra_headers={"X-Forwarded-For": "203.0.113.250, %s" % shared},
        )
        self.assertEqual(status, 429, "同一最右代理地址应共享限流")

        cf_ip = "198.51.100.%d" % (secrets.randbelow(200) + 1)
        for i in range(20):
            status, _headers, body = self.request(
                "POST", "/api/forgot", payload,
                extra_headers={
                    "CF-Connecting-IP": cf_ip,
                    "X-Forwarded-For": "203.0.113.%d" % i,
                },
            )
            self.assertEqual(status, 400, body)
        status, _headers, _body = self.request(
            "POST", "/api/forgot", payload,
            extra_headers={"CF-Connecting-IP": cf_ip, "X-Forwarded-For": "203.0.113.250"},
        )
        self.assertEqual(status, 429, "Cloudflare 真实连接 IP 应优先于伪造的 XFF")

    # ---------- 数据压缩与个人资料 ----------
    def test_saved_data_is_compressed_and_returns_original(self):
        _username, token = self.make_booster("Zip")
        data = {
            "version": 3,
            "users": [{"id": "u1", "name": "接单人A"}],
            "coupons": [],
            "prices": [],
            "records": [
                {
                    "id": "r%d" % i,
                    "userId": "u1",
                    "date": "2026-12-14",
                    "amountCents": 1000 + i,
                    "feeCents": 50,
                    "couponDeductionCents": 0,
                    "note": "重复的备注内容" * 20,
                }
                for i in range(200)
            ],
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(status, 200, body)
        with sqlite3.connect(self.db_path) as conn:
            row = conn.execute(
                "SELECT data_json FROM users WHERE username = ?", (_username,)
            ).fetchone()
        self.assertTrue(row[0].startswith("z1:"), "保存到数据库的内容应是压缩格式")
        raw_len = len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        self.assertLess(len(row[0]), raw_len)
        status, _headers, body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 200)
        self.assertEqual(body["data"], data)

    def test_profile_dlid_is_mirrored_for_password_recovery(self):
        username, token = self.make_user("Bind")
        data = {
            "users": [], "coupons": [], "prices": [], "records": [],
            "profile": {"nickname": "阿凯", "dlId": "DL-5566", "bio": "", "avatar": ""},
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/me", token=token)
        self.assertEqual(body["dlId"], "DL-5566")

        status, _headers, body = self.request("POST", "/api/forgot", {
            "username": username, "dlId": "DL-WRONG", "newPassword": "newpass123",
        })
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request("POST", "/api/forgot", {
            "username": username, "dlId": "DL-5566", "newPassword": "newpass123",
        })
        self.assertEqual(status, 200, body)
        status, _headers, _body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 401, "旧会话应在重置密码后失效")
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 401, body)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "newpass123",
        })
        self.assertEqual(status, 200, body)

    def test_email_and_wechat_binding_recovery_and_admin_search(self):
        suffix = secrets.token_hex(4)
        username = "Recover_" + suffix
        email1 = "first_" + suffix + "@example.com"
        email2 = "second_" + suffix + "@example.com"
        wechat_registered = "wxreg_" + suffix
        wechat_saved = "wxsaved_" + suffix

        status, _headers, body = self.request("POST", "/api/register", {
            "username": username,
            "password": "secret123",
            "email": email1,
            "wechatId": wechat_registered,
            "deviceId": "device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 200, body)
        token = body["token"]

        status, _headers, body = self.request("POST", "/api/register", {
            "username": "DupWechat_" + suffix,
            "password": "secret123",
            "email": "dup_" + suffix + "@example.com",
            "wechatId": wechat_registered.upper(),
            "deviceId": "device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 409, body)
        self.assertIn("微信号", body["error"])

        # 旧设备/新设备首次同步的空资料不能清掉注册时绑定的邮箱和微信号。
        empty_data = {
            "users": [], "coupons": [], "prices": [], "records": [],
            "profile": {
                "nickname": "", "dlId": "", "bio": "", "avatar": "",
                "wechatId": "", "emails": [],
            },
        }
        status, _headers, body = self.request(
            "PUT", "/api/data", {"data": empty_data}, token=token
        )
        self.assertEqual(status, 200, body)
        admin = self.admin_login()
        for keyword in (email1, wechat_registered):
            encoded = urllib.parse.quote(keyword)
            status, _headers, body = self.request(
                "GET", "/api/admin/users?q=" + encoded, token=admin
            )
            self.assertEqual(status, 200, body)
            self.assertEqual(body["total"], 1, keyword)
            item = body["users"][0]
            self.assertEqual(item["username"], username)
            self.assertEqual(item["wechatId"], wechat_registered)
            self.assertEqual(item["emails"], [email1])

        data = {
            "users": [], "coupons": [], "prices": [], "records": [],
            "profile": {
                "nickname": "邮箱测试",
                "dlId": "DL-" + suffix,
                "bio": "",
                "avatar": "",
                "wechatId": wechat_saved,
                "emails": [email1, email2.upper()],
            },
        }
        status, _headers, body = self.request("PUT", "/api/data", {"data": data}, token=token)
        self.assertEqual(status, 200, body)

        status, _headers, body = self.request("POST", "/api/forgot", {
            "wechatId": wechat_registered,
            "email": email2,
            "newPassword": "resetpass123",
        })
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request("POST", "/api/forgot", {
            "wechatId": wechat_saved,
            "email": "wrong_" + suffix + "@example.com",
            "newPassword": "resetpass123",
        })
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request("POST", "/api/forgot", {
            "wechatId": wechat_saved,
            "email": email2.upper(),
            "newPassword": "resetpass123",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body, {"ok": True})

        status, _headers, _body = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 401, "重置密码后旧会话应失效")
        status, _headers, _body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 401)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "resetpass123",
        })
        self.assertEqual(status, 200, body)

        for keyword in (email2, wechat_saved):
            encoded = urllib.parse.quote(keyword)
            status, _headers, body = self.request(
                "GET", "/api/admin/users?q=" + encoded, token=admin
            )
            self.assertEqual(status, 200, body)
            self.assertEqual(body["total"], 1, keyword)
            item = body["users"][0]
            self.assertEqual(item["username"], username)
            self.assertEqual(item["wechatId"], wechat_saved)
            self.assertEqual(item["emails"], [email1, email2])
        status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(status, 200, body)
        self.assertGreaterEqual(body["totals"]["boundWechatCount"], 1)
        self.assertGreaterEqual(body["totals"]["boundEmailCount"], 1)

    # ---------- 商城：预约订单 / 合作入驻 ----------
    def test_mall_order_requires_login_and_keeps_own_orders(self):
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "product": "超凡先锋商城预约",
            "quantity": 1,
            "contact": "wx-mall-1",
        })
        self.assertEqual(status, 401, body)

        username, token = self.make_user("mallorder")
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "product": "超凡先锋商城预约",
            "quantity": 2,
            "contact": "wx-mall-1",
            "note": "晚上联系",
        }, token)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("id"))
        order_id = body["id"]

        status, _headers, body = self.request("GET", "/api/mall/orders/mine", token=token)
        self.assertEqual(status, 200, body)
        self.assertEqual(len(body["items"]), 1)
        self.assertEqual(body["items"][0]["id"], order_id)
        self.assertEqual(body["items"][0]["quantity"], 2)
        self.assertEqual(body["items"][0]["status"], "unpaid")

        other_name, other_token = self.make_user("mallother")
        status, _headers, body = self.request("GET", "/api/mall/orders/mine", token=other_token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["items"], [])
        self.assertNotEqual(username, other_name)

    def test_mall_application_and_admin_handling(self):
        status, _headers, body = self.request("POST", "/api/mall/applications", {
            "name": "鲸记合作商家",
            "contact": "wx-partner-1",
            "kind": "代练服务",
            "note": "希望入驻商城",
        })
        self.assertEqual(status, 200, body)
        app_id = body["id"]

        # 游客提交的申请可在管理员端看到
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/admin/mall-applications", token=admin)
        self.assertEqual(status, 200, body)
        item = next((row for row in body["items"] if row["id"] == app_id), None)
        self.assertIsNotNone(item, body)
        self.assertEqual(item["name"], "鲸记合作商家")
        self.assertEqual(item["contact"], "wx-partner-1")
        self.assertEqual(item["status"], "pending")
        self.assertGreaterEqual(body["counts"]["pending"], 1)

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-applications/%d/handle" % app_id,
            {"status": "handled", "adminNote": "已联系"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-applications?status=handled", token=admin)
        self.assertEqual(status, 200, body)
        item = next((row for row in body["items"] if row["id"] == app_id), None)
        self.assertIsNotNone(item, body)
        self.assertEqual(item["adminNote"], "已联系")

        # 登录用户查看自己的入驻申请；游客接口只返回空列表
        username, token = self.make_user("mallapply")
        status, _headers, body = self.request("POST", "/api/mall/applications", {
            "name": "登录用户的合作申请",
            "contact": "qq-10001",
        }, token)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/mall/applications/mine", token=token)
        self.assertEqual(status, 200, body)
        self.assertEqual(len(body["items"]), 1)
        self.assertEqual(body["items"][0]["name"], "登录用户的合作申请")
        status, _headers, body = self.request("GET", "/api/mall/applications/mine")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["items"], [])

    def test_mall_product_can_copy_inventory_account_stock_distribution(self):
        admin = self.admin_login()
        product_name = "库存本上架-" + secrets.token_hex(4)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products", {
                "name": product_name,
                "category": "库存本分类",
                "priceCents": 348,
                "unit": "个",
                "active": True,
                "trackStock": True,
                "stockDistribution": [
                    {"name": "库存账号甲", "quantity": 3},
                    {"name": "库存账号乙", "quantity": 2},
                    {"name": "库存账号甲", "quantity": 1},
                ],
            },
            token=admin,
        )
        self.assertEqual(status, 200, body)
        item = body["item"]
        self.assertEqual(item["name"], product_name)
        self.assertEqual(item["priceCents"], 348)
        self.assertTrue(item["trackStock"])
        self.assertEqual(item["stock"], 6)
        by_name = {row["accountName"]: row["quantity"] for row in item["stockByAccount"]}
        self.assertEqual(by_name, {"库存账号甲": 4, "库存账号乙": 2})

    def test_mall_inventory_accounts_stock_sales_and_order_reservation(self):
        admin = self.admin_login()
        product_name = "库存测试商品-" + secrets.token_hex(4)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products", {
                "name": product_name,
                "description": "库存测试",
                "category": "测试分类",
                "priceCents": 1234,
                "unit": "件",
                "trackStock": True,
                "stockQuantity": 5,
                "stockAccountName": "测试号 A",
                "active": True,
            },
            token=admin,
        )
        self.assertEqual(status, 200, body)
        product = body["item"]
        product_id = product["id"]
        self.assertTrue(product["trackStock"])
        self.assertEqual(product["stock"], 5)
        self.assertEqual(product["stockByAccount"][0]["accountName"], "测试号 A")
        account_a = product["stockByAccount"][0]["accountId"]

        # 新库存账号 + 入库
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stock/accounts",
            {"name": "测试号 B", "note": "第二个号"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        account_b = body["item"]["id"]
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stock/adjust", {
                "productId": product_id, "accountId": account_b,
                "mode": "add", "quantity": 4,
            },
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["stock"], 9)

        # 登录用户下单只检查库存；未付款不扣库存、不占用、不计销售
        _username, user_token = self.make_user("mallstock")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders", {
                "productId": product_id, "quantity": 2, "contact": "wx-stock-order",
            },
            token=user_token,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["stockTracked"])
        self.assertEqual(body["stockLeft"], 9)
        order_id = body["id"]

        status, _headers, body = self.request("GET", "/api/mall/catalog", token=user_token)
        self.assertEqual(status, 200, body)
        catalog_item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(catalog_item["stock"], 9)
        self.assertNotIn("stockByAccount", catalog_item)

        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        self.assertEqual(status, 200, body)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["stock"], 9)
        self.assertEqual(item["reservedUnits"], 0)
        self.assertEqual(item["soldUnits"], 0)
        accounts = {row["name"]: row for row in body["accounts"]}
        self.assertEqual(accounts["测试号 A"]["stock"], 5)
        self.assertEqual(accounts["测试号 B"]["stock"], 4)

        # 用户提交“我已付款”仍不扣库存，必须等管理端确认收款
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % order_id, {},
            token=user_token,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["stock"], 9)
        self.assertEqual(item["reservedUnits"], 0)

        # 库存不足时下单失败，不能产生订单或扣库存
        _other_name, other_token = self.make_user("mallstock2")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders", {
                "productId": product_id, "quantity": 10, "contact": "wx-stock-order",
            },
            token=other_token,
        )
        self.assertEqual(status, 409, body)
        self.assertEqual(body.get("code"), "out_of_stock")

        # 管理端确认收款后才按账号顺序扣库存并计入销售
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/handle" % order_id,
            {"status": "paid"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["soldUnits"], 2)
        self.assertEqual(item["salesOrders"], 1)
        self.assertEqual(item["salesCents"], 2468)
        self.assertEqual(item["stock"], 7)
        self.assertEqual(item["reservedUnits"], 2)
        accounts = {row["name"]: row for row in body["accounts"]}
        self.assertEqual(accounts["测试号 A"]["stock"], 3)
        self.assertEqual(accounts["测试号 B"]["stock"], 4)

        # 取消订单回补库存；取消后可重新占用库存
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/handle" % order_id,
            {"status": "canceled"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["stock"], 9)
        self.assertEqual(item["reservedUnits"], 0)
        self.assertEqual(item["salesOrders"], 0)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/handle" % order_id,
            {"status": "processing"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["stock"], 7)
        self.assertEqual(item["reservedUnits"], 2)

        # 批量入库：新账号自动创建
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stock/import", {
                "text": "测试号 A|%s|3\n测试号 C|%s|2" % (product_name, product_name),
            },
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["rows"], 2)
        self.assertEqual(body["accountsCreated"], 1)
        self.assertEqual(body["addedQuantity"], 5)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["stock"], 12)
        stock_map = {row["accountName"]: row["quantity"] for row in item["stockByAccount"]}
        self.assertEqual(stock_map["测试号 A"], 6)
        self.assertEqual(stock_map["测试号 C"], 2)

        # 有库存的账号不能删除，有库存订单记录的账号也不能删除
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stock/accounts",
            {"name": "测试号 D"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        account_d = body["item"]["id"]
        status, _headers, body = self.request(
            "DELETE", "/api/admin/mall-stock/accounts/%d" % account_a, token=admin,
        )
        self.assertEqual(status, 409, body)
        status, _headers, body = self.request(
            "DELETE", "/api/admin/mall-stock/accounts/%d" % account_d, token=admin,
        )
        self.assertEqual(status, 200, body)

    def test_mall_product_image_and_qr_upload(self):
        admin = self.admin_login()
        status, _headers, body = self.request("POST", "/api/admin/mall-stores", {
            "name": "图片测试店铺-" + secrets.token_hex(4),
            "grade": "official", "description": "图片上传测试", "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        store_id = body["item"]["id"]
        png_raw = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n7sAAAAASUVORK5CYII=")
        jpg_raw = b"\xff\xd8\xff\xe0" + b"0" * 32
        png_data = "data:image/png;base64," + base64.b64encode(png_raw).decode()
        jpg_data = "data:image/jpeg;base64," + base64.b64encode(jpg_raw).decode()

        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": "图片收款码测试商品-" + secrets.token_hex(4),
            "priceCents": 1000, "unit": "件", "storeId": store_id,
            "imageData": png_data, "qrData": jpg_data, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        item = body["item"]
        product_id = item["id"]
        self.assertRegex(item.get("imagePath", ""), r"^/mall-media/product_[0-9a-f]{32}\.png$")
        self.assertTrue(item.get("qrAvailable"))
        image_path = item["imagePath"]

        status, headers, body = self.request("GET", image_path)
        self.assertEqual(status, 200, body)
        self.assertEqual(headers.get("Content-Type"), "image/png")
        self.assertEqual(body, png_raw)
        status, headers, body = self.request(
            "GET", "/api/admin/mall-products/%d/qr" % product_id, token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(headers.get("Content-Type"), "image/jpeg")
        self.assertEqual(body, jpg_raw)

        # 登录用户可查看前台收款码；游客查看需要登录。
        _username, user_token = self.make_user("mallqr")
        status, headers, body = self.request(
            "GET", "/api/mall/products/%d/qr" % product_id, token=user_token)
        self.assertEqual(status, 200, body)
        self.assertEqual(body, jpg_raw)
        status, _headers, _body = self.request("GET", "/api/mall/products/%d/qr" % product_id)
        self.assertEqual(status, 401)

        # 更新商品图片和收款码后，旧文件被替换，新文件可访问。
        new_png_raw = png_raw + b"\x00"
        new_png_data = "data:image/png;base64," + base64.b64encode(new_png_raw).decode()
        status, _headers, body = self.request("PUT", "/api/admin/mall-products/%d" % product_id, {
            "name": item["name"], "priceCents": 1000, "unit": "件", "storeId": store_id,
            "imageData": new_png_data, "removeQr": True, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        updated = body["item"]
        self.assertNotEqual(updated.get("imagePath"), image_path)
        self.assertFalse(updated.get("qrAvailable"))
        status, _headers, body = self.request("GET", updated["imagePath"])
        self.assertEqual(status, 200, body)
        self.assertEqual(body, new_png_raw)
        status, _headers, _body = self.request("GET", image_path)
        self.assertEqual(status, 404)

    def test_admin_mall_endpoints_require_admin(self):
        for path in ("/api/admin/mall-applications", "/api/admin/mall-orders"):
            status, _headers, _body = self.request("GET", path)
            self.assertIn(status, (401, 403), path)
            _name, token = self.make_user("mallperm")
            status, _headers, _body = self.request("GET", path, token=token)
            self.assertEqual(status, 403, path)

    # ---------- 管理员 ----------
    def admin_login(self):
        cached = getattr(type(self), "_cached_admin_token", "")
        if cached:
            return cached
        status, _headers, body = self.request("POST", "/api/login", {
            "username": self.admin_username,
            "password": self.admin_password,
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("role"), "admin")
        type(self)._cached_admin_token = body["token"]
        return body["token"]

    def owner_admin_login(self):
        """Create the dedicated level-2 admin account and log it in."""
        username = self.owner_username
        now = int(time.time())
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "INSERT OR IGNORE INTO users "
                "(username, pass_hash, salt, created_at, updated_at, role) "
                "SELECT ?, pass_hash, salt, ?, ?, 'admin' FROM users WHERE username = ?",
                (username, now, now, self.admin_username),
            )
            conn.commit()
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username,
            "password": self.admin_password,
            "wechat": self.owner_wechat,
            "qqEmail": self.owner_email,
            "phoneLast4": self.owner_phone4,
            "device": {
                "imei1": self.other_imei_1,
                "imei2": self.other_imei_2,
                "model": "OTHERMODEL",
            },
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("role"), "admin")
        return body["token"]

    def app_challenge(self, device):
        status, _headers, body = self.request("POST", "/api/app/challenge", {
            "deviceId": device,
        })
        return status, body

    def app_verify(self, device, version_code=8, apk_sha=None, cert_sha=None,
                   package="com.dafeiyu.jingjidadan", proof_override=None):
        apk_sha = apk_sha or self.release_sha
        cert_sha = cert_sha or "0a400de1460a82d9111c530e1fa7d286bbfc11a41f4db3d54a931640b46be7e3"
        status, challenge = self.app_challenge(device)
        if status != 200:
            return status, challenge
        message = "|".join([
            challenge["challengeId"], challenge["challenge"], device, package,
            str(version_code), apk_sha, cert_sha,
        ]).encode("utf-8")
        proof = hmac.new(bytes.fromhex(self.guard_key_hex), message, hashlib.sha256).hexdigest()
        if proof_override is not None:
            proof = proof_override
        status, _headers, body = self.request("POST", "/api/app/verify", {
            "challengeId": challenge["challengeId"],
            "challenge": challenge["challenge"],
            "packageName": package,
            "versionCode": version_code,
            "apkSha256": apk_sha,
            "certSha256": cert_sha,
            "deviceId": device,
            "proof": proof,
        })
        return status, body

    def test_admin_account_created_from_setup_file(self):
        self.assertFalse(os.path.exists(os.path.join(self.tmp.name, "admin_setup.txt")))
        token = self.admin_login()
        status, _headers, body = self.request("GET", "/api/admin/overview", token=token)
        self.assertEqual(status, 200, body)
        totals = body["totals"]
        self.assertGreaterEqual(totals["accountCount"], 1)
        self.assertEqual(totals["adminCount"], 1)
        self.assertIn("storage", body)
        self.assertIn("limitBytes", body["storage"])
        self.assertIn("alerts", body)

    def test_owner_admin_login_requires_matching_verification(self):
        owner = self.owner_admin_login()
        self.assertTrue(owner)
        good_device = {
            "imei1": self.other_imei_1,
            "imei2": self.other_imei_2,
            "model": "OTHERMODEL",
        }

        def attempt(**overrides):
            payload = {
                "username": self.owner_username,
                "password": self.admin_password,
                "device": good_device,
            }
            payload.update(overrides)
            return self.request("POST", "/api/login", payload)

        # 缺资料、任一资料错误、设备不匹配，都不能登录。
        for override in (
            {},
            {"wechat": "wrong"},
            {"wechat": self.owner_wechat, "qqEmail": "wrong@example.com",
             "phoneLast4": self.owner_phone4},
            {"wechat": self.owner_wechat, "qqEmail": self.owner_email,
             "phoneLast4": "0000"},
            {"wechat": self.owner_wechat, "qqEmail": self.owner_email},
        ):
            status, _headers, body = attempt(**override)
            self.assertEqual(status, 401, (override, body))
            self.assertNotIn("token", body if isinstance(body, dict) else {})

        # 正确三项资料可以登录；服务端也不暴露负责人身份字段。
        status, _headers, body = attempt(
            wechat=self.owner_wechat,
            qqEmail=self.owner_email,
            phoneLast4=self.owner_phone4,
        )
        self.assertEqual(status, 200, body)
        self.assertIn("token", body)
        self.assertEqual(body.get("username"), "负责人")

        # 免验证设备：IMEI（任一卡槽）+ 型号都匹配才跳过三项资料。
        for imei1, imei2 in (
            (self.trusted_imei_1, self.other_imei_slot),
            (self.other_imei_slot, self.trusted_imei_2),
        ):
            status, _headers, body = attempt(
                device={"imei1": imei1, "imei2": imei2, "model": self.trusted_model},
            )
            self.assertEqual(status, 200, body)
            self.assertIn("token", body)

        status, _headers, body = attempt(
            device={"imei1": self.trusted_imei_1, "imei2": self.trusted_imei_2,
                    "model": "WRONGMODEL"},
        )
        self.assertEqual(status, 401, body)
        status, _headers, body = attempt(
            device={"imei1": self.trusted_imei_1, "imei2": self.trusted_imei_2,
                    "model": self.trusted_model},
            password="wrong-password",
        )
        self.assertEqual(status, 401, body)

        # 普通管理员不受负责人验证影响。
        status, _headers, body = self.request("POST", "/api/login", {
            "username": self.admin_username,
            "password": self.admin_password,
        })
        self.assertEqual(status, 200, body)
        admin_token = body["token"]

        # 负责人账号不出现在管理员用户列表、详情和返回字段中。
        with sqlite3.connect(self.db_path) as conn:
            row = conn.execute(
                "SELECT id FROM users WHERE username = ?", (self.owner_username,)
            ).fetchone()
            owner_id = row[0]
        status, _headers, body = self.request(
            "GET", "/api/admin/users?q=" + urllib.parse.quote(self.owner_username),
            token=admin_token,
        )
        self.assertEqual(status, 200, body)
        self.assertNotIn(self.owner_username, json.dumps(body))
        status, _headers, _body = self.request(
            "GET", "/api/admin/users/%d" % owner_id, token=admin_token,
        )
        self.assertEqual(status, 404)
        status, _headers, _body = self.request(
            "POST", "/api/admin/users/%d/reset-password" % owner_id,
            {"newPassword": "anotherpass123"}, token=admin_token,
        )
        self.assertEqual(status, 404)

        # 负责人账号也不能通过找回密码入口被其他管理员或陌生人重置。
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "UPDATE users SET dl_id = ? WHERE id = ?", ("OWNER-DL-TEST", owner_id)
            )
            conn.commit()
        status, _headers, body = self.request("POST", "/api/forgot", {
            "username": self.owner_username,
            "dlId": "OWNER-DL-TEST",
            "newPassword": "hijacked123",
        })
        self.assertEqual(status, 400, body)
        status, _headers, body = attempt(
            wechat=self.owner_wechat,
            qqEmail=self.owner_email,
            phoneLast4=self.owner_phone4,
        )
        self.assertEqual(status, 200, body)

    def test_admin_password_recovery_is_disabled_for_all_admins(self):
        username, _token = self.make_user("AdminReset")
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "UPDATE users SET role = 'admin', badge = 'admin', dl_id = ?, "
                "wechat_id = ?, emails_json = ? WHERE username = ?",
                ("DL-ADMIN-RESET", "wx_admin_reset",
                 json.dumps(["admin_reset@example.com"]), username),
            )
            conn.commit()
        for payload in (
            {"username": username, "dlId": "DL-ADMIN-RESET", "newPassword": "hijacked123"},
            {"wechatId": "wx_admin_reset", "email": "admin_reset@example.com", "newPassword": "hijacked123"},
        ):
            status, _headers, body = self.request("POST", "/api/forgot", payload)
            self.assertEqual(status, 400, (payload, body))
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 200, body)

    def test_admin_login_and_apis_fail_closed_without_owner_guard(self):
        admin = self.admin_login()
        guard_path = os.path.join(self.tmp.name, "admin_owner_guard.json")
        backup = guard_path + ".test-disabled"
        os.replace(guard_path, backup)
        try:
            status, _headers, body = self.request("POST", "/api/login", {
                "username": self.admin_username,
                "password": self.admin_password,
            })
            self.assertEqual(status, 503, body)
            self.assertEqual(body.get("code"), "admin_guard_unavailable")
            status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
            self.assertEqual(status, 503, body)
            self.assertEqual(body.get("code"), "admin_guard_unavailable")
            # 普通账号登录不受负责人配置影响。
            name, _token = self.make_user("GuardPlain")
            status, _headers, body = self.request("POST", "/api/login", {
                "username": name, "password": "secret123",
            })
            self.assertEqual(status, 200, body)
        finally:
            os.replace(backup, guard_path)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": self.admin_username,
            "password": self.admin_password,
        })
        self.assertEqual(status, 200, body)

    def test_admin_endpoints_require_admin(self):
        _username, token = self.make_user("NotAdmin")
        for method, path in (
            ("GET", "/api/admin/overview"),
            ("GET", "/api/admin/users"),
            ("GET", "/api/admin/users/1"),
            ("POST", "/api/admin/users/1/reset-password"),
            ("DELETE", "/api/admin/users/1"),
        ):
            payload = {"newPassword": "newpass123"} if method == "POST" else None
            status, _headers, _body = self.request(method, path, payload, token=token)
            self.assertEqual(status, 403, (method, path))
        status, _headers, _body = self.request("GET", "/api/admin/overview")
        self.assertEqual(status, 401)

    def test_admin_can_list_inspect_reset_and_delete_users(self):
        username, user_token = self.make_booster("Manage")
        data = {
            "version": 3, "users": [], "coupons": [], "prices": [],
            "records": [
                {"id": "r1", "userId": "u1", "date": "2026-12-14", "amountCents": 5000, "feeCents": 500},
                {"id": "r2", "userId": "u1", "date": "2026-12-14", "amountCents": 9000, "feeCents": 0, "voided": True},
            ],
            "profile": {"nickname": "小北", "dlId": "DL-7788", "bio": "hi", "avatar": ""},
        }
        status, _headers, _body = self.request("PUT", "/api/data", {"data": data}, token=user_token)
        self.assertEqual(status, 200)
        admin = self.admin_login()

        status, _headers, body = self.request("GET", "/api/admin/users?q=" + username, token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["total"], 1)
        item = body["users"][0]
        self.assertEqual(item["username"], username)
        self.assertEqual(item["netCents"], 4500)
        self.assertEqual(item["recordCount"], 1)
        self.assertEqual(item["voidedCount"], 1)
        self.assertEqual(item["dlId"], "DL-7788")
        self.assertEqual(item["nickname"], "小北")
        self.assertNotIn("pass_hash", json.dumps(body, ensure_ascii=False))
        user_id = item["id"]

        status, _headers, body = self.request("GET", "/api/admin/users/%d" % user_id, token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["data"]["records"][0]["id"], "r1")
        self.assertEqual(body["user"]["username"], username)

        status, _headers, body = self.request(
            "POST", "/api/admin/users/%d/reset-password" % user_id,
            {"newPassword": "admin-set-123"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, _body = self.request("GET", "/api/me", token=user_token)
        self.assertEqual(status, 401)
        status, _headers, _body = self.request("POST", "/api/login", {
            "username": username, "password": "admin-set-123",
        })
        self.assertEqual(status, 200)

        status, _headers, body = self.request("GET", "/api/admin/users", token=admin)
        self.assertTrue(body.get("onlyRegularUsers"))
        self.assertNotIn(self.admin_username, [u["username"] for u in body["users"]])
        with sqlite3.connect(self.db_path) as conn:
            admin_id = conn.execute(
                "SELECT id FROM users WHERE username = ?", (self.admin_username,)
            ).fetchone()[0]
        status, _headers, body = self.request("DELETE", "/api/admin/users/%d" % admin_id, token=admin)
        self.assertEqual(status, 400, "管理员账号不能被删除")
        status, _headers, body = self.request("DELETE", "/api/admin/users/%d" % user_id, token=admin)
        self.assertEqual(status, 200, body)
        status, _headers, _body = self.request("POST", "/api/login", {
            "username": username, "password": "admin-set-123",
        })
        self.assertEqual(status, 401)

    def test_admin_overview_exposes_management_controls(self):
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(status, 200, body)
        load = body["load"]
        for key in (
            "cpuPercent", "memoryPercent", "diskPercent", "percent",
            "cpuCount", "load1", "sampledAt",
        ):
            self.assertIn(key, load)
        self.assertGreaterEqual(load["percent"], 0)
        self.assertLessEqual(load["percent"], 100)
        self.assertEqual(body["feedbackRetentionHours"], 168)
        self.assertEqual(body["guestTrialDays"], 0)
        self.assertTrue(body["guestUnlimited"])
        self.assertEqual(body["maxBanSeconds"], 3650 * 24 * 3600)
        self.assertEqual(len(body["banPresets"]), 5)
        self.assertTrue(all(preset.get("key") and preset.get("seconds") for preset in body["banPresets"]))
        self.assertTrue(1 <= body["deviceRegistrationLimit"] <= 10)
        self.assertIsInstance(body["mailConfigured"], bool)

        for account_class in ("formal", "guest"):
            status, _headers, users = self.request(
                "GET", "/api/admin/users?class=" + account_class, token=admin,
            )
            self.assertEqual(status, 200, users)
            self.assertEqual(users["class"], account_class)
            self.assertTrue(all(
                (item["isFormal"] if account_class == "formal" else not item["isFormal"])
                for item in users["users"]
            ), "管理端账号分类筛选结果不正确")
            self.assertGreaterEqual(users["classes"]["all"], users["classes"][account_class])

    def test_admin_operation_logs(self):
        status, _headers, body = self.request("GET", "/api/admin/operation-logs")
        self.assertEqual(status, 401, body)

        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/operation-logs?category=" + urllib.parse.quote("登录"),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(item["action"] == "管理员登录成功" for item in body["items"]))
        self.assertGreaterEqual(body["total"], 1)

        status, _headers, body = self.request(
            "PUT", "/api/admin/settings", {"deviceRegistrationLimit": 2}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "GET", "/api/admin/operation-logs?category=" + urllib.parse.quote("管理员操作") +
            "&q=" + urllib.parse.quote("保存系统设置"),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(
            item["action"] == "保存系统设置" and item["actor"] == self.admin_username
            for item in body["items"]
        ))

        status, _headers, _body = self.request("POST", "/api/login", {
            "username": self.admin_username,
            "password": "definitely-wrong-password",
            "portal": "admin",
        })
        self.assertEqual(status, 401)
        status, _headers, body = self.request(
            "GET", "/api/admin/operation-logs?level=warn&q=" + urllib.parse.quote("管理员登录失败"),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(
            item["action"] == "管理员登录失败" and item["actor"] == self.admin_username
            for item in body["items"]
        ))

    def test_admin_device_registration_limit_is_enforced(self):
        admin = self.admin_login()
        status, _headers, body = self.request(
            "PUT", "/api/admin/settings", {"deviceRegistrationLimit": 3}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["deviceRegistrationLimit"], 3)
        device_id = "limit-device-" + secrets.token_hex(8)
        try:
            for index in range(3):
                suffix = secrets.token_hex(4)
                status, _headers, body = self.request("POST", "/api/register", {
                    "username": "LimitFlag_" + suffix,
                    "password": "secret123",
                    "email": "limitflag_" + suffix + "@example.com",
                    "deviceId": device_id,
                })
                self.assertEqual(status, 200, body)
            suffix = secrets.token_hex(4)
            status, _headers, body = self.request("POST", "/api/register", {
                "username": "LimitFlag_" + suffix,
                "password": "secret123",
                "email": "limitflag_" + suffix + "@example.com",
                "deviceId": device_id,
            })
            self.assertEqual(status, 409, body)
            self.assertEqual(body.get("code"), "device_limit")
            self.assertEqual(body.get("deviceRegistrationLimit"), 3)
            self.assertIn("3", body.get("error", ""))

            for invalid in (0, 11, "abc"):
                status, _headers, _body = self.request(
                    "PUT", "/api/admin/settings",
                    {"deviceRegistrationLimit": invalid}, token=admin,
                )
                self.assertEqual(status, 400, (invalid, status))
        finally:
            self.request("PUT", "/api/admin/settings", {"deviceRegistrationLimit": 2}, token=admin)

    def test_admin_can_grant_device_registration_to_one_user_device(self):
        admin = self.admin_login()
        status, _headers, _body = self.request(
            "PUT", "/api/admin/settings", {"deviceRegistrationLimit": 2}, token=admin,
        )
        self.assertEqual(status, 200)
        device_a = "grant-device-a-" + secrets.token_hex(8)
        device_b = "grant-device-b-" + secrets.token_hex(8)
        try:
            usernames = []
            for _index in range(2):
                suffix = secrets.token_hex(4)
                username = "GrantUser_" + suffix
                status, _headers, body = self.request("POST", "/api/register", {
                    "username": username,
                    "password": "secret123",
                    "email": "grant_" + suffix + "@example.com",
                    "deviceId": device_a,
                })
                self.assertEqual(status, 200, body)
                usernames.append(username)
            suffix = secrets.token_hex(4)
            status, _headers, body = self.request("POST", "/api/register", {
                "username": "GrantOver_" + suffix,
                "password": "secret123",
                "email": "grant_over_" + suffix + "@example.com",
                "deviceId": device_a,
            })
            self.assertEqual(status, 409, body)
            self.assertEqual(body.get("code"), "device_limit")
            self.assertEqual(body.get("deviceRegistrationBonus"), 0)

            user_id = self.admin_user_id(admin, usernames[0])
            status, _headers, body = self.request(
                "POST", "/api/admin/device-registration-grants",
                {"userId": user_id, "delta": 1}, token=admin,
            )
            self.assertEqual(status, 200, body)
            self.assertEqual(body["delta"], 1)
            self.assertEqual(body["deviceBonus"], 1)
            self.assertEqual(body["baseLimit"], 2)
            self.assertEqual(body["effectiveDeviceRegistrationLimit"], 3)

            suffix = secrets.token_hex(4)
            status, _headers, body = self.request("POST", "/api/register", {
                "username": "GrantExtra_" + suffix,
                "password": "secret123",
                "email": "grant_extra_" + suffix + "@example.com",
                "deviceId": device_a,
            })
            self.assertEqual(status, 200, body)

            status, _headers, _body = self.request("POST", "/api/register", {
                "username": "GrantOver2_" + secrets.token_hex(4),
                "password": "secret123",
                "email": "grant_over2_" + secrets.token_hex(6) + "@example.com",
                "deviceId": device_a,
            })
            self.assertEqual(status, 409)

            # 另一台设备不受该用户额外额度影响，仍按默认 2 次限制。
            for _index in range(2):
                suffix = secrets.token_hex(4)
                status, _headers, body = self.request("POST", "/api/register", {
                    "username": "GrantOther_" + suffix,
                    "password": "secret123",
                    "email": "grant_other_" + suffix + "@example.com",
                    "deviceId": device_b,
                })
                self.assertEqual(status, 200, body)
            status, _headers, body = self.request("POST", "/api/register", {
                "username": "GrantOtherOver_" + secrets.token_hex(4),
                "password": "secret123",
                "email": "grant_other_over_" + secrets.token_hex(6) + "@example.com",
                "deviceId": device_b,
            })
            self.assertEqual(status, 409, body)
            self.assertEqual(body.get("deviceRegistrationBonus"), 0)

            for invalid in (0, 11, "abc", 1.5):
                status, _headers, _body = self.request(
                    "POST", "/api/admin/device-registration-grants",
                    {"userId": user_id, "delta": invalid}, token=admin,
                )
                self.assertEqual(status, 400, (invalid, status))
            status, _headers, _body = self.request(
                "POST", "/api/admin/device-registration-grants",
                {"userId": 999999, "delta": 1}, token=admin,
            )
            self.assertEqual(status, 404)
        finally:
            self.request("PUT", "/api/admin/settings", {"deviceRegistrationLimit": 2}, token=admin)

    def test_admin_guests_list_is_separate_and_searchable(self):
        device_id = "guest-list-" + secrets.token_hex(8)
        status, _headers, body = self.request("POST", "/api/guest/id", {"deviceId": device_id})
        self.assertEqual(status, 200, body)
        guest_id = str(body.get("guestId"))
        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/guests?q=" + urllib.parse.quote(guest_id), token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertIn("guests", body)
        self.assertGreaterEqual(body["guestTotal"], 1)
        item = next((row for row in body["guests"] if row["publicId"] == guest_id), None)
        self.assertIsNotNone(item, body)
        for key in ("publicId", "createdAt", "lastSeenAt", "feedbackCount", "supportCount"):
            self.assertIn(key, item)
        self.assertIsInstance(body["feedbackTotal"], int)
        self.assertIsInstance(body["supportTotal"], int)
        status, _headers, body = self.request(
            "GET", "/api/admin/guests?q=no-such-guest-" + secrets.token_hex(8), token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["guests"], [])
        self.assertGreater(body["guestTotal"], 0)
        status, _headers, _body = self.request("GET", "/api/admin/guests")
        self.assertEqual(status, 401)

    def test_admin_inventory_kcb_import_maps_gid_void_and_account_stock(self):
        admin = self.admin_login()
        tz = timezone(timedelta(hours=8))
        now_local = datetime.now(tz)
        month_ts = int(datetime(
            now_local.year, now_local.month, 1, 12, 0, tzinfo=tz
        ).timestamp() * 1000)
        payload = {
            "app": "kcb",
            "v": 1,
            "meta": {"name": "超凡库存", "cats": ["默认", "其他"]},
            "goods": [
                {
                    "id": "g1", "name": "铂金绑", "code": "C1", "spec": "张",
                    "cat": "其他", "unit": "个", "cost": 0, "price": 3.48,
                    "stock": 1, "warn": 2, "note": "测试商品", "ts": month_ts,
                },
                {
                    "id": "g2", "name": "黑卡", "code": "", "spec": "",
                    "cat": "默认", "unit": "件", "cost": 1, "price": 2,
                    "stock": 3, "warn": 0, "note": "", "ts": month_ts,
                },
            ],
            "docs": [
                {
                    "id": "d1", "no": "CK-KCB-001", "type": "out",
                    "items": [{"gid": "g1", "qty": 2, "price": 3.48, "from": "账号A"}],
                    "partner": "闲鱼", "from": "账号A", "note": "出库测试",
                    "ts": month_ts, "void": False,
                },
                {
                    "id": "d2", "no": "RK-KCB-001", "type": "in",
                    "items": [{"gid": "g1", "qty": 3, "price": 0, "from": ""}],
                    "partner": "账号A", "from": "", "note": "",
                    "ts": month_ts, "void": False,
                },
                {
                    "id": "d3", "no": "RK-KCB-002", "type": "in",
                    "items": [{"gid": "g2", "qty": 4, "price": 0, "from": ""}],
                    "partner": "账号作废", "from": "", "note": "重复录入",
                    "ts": month_ts, "void": True,
                },
            ],
        }
        status, _headers, body = self.request(
            "POST", "/api/admin/inventory/import",
            {"data": json.dumps(payload, ensure_ascii=False), "replace": True},
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["productCount"], 2)
        self.assertEqual(body["documentCount"], 3)
        self.assertEqual(body["voidDocumentCount"], 1)
        self.assertEqual(body["ignoredItemCount"], 0)

        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(status, 200, body)
        names = [item["name"] for item in body["products"]]
        self.assertEqual(sorted(names), ["铂金绑", "黑卡"])
        self.assertFalse(any("导入商品" in name for name in names))
        g1 = next(item for item in body["products"] if item["name"] == "铂金绑")
        self.assertEqual(g1["sku"], "C1")
        self.assertEqual(g1["spec"], "张")
        self.assertEqual(g1["lowStock"], 2)
        self.assertEqual(g1["stock"], 1)
        self.assertEqual(g1["accounts"], [{"account": "账号A", "quantity": 1}])
        self.assertEqual(g1["accountCount"], 1)

        stats = body["stats"]
        self.assertEqual(stats["productCount"], 2)
        self.assertEqual(stats["totalStock"], 4)
        self.assertEqual(stats["costValueCents"], 300)
        self.assertEqual(stats["priceValueCents"], 948)
        self.assertEqual(stats["monthInboundDocs"], 1, "作废入库单不计入报表")
        self.assertEqual(stats["monthOutboundDocs"], 1)
        self.assertEqual(stats["monthOutboundCents"], 696)
        self.assertEqual(body["reports"]["monthly"][-1]["outboundDocs"], 1)

        documents = body["documents"]
        self.assertEqual(sum(1 for doc in documents if doc["void"]), 1)
        out_doc = next(doc for doc in documents if doc["docNo"] == "CK-KCB-001")
        self.assertEqual(out_doc["kind"], "out")
        self.assertEqual(out_doc["partyFrom"], "账号A")
        self.assertEqual(out_doc["totalCents"], 696)
        self.assertTrue(out_doc["items"][0]["affectsStock"] is False)
        self.assertEqual(
            out_doc["items"][0]["partyFrom"], "账号A",
            "导入的历史单据不能再次扣减库存快照",
        )

        # 删除导入的历史单据不应改变当前库存；作废单删除也不应改变库存。
        status, _headers, _body = self.request(
            "DELETE", "/api/admin/inventory/documents/%d" % out_doc["id"], token=admin,
        )
        self.assertEqual(status, 200)
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["stats"]["totalStock"], 4)

    def test_admin_inventory_book_crud_stock_import_and_isolation(self):
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("ownerOnly"))
        for key in ("products", "documents", "stats", "reports", "lowStockProducts", "recentDocuments"):
            self.assertIn(key, body)

        status, _headers, body = self.request("POST", "/api/admin/inventory/products", {
            "name": "测试库存商品-" + secrets.token_hex(3),
            "sku": "INV-" + secrets.token_hex(3),
            "category": "测试分类",
            "unit": "个",
            "costCents": 1000,
            "priceCents": 2000,
            "lowStock": 2,
            "initialStock": 5,
            "note": "库存本测试",
        }, token=admin)
        self.assertEqual(status, 200, body)
        product = body["product"]
        product_id = product["id"]
        self.assertEqual(product["stock"], 5)
        self.assertEqual(product["costCents"], 1000)
        self.assertEqual(product["priceCents"], 2000)
        self.assertEqual(product["lowStock"], 2)

        status, _headers, body = self.request("POST", "/api/admin/inventory/documents", {
            "kind": "out",
            "date": "2026-12-15",
            "partner": "测试客户",
            "items": [{"productId": product_id, "quantity": 2, "unitCents": 2500}],
        }, token=admin)
        self.assertEqual(status, 200, body)
        out_doc_id = body["document"]["id"]
        self.assertEqual(body["document"]["totalCents"], 5000)
        self.assertEqual(body["document"]["items"][0]["productName"], product["name"])

        status, _headers, body = self.request("POST", "/api/admin/inventory/documents", {
            "kind": "out", "items": [{"productId": product_id, "quantity": 4}],
        }, token=admin)
        self.assertEqual(status, 400, body)
        self.assertIn("库存不足", body.get("error", ""))

        status, _headers, body = self.request("POST", "/api/admin/inventory/documents", {
            "kind": "in",
            "date": "2026-12-15",
            "partner": "测试供应商",
            "items": [{"productId": product_id, "quantity": 10, "unitCents": 1500}],
        }, token=admin)
        self.assertEqual(status, 200, body)
        in_doc_id = body["document"]["id"]
        self.assertEqual(body["document"]["totalCents"], 15000)

        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(status, 200, body)
        current = next(item for item in body["products"] if item["id"] == product_id)
        self.assertEqual(current["stock"], 13, "5 − 2 + 10 = 13")
        self.assertEqual(current["costCents"], 1385, "加权成本应更新")
        self.assertEqual(body["stats"]["productCount"], 1)
        self.assertEqual(body["stats"]["lowStockCount"], 0)
        self.assertEqual(body["stats"]["monthOutboundCents"], 5000)

        status, _headers, body = self.request(
            "DELETE", "/api/admin/inventory/documents/%d" % out_doc_id, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        current = next(item for item in body["products"] if item["id"] == product_id)
        self.assertEqual(current["stock"], 15)
        status, _headers, body = self.request(
            "DELETE", "/api/admin/inventory/documents/%d" % in_doc_id, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        current = next(item for item in body["products"] if item["id"] == product_id)
        self.assertEqual(current["stock"], 5)

        status, _headers, body = self.request(
            "PUT", "/api/admin/inventory/products/%d" % product_id,
            {"name": product["name"], "priceCents": 2200, "lowStock": 10}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["product"]["priceCents"], 2200)
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(body["stats"]["lowStockCount"], 1)

        status, _headers, body = self.request("GET", "/api/admin/inventory/export", token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["format"], "jingji-inventory")
        self.assertGreaterEqual(len(body["products"]), 1)

        import_name = "导入库存商品-" + secrets.token_hex(3)
        import_payload = {
            "商品": [{
                "名称": import_name, "库存": 7, "成本价": 3.5, "售价": 5,
                "分类": "导入分类", "单位": "件", "低库存": 2, "编号": "IMP-1",
            }],
            "单据": [{
                "类型": "出库", "日期": "2026-12-14", "客户": "导入客户",
                "明细": [{"商品": import_name, "数量": 1, "单价": 8}],
            }],
        }
        status, _headers, body = self.request("POST", "/api/admin/inventory/import", {
            "data": json.dumps(import_payload, ensure_ascii=False),
            "replace": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["productCount"], 1)
        self.assertEqual(body["documentCount"], 1)
        self.assertTrue(body["replaced"])
        status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
        self.assertEqual(len(body["products"]), 1)
        imported = body["products"][0]
        self.assertEqual(imported["name"], import_name)
        self.assertEqual(imported["stock"], 7)
        self.assertEqual(imported["costCents"], 350)
        self.assertEqual(imported["priceCents"], 500)
        self.assertEqual(imported["category"], "导入分类")
        self.assertEqual(imported["unit"], "件")
        self.assertEqual(imported["lowStock"], 2)
        self.assertEqual(body["documents"][0]["source"], "import")

        status, _headers, _body = self.request("DELETE", "/api/admin/inventory/products/%d" % product_id, token=admin)
        self.assertEqual(status, 404, "替换导入后旧商品应已被清除")

        other_admin = "admin_inv_" + secrets.token_hex(4)
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "INSERT INTO users (username, pass_hash, salt, created_at, updated_at, role) "
                "SELECT ?, pass_hash, salt, created_at, updated_at, 'admin' FROM users WHERE username = ?",
                (other_admin, self.admin_username),
            )
            conn.commit()
        try:
            status, _headers, body = self.request("POST", "/api/login", {
                "username": other_admin, "password": self.admin_password,
            })
            self.assertEqual(status, 200, body)
            other_token = body["token"]
            status, _headers, body = self.request("GET", "/api/admin/inventory", token=other_token)
            self.assertEqual(status, 200, body)
            self.assertEqual(body["products"], [], "其他管理员库存本应为空")
            self.assertEqual(body["documents"], [])
            status, _headers, body = self.request("GET", "/api/admin/inventory", token=admin)
            self.assertEqual(len(body["products"]), 1, "原管理员数据不应被影响")
        finally:
            with sqlite3.connect(self.db_path) as conn:
                conn.execute("DELETE FROM users WHERE username = ?", (other_admin,))
                conn.commit()

    def test_register_reports_duplicate_email_and_wechat(self):
        suffix = secrets.token_hex(4)
        email = "dupmail_" + suffix + "@example.com"
        wechat = "dupwx_" + suffix
        status, _headers, body = self.request("POST", "/api/register", {
            "username": "DupOwner_" + suffix,
            "password": "secret123",
            "email": email,
            "wechatId": wechat,
            "deviceId": "dupmail-device-" + suffix,
        })
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("POST", "/api/register", {
            "username": "DupMail_" + secrets.token_hex(4),
            "password": "secret123",
            "email": email,
            "deviceId": "dup-other-device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 409, body)
        self.assertEqual(body.get("code"), "email_taken")
        self.assertIn("邮箱已被注册", body.get("error", ""))
        status, _headers, body = self.request("POST", "/api/register", {
            "username": "DupWx_" + secrets.token_hex(4),
            "password": "secret123",
            "email": "dupwx_" + secrets.token_hex(8) + "@example.com",
            "wechatId": wechat,
            "deviceId": "dup-wx-device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 409, body)
        self.assertEqual(body.get("code"), "wechat_taken")
        self.assertIn("微信号已被注册", body.get("error", ""))

    def test_admin_ban_range_presets_and_unban(self):
        admin = self.admin_login()
        username, _user_token = self.make_user("BanTarget")
        user_id = self.admin_user_id(admin, username)
        status, _headers, overview = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(status, 200, overview)
        preset = overview["banPresets"][0]

        status, _headers, body = self.request(
            "POST", "/api/admin/users/%d/ban" % user_id,
            {"durationSeconds": preset["seconds"], "reason": "", "preset": preset["key"]},
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["bannedUntil"])
        self.assertTrue(body["user"]["isBanned"])
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 423, body)
        self.assertEqual(body.get("code"), "banned")
        self.assertTrue(body.get("banPreset"))

        max_seconds = 3650 * 24 * 3600
        for duration in (30, max_seconds + 1):
            status, _headers, body = self.request(
                "POST", "/api/admin/users/%d/ban" % user_id,
                {"durationSeconds": duration, "reason": "测试"}, token=admin,
            )
            self.assertEqual(status, 400, (duration, body))
        status, _headers, body = self.request(
            "POST", "/api/admin/users/%d/ban" % user_id,
            {"durationSeconds": 0, "reason": ""}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertFalse(body["user"]["isBanned"])
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 200, body)

        status, _headers, body = self.request(
            "POST", "/api/admin/users/%d/ban" % user_id,
            {"durationSeconds": max_seconds, "reason": "最长封禁边界测试"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["user"]["isBanned"])
        status, _headers, body = self.request(
            "POST", "/api/admin/users/%d/ban" % user_id,
            {"durationSeconds": 0}, token=admin,
        )
        self.assertEqual(status, 200, body)

    def test_feedback_reply_and_compressed_168h_archive(self):
        _username, user_token = self.make_user("Feedback")
        content = "归档测试反馈-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/feedback", {
            "content": content,
            "category": "功能建议",
            "contact": "wx-feedback-test",
            "appVersion": "1.6.0",
        }, token=user_token)
        self.assertEqual(status, 200, body)
        feedback_id = body["id"]
        admin = self.admin_login()

        status, _headers, body = self.request(
            "GET", "/api/admin/feedback?status=open&q=" + urllib.parse.quote(content),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        item = next((entry for entry in body["items"] if entry["id"] == feedback_id), None)
        self.assertIsNotNone(item)
        self.assertFalse(item["archived"])

        status, _headers, body = self.request(
            "POST", "/api/admin/feedback/%d/reply" % feedback_id,
            {"reply": "已收到，正在核实", "resolve": False}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertFalse(body["archived"])
        status, _headers, body = self.request(
            "GET", "/api/admin/feedback?status=open&q=" + urllib.parse.quote(content),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        item = next(entry for entry in body["items"] if entry["id"] == feedback_id)
        self.assertEqual(item["replies"][-1]["text"], "已收到，正在核实")
        self.assertEqual(item["status"], "replied")

        status, _headers, body = self.request(
            "POST", "/api/admin/feedback/%d/reply" % feedback_id,
            {"reply": "问题已处理，感谢反馈", "resolve": True}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["archived"])
        self.assertEqual(body["retentionHours"], 168)
        self.assertTrue(body["expiresAt"])

        with sqlite3.connect(self.db_path) as conn:
            active_count = conn.execute(
                "SELECT COUNT(*) FROM feedback WHERE id = ?", (feedback_id,),
            ).fetchone()[0]
            archive_row = conn.execute(
                "SELECT payload, resolved_at, expire_at FROM feedback_archive WHERE original_id = ?",
                (feedback_id,),
            ).fetchone()
        self.assertEqual(active_count, 0)
        self.assertIsNotNone(archive_row)
        self.assertTrue(archive_row[0].startswith("z2:"), "已归档反馈应以压缩格式保存")
        self.assertEqual(int(archive_row[2]) - int(archive_row[1]), 168 * 3600)

        status, _headers, body = self.request(
            "GET", "/api/admin/feedback?status=resolved&q=" + urllib.parse.quote(content),
            token=admin,
        )
        self.assertEqual(status, 200, body)
        item = next((entry for entry in body["items"] if entry["id"] == feedback_id), None)
        self.assertIsNotNone(item)
        self.assertTrue(item["archived"])
        self.assertEqual([reply["text"] for reply in item["replies"]], [
            "已收到，正在核实", "问题已处理，感谢反馈",
        ])
        status, _headers, body = self.request(
            "POST", "/api/admin/feedback/%d/reply" % feedback_id,
            {"reply": "归档后再次回复", "resolve": True}, token=admin,
        )
        self.assertEqual(status, 409, body)

    def test_admin_welfare_delivers_inbox_and_reports_mail_status(self):
        suffix = secrets.token_hex(4)
        username = "Welfare_" + suffix
        email = "welfare_" + suffix + "@example.com"
        status, _headers, body = self.request("POST", "/api/register", {
            "username": username,
            "password": "secret123",
            "email": email,
            "deviceId": "welfare-device-" + secrets.token_hex(8),
        })
        self.assertEqual(status, 200, body)
        user_token = body["token"]
        admin = self.admin_login()
        user_id = self.admin_user_id(admin, username)

        status, _headers, body = self.request(
            "POST", "/api/admin/welfare",
            {
                "userId": user_id, "title": "测试福利", "content": "赠送 7 天 VIP",
                "vipDays": 7, "sendEmail": True,
            },
            token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["recipientCount"], 1)
        self.assertEqual(body["vipDays"], 7)
        self.assertEqual(body["delivery"], "inApp")
        self.assertFalse(body["sendEmail"])
        self.assertEqual(body["emailCounts"].get("none"), 1)
        self.assertEqual(body["emailCounts"].get("queued"), 0)
        self.assertEqual(body["emailCounts"].get("unconfigured"), 0)

        status, _headers, body = self.request("GET", "/api/messages", token=user_token)
        self.assertEqual(status, 200, body)
        message = next((item for item in body["items"] if item["title"] == "测试福利"), None)
        self.assertIsNotNone(message)
        self.assertEqual(message["kind"], "welfare")
        self.assertEqual(message["vipDays"], 7)
        self.assertEqual(message["emailStatus"], "none")
        with sqlite3.connect(self.db_path) as conn:
            outbox_count = conn.execute(
                "SELECT COUNT(*) FROM mail_outbox WHERE user_id = ? AND subject = ?",
                (user_id, "测试福利"),
            ).fetchone()[0]
        self.assertEqual(outbox_count, 0)

        status, _headers, body = self.request("GET", "/api/me", token=user_token)
        self.assertEqual(status, 200, body)
        self.assertTrue(body["vipActive"])
        self.assertTrue(body["vipUntil"])
        status, _headers, body = self.request(
            "GET", "/api/admin/welfare?limit=100", token=admin,
        )
        self.assertEqual(status, 200, body)
        logged = next((item for item in body["items"] if item["userId"] == user_id and item["title"] == "测试福利"), None)
        self.assertIsNotNone(logged)
        self.assertEqual(logged["emailTo"], "")
        self.assertEqual(body["delivery"], "inApp")

    def test_admin_unknown_request_alert(self):
        admin = self.admin_login()
        attacker = "203.0.113." + str(secrets.randbelow(200) + 1)
        for _ in range(20):
            status, _headers, _body = self.request(
                "GET", "/api/no-such-route",
                extra_headers={"X-Forwarded-For": attacker},
            )
            self.assertEqual(status, 404)
        status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(status, 200)
        matching = [a for a in body["alerts"] if a["kind"] == "unknown_requests" and attacker in a["message"]]
        self.assertTrue(matching, "高频 404 应生成管理员预警")
        status, _headers, _body = self.request("POST", "/api/admin/alerts/read", token=admin)
        self.assertEqual(status, 200)
        status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(body["unreadAlertCount"], 0)

    # ---------- App 启动校验、设备封禁与解除申请 ----------
    def test_admin_app_challenge_and_verify(self):
        device = "admin-device-" + secrets.token_hex(8)
        status, _headers, body = self.request("POST", "/api/admin-app/challenge", {
            "deviceId": device,
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body["adminRelease"]["version"], "1.4.0")
        message = "|".join([
            body["challengeId"], body["challenge"], device,
            "com.dafeiyu.jingjidadan.admin", "14", self.admin_release_sha,
            "0a400de1460a82d9111c530e1fa7d286bbfc11a41f4db3d54a931640b46be7e3",
        ]).encode("utf-8")
        proof = hmac.new(
            bytes.fromhex(self.admin_guard_key_hex), message, hashlib.sha256,
        ).hexdigest()
        status, _headers, body = self.request("POST", "/api/admin-app/verify", {
            "challengeId": body["challengeId"],
            "challenge": body["challenge"],
            "packageName": "com.dafeiyu.jingjidadan.admin",
            "versionCode": 14,
            "apkSha256": self.admin_release_sha,
            "certSha256": "0a400de1460a82d9111c530e1fa7d286bbfc11a41f4db3d54a931640b46be7e3",
            "deviceId": device,
            "proof": proof,
        })
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("token"))
        self.assertTrue(body.get("requestKey"))

    def test_app_verify_accepts_current_and_allowed_old_release(self):
        device = "app-device-" + secrets.token_hex(8)
        status, body = self.app_verify(device, 8, self.release_sha)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("token"))
        app_token = body["token"]
        status, _headers, _body = self.request(
            "GET", "/api/meta", extra_headers={"Origin": "https://dadan.local"},
        )
        self.assertEqual(status, 403)
        status, _headers, body = self.request(
            "GET", "/api/meta",
            extra_headers={"Origin": "https://dadan.local", "X-Jingji-App": app_token},
        )
        self.assertEqual(status, 200, body)

        old_device = "app-device-" + secrets.token_hex(8)
        status, body = self.app_verify(old_device, 7, self.old_release_sha)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("token"))

    def test_app_verify_unknown_release_is_banned(self):
        device = "app-unknown-" + secrets.token_hex(8)
        status, body = self.app_verify(device, 6, "c" * 64)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_version_unknown")
        ban = body.get("appBan")
        self.assertIsInstance(ban, dict)
        self.assertTrue(ban.get("banned"))
        status, body = self.app_challenge(device)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_device_banned")

    def test_app_verify_modified_apk_bans_device_and_appeal_release(self):
        device = "app-tampered-" + secrets.token_hex(8)
        status, body = self.app_verify(device, 8, "d" * 64)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_integrity_failed")
        ban = body.get("appBan")
        self.assertIsInstance(ban, dict)
        self.assertTrue(ban.get("banned"))
        ban_id = ban["id"]

        status, body = self.app_challenge(device)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_device_banned")
        status, body = self.app_verify(device, 8, self.release_sha)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_device_banned")

        status, _headers, body = self.request("POST", "/api/app/appeal", {
            "deviceId": device,
            "contact": "wx-appeal-001",
            "note": "官方安装包被误判，请管理员核实解除。",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("appealStatus"), "pending")

        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/app-bans?status=active", token=admin,
        )
        self.assertEqual(status, 200, body)
        item = next((row for row in body["items"] if row["id"] == ban_id), None)
        self.assertIsNotNone(item, body)
        self.assertEqual(item["appealStatus"], "pending")
        self.assertEqual(item["appealContact"], "wx-appeal-001")
        self.assertTrue(item.get("appealAt"))
        status, _headers, body = self.request(
            "POST", "/api/admin/app-bans/%d/action" % ban_id,
            {"action": "release", "note": "已核实为官方包"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, body = self.app_challenge(device)
        self.assertEqual(status, 200, body)

    def test_app_verify_bad_proof_and_wrong_signature_both_ban(self):
        device = "app-proof-" + secrets.token_hex(8)
        status, body = self.app_verify(device, 8, proof_override="0" * 64)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_proof_invalid")
        self.assertTrue(body.get("appBan", {}).get("banned"))

        device2 = "app-cert-" + secrets.token_hex(8)
        status, body = self.app_verify(device2, 8, cert_sha="e" * 64)
        self.assertEqual(status, 403, body)
        self.assertEqual(body.get("code"), "app_signature_invalid")
        self.assertTrue(body.get("appBan", {}).get("banned"))

    def test_app_token_is_rejected_after_admin_ban_release(self):
        device = "app-token-" + secrets.token_hex(8)
        status, body = self.app_verify(device, 8, self.release_sha)
        self.assertEqual(status, 200, body)
        app_token = body["token"]
        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/app-bans?status=all", token=admin,
        )
        self.assertEqual(status, 200, body)
        # 直接通过测试夹具封禁一个独立设备，确认旧令牌不能继续绕过。
        status, body = self.app_verify(device, 8, "f" * 64)
        self.assertEqual(status, 403, body)
        status, _headers, _body = self.request(
            "GET", "/api/meta",
            extra_headers={"Origin": "https://dadan.local", "X-Jingji-App": app_token},
        )
        self.assertEqual(status, 403)

    # ---------- 客服：关键词、AI、统一人工请求与关闭 ----------
    def support_thread(self, client, token=None):
        path = "/api/support/thread?clientId=" + urllib.parse.quote(client)
        status, _headers, body = self.request("GET", path, token=token)
        return status, body

    def test_support_keyword_ai_human_and_admin_reply(self):
        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/support/settings", token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("aiEnabled"))
        self.assertTrue(body.get("aiConfigured"))
        self.assertNotIn(self.fake_ai_key, json.dumps(body))
        self.assertFalse(body.get("canManageLevel2"))
        self.assertNotIn(self.owner_username, json.dumps(body))
        self.assertTrue(body.get("contact", {}).get("expedite"))
        self.assertTrue(body.get("contact", {}).get("humanContact"))
        self.assertEqual(body.get("contact", {}).get("level2"), "")
        self.assertFalse(body.get("contact", {}).get("level2Online"))

        # 统一人工客服：任意管理员都可以设置联系方式与人工客服上线/下班。
        status, _headers, body = self.request(
            "GET", "/api/admin/support/settings", token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("contact", {}).get("humanOnline"))
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "humanOnline": False,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertFalse(body.get("humanOnline"))
        self.assertFalse(body.get("contact", {}).get("humanOnline"))
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "humanOnline": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("humanOnline"))
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "expediteContact": "统一人工客服：请扫码添加企业微信",
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("contact", {}).get("expedite"), "统一人工客服：请扫码添加企业微信")
        self.assertEqual(body.get("contact", {}).get("humanContact"), "统一人工客服：请扫码添加企业微信")

        status, _headers, body = self.request("POST", "/api/admin/support/keywords", {
            "keyword": "发货时间", "reply": "关键词回复：一般在下单后 24 小时内处理。",
        }, token=admin)
        self.assertEqual(status, 200, body)
        keyword_id = body["item"]["id"]

        client = "support-client-" + secrets.token_hex(8)
        status, body = self.support_thread(client)
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("status"), "ai")
        self.assertEqual(body.get("messages"), [])
        self.assertEqual(
            body.get("contact", {}).get("humanContact"),
            "统一人工客服：请扫码添加企业微信",
        )
        self.assertEqual(body.get("contact", {}).get("level2"), "")
        self.assertFalse(body.get("contact", {}).get("level2Online"))

        calls_before = len(MockDeepSeekHandler.calls)
        status, _headers, body = self.request("POST", "/api/support/messages", {
            "clientId": client, "content": "请问发货时间是什么时候？",
        })
        self.assertEqual(status, 200, body)
        self.assertIn("关键词回复", body["messages"][-1]["content"])
        self.assertEqual(len(MockDeepSeekHandler.calls), calls_before)

        status, _headers, body = self.request("POST", "/api/support/messages", {
            "clientId": client, "content": "商城订单有哪几种状态？",
        })
        self.assertEqual(status, 200, body)
        self.assertIn("AI 测试回复：", body["messages"][-1]["content"])
        self.assertEqual(len(MockDeepSeekHandler.calls), calls_before + 1)
        last_call = MockDeepSeekHandler.calls[-1]
        self.assertTrue(last_call["auth"].startswith("Bearer "))
        self.assertTrue(any("不要索要密码" in item.get("content", "")
                            for item in last_call["payload"].get("messages", [])))

        status, _headers, body = self.request("POST", "/api/support/human", {
            "clientId": client,
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("status"), "waiting")
        self.assertTrue(any(item.get("role") == "system" for item in body["messages"]))
        self.assertFalse(any("二级" in item.get("content", "") for item in body["messages"]))
        thread_id = body["threadId"]
        self.assertGreater(thread_id, 0)

        # 超过原来的等待时间也不再升级为二级处理，仍留在统一人工队列。
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "UPDATE support_threads SET human_requested_at = human_requested_at - 601 WHERE id = ?",
                (thread_id,),
            )
            conn.commit()
        status, body = self.support_thread(client)
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("status"), "waiting")
        self.assertEqual(body.get("level2At"), "")
        self.assertFalse(any("二级处理" in item.get("content", "") for item in body["messages"]))

        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads?status=all", token=admin,
        )
        self.assertEqual(status, 200, body)
        item = next((row for row in body["items"] if row["id"] == thread_id), None)
        self.assertIsNotNone(item, body)
        self.assertEqual(item.get("status"), "waiting")
        self.assertFalse(item.get("level2Only"))
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads/%d" % thread_id, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertGreaterEqual(len(body.get("messages", [])), 4)
        self.assertFalse(body.get("level2Only"))
        self.assertTrue(body.get("canReply"))

        # 任意管理员均可回复统一人工客服会话。
        status, _headers, body = self.request(
            "POST", "/api/admin/support/threads/%d/reply" % thread_id,
            {"content": "管理员已接入，请稍等。"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, body = self.support_thread(client)
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("status"), "human")
        self.assertIn("管理员已接入，请稍等。", [m["content"] for m in body["messages"]])

        # 兼容旧版数据库里的二级会话：按普通人工会话读取和处理。
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "UPDATE support_threads SET status = 'level2', level2_at = ? WHERE id = ?",
                (int(time.time()), thread_id),
            )
            conn.commit()
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads/%d" % thread_id, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("status"), "human")
        self.assertFalse(body.get("level2Only"))
        self.assertTrue(body.get("canReply"))
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads?status=human", token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(row["id"] == thread_id and row["status"] == "human" for row in body["items"]))
        status, _headers, body = self.request(
            "POST", "/api/admin/support/threads/%d/reply" % thread_id,
            {"content": "兼容二级历史会话回复"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, body = self.support_thread(client)
        self.assertEqual(status, 200, body)
        self.assertIn("兼容二级历史会话回复", [m["content"] for m in body["messages"]])

        status, _headers, body = self.request(
            "POST", "/api/admin/support/threads/%d/close" % thread_id,
            {}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, body = self.support_thread(client)
        self.assertEqual(body.get("status"), "closed")

        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "humanOnline": False,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertFalse(body.get("humanOnline"))
        status, body = self.support_thread(client)
        self.assertEqual(status, 200, body)
        self.assertFalse(body.get("contact", {}).get("humanOnline"))
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "humanOnline": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("humanOnline"))

        status, _headers, body = self.request("DELETE", "/api/admin/support/keywords/%d" % keyword_id, token=admin)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "aiEnabled": False,
        }, token=admin)
        self.assertEqual(status, 200, body)
        self.assertFalse(body.get("aiEnabled"))
        status, _headers, body = self.request("POST", "/api/admin/support/settings", {
            "aiEnabled": True,
        }, token=admin)
        self.assertEqual(status, 200, body)

    def test_support_endpoints_require_admin_and_ignore_guest_tokens(self):
        _name, token = self.make_user("supportperm")
        for method, path in (
            ("GET", "/api/admin/support/threads"),
            ("GET", "/api/admin/support/settings"),
            ("POST", "/api/admin/support/keywords"),
        ):
            payload = {"keyword": "x", "reply": "y"} if method == "POST" else None
            status, _headers, _body = self.request(method, path, payload, token=token)
            self.assertEqual(status, 403, (method, path))
        status, body = self.support_thread("guest-support-" + secrets.token_hex(6))
        self.assertEqual(status, 200, body)
        self.assertEqual(body["status"], "ai")

    # ---------- v1.7.0：数字 ID / 风险预警 / 店铺商家 / 订单与争议 ----------
    def test_guest_numeric_id_and_runtime_risk_alert(self):
        device_id = "device-" + secrets.token_hex(8)
        status, _headers, body = self.request("POST", "/api/guest/id", {"deviceId": device_id})
        self.assertEqual(status, 200, body)
        guest_id = body.get("guestId")
        self.assertRegex(str(guest_id), r"^\d{6,12}$")
        status, _headers, body = self.request("POST", "/api/guest/id", {"deviceId": device_id})
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("guestId"), guest_id, "同一设备应保持同一个游客数字 ID")

        status, _headers, body = self.request("POST", "/api/risk/events", {
            "clientId": device_id,
            "events": [{
                "kind": "runtime",
                "message": "TypeError: 测试异常",
                "detail": "at test.js:1:1",
                "page": "mall",
                "appVersion": "1.7.0",
            }],
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("accepted"), 1)

        admin = self.admin_login()
        status, _headers, body = self.request(
            "GET", "/api/admin/risk-users?status=open&q=" + str(guest_id), token=admin
        )
        self.assertEqual(status, 200, body)
        item = next((row for row in body["items"] if row["publicId"] == guest_id), None)
        self.assertIsNotNone(item, body)
        self.assertGreaterEqual(item["riskScore"], 1)
        risk_id = item["id"]
        status, _headers, body = self.request(
            "GET", "/api/admin/risk-users/%d/events" % risk_id, token=admin
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(len(body["events"]), 1)
        self.assertIn("TypeError", body["events"][0]["message"])
        status, _headers, body = self.request(
            "POST", "/api/admin/risk-users/%d/clear" % risk_id,
            {"action": "clear"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "GET", "/api/admin/risk-users?status=cleared&q=" + str(guest_id), token=admin
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(row["id"] == risk_id for row in body["items"]))

    def test_admin_creates_user_store_merchant_and_enforces_merchant_scope(self):
        admin = self.admin_login()
        username = "newuser_" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/users", {
            "username": username, "password": "secret123", "email": username + "@example.com",
        }, token=admin)
        self.assertEqual(status, 200, body)
        created = body.get("item") or body.get("user") or body
        public_id = created.get("publicId")
        self.assertRegex(str(public_id), r"^\d{6,12}$")
        status, _headers, body = self.request("POST", "/api/login", {
            "username": username, "password": "secret123",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("role"), "user")
        self.assertEqual(body.get("publicId"), public_id)

        store_name = "测试店铺-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-stores", {
            "name": store_name, "grade": "recommended", "description": "测试店铺简介",
            "sortOrder": 5, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        store_id = body["item"]["id"]
        self.assertEqual(body["item"]["gradeLabel"], "高评推荐")

        merchant_name = "merchant_" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/merchants", {
            "username": merchant_name, "password": "secret123", "storeId": store_id,
        }, token=admin)
        self.assertEqual(status, 200, body)
        merchant_public_id = body["item"]["publicId"]
        self.assertRegex(str(merchant_public_id), r"^\d{6,12}$")

        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "merchant",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("role"), "merchant")
        self.assertEqual(body.get("storeId"), store_id)
        merchant_token = body["token"]
        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "admin",
        })
        self.assertEqual(status, 403, body)

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products", {
                "name": "店铺测试商品-" + secrets.token_hex(4),
                "priceCents": 2500, "unit": "件", "category": "测试分类",
                "active": True,
            }, token=merchant_token,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"].get("storeId"), store_id)
        for path in ("/api/admin/users", "/api/admin/mall-stores", "/api/admin/merchants",
                     "/api/admin/risk-users", "/api/admin/disputes"):
            status, _headers, _body = self.request("GET", path, token=merchant_token)
            self.assertEqual(status, 403, path)

        support_client = "merchant-support-" + secrets.token_hex(8)
        status, _headers, body = self.request("POST", "/api/support/messages", {
            "clientId": support_client, "content": "商家客服队列隔离测试",
            "scope": "merchant", "storeId": store_id,
        })
        self.assertEqual(status, 200, body)
        support_thread_id = body.get("threadId")
        self.assertGreater(support_thread_id, 0)
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads?status=all", token=merchant_token,
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(any(row["id"] == support_thread_id for row in body["items"]))
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads?status=all", token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertFalse(any(row["id"] == support_thread_id for row in body["items"]))
        status, _headers, body = self.request(
            "GET", "/api/admin/support/threads/%d" % support_thread_id, token=admin,
        )
        self.assertEqual(status, 404, body)

    def test_mall_order_progress_dispute_evidence_and_resolution(self):
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        store = body["stores"][0]
        product_name = "流程测试商品-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": product_name, "priceCents": 5000, "unit": "件",
            "category": "测试分类", "storeId": store["id"],
            "trackStock": True, "stockQuantity": 3, "stockAccountName": "流程测试号 A",
            "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        product_id = body["item"]["id"]
        _username, user_token = self.make_user("mallflow")
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": product_id, "quantity": 1, "contact": "wx-flow",
        }, token=user_token)
        self.assertEqual(status, 200, body)
        order_id = body["id"]
        self.assertEqual(body["status"], "unpaid")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % order_id, {}, token=user_token
        )
        self.assertEqual(status, 200, body)
        self.assertTrue(body["item"].get("paymentSubmittedAt"))
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % order_id,
            {"action": "confirm_payment"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "awaiting_ship")
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % order_id,
            {"action": "ship", "trackingInfo": "SF123456789"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "shipped")
        self.assertTrue(body["item"].get("autoCompleteAt"))
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/receive" % order_id, {}, token=user_token
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "completed")
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": product_id, "quantity": 1, "contact": "wx-flow-2",
        }, token=user_token)
        self.assertEqual(status, 200, body)
        order2 = body["id"]
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/disputes" % order2, {
                "reason": "未收到发货信息",
                "detail": "付款后等待三天仍没有发货记录，请人工客服核实处理。",
            }, token=user_token,
        )
        self.assertEqual(status, 200, body)
        dispute = body["item"]
        dispute_id = dispute["id"]
        self.assertEqual(dispute["status"], "open")
        self.assertTrue(dispute.get("slaLabel"))
        self.assertTrue(dispute.get("dueAt"))
        status, _headers, body = self.request(
            "POST", "/api/admin/disputes/%d/evidence" % dispute_id,
            {"content": "平台已联系商家核实发货记录"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/disputes/%d/resolve" % dispute_id,
            {"action": "cancel", "resolution": "核实后取消订单并原路退款"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "resolved")
        self.assertEqual(body["item"]["resolutionAction"], "cancel")
        status, _headers, body = self.request(
            "GET", "/api/mall/orders/mine", token=user_token
        )
        self.assertEqual(status, 200, body)
        target = next(row for row in body["items"] if row["id"] == order2)
        self.assertEqual(target["status"], "canceled")

    def test_mall_user_cancel_order_reasons_and_stock_restore(self):
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        store = body["stores"][0]
        product_name = "取消测试商品-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": product_name, "priceCents": 1000, "unit": "件",
            "category": "取消测试", "storeId": store["id"],
            "trackStock": True, "stockQuantity": 5,
            "stockAccountName": "取消测试号-" + secrets.token_hex(3), "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        product_id = body["item"]["id"]
        _username, token = self.make_user("mallcancel")
        _other_name, other_token = self.make_user("mallcancelother")

        def stock_left():
            status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
            self.assertEqual(status, 200, body)
            row = next(item for item in body["items"] if item["id"] == product_id)
            return row["stock"]

        def place_order(suffix):
            status, _headers, body = self.request("POST", "/api/mall/orders", {
                "productId": product_id, "quantity": 1, "contact": "wx-cancel-" + suffix,
            }, token=token)
            self.assertEqual(status, 200, body)
            return body["id"]

        # 未登录不能取消；未付款订单不占库存，取消后也不回补。
        unpaid_id = place_order("unpaid")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id, {"reason": "不想要了"}
        )
        self.assertEqual(status, 401, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id, {}, token=token
        )
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id,
            {"reason": "随便取消"}, token=token,
        )
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id,
            {"reason": "其他", "detail": "   "}, token=token,
        )
        self.assertEqual(status, 400, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id,
            {"reason": "其他", "detail": "字" * 201}, token=token,
        )
        self.assertEqual(status, 400, body)
        self.assertEqual(stock_left(), 5)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % unpaid_id,
            {"reason": "不想要了"}, token=token,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "canceled")
        self.assertEqual(body["item"]["cancelReason"], "不想要了")
        self.assertTrue(body["item"].get("canceledAt"))
        self.assertEqual(stock_left(), 5)

        # 已确认收款未发货的订单持有库存，取消后回补；"其他"原因会保存补充文字。
        paid_id = place_order("paid")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % paid_id, {}, token=token
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % paid_id,
            {"action": "confirm_payment"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(stock_left(), 4)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % paid_id,
            {"reason": "其他", "detail": "和朋友约好的时间变了"}, token=token,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "canceled")
        self.assertEqual(body["item"]["cancelReason"], "其他：和朋友约好的时间变了")
        self.assertEqual(stock_left(), 5)

        # 已发货订单不能由用户直接取消，且他人不能取消别人的订单。
        shipped_id = place_order("shipped")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % shipped_id, {}, token=token
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % shipped_id,
            {"action": "confirm_payment"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % shipped_id,
            {"action": "ship"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % shipped_id,
            {"reason": "不想要了"}, token=token,
        )
        self.assertEqual(status, 409, body)
        self.assertEqual(stock_left(), 4)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/cancel" % shipped_id,
            {"reason": "不想要了"}, token=other_token,
        )
        self.assertIn(status, (403, 404), body)

        status, _headers, body = self.request("GET", "/api/mall/orders/mine", token=token)
        self.assertEqual(status, 200, body)
        canceled = next(row for row in body["items"] if row["id"] == unpaid_id)
        self.assertEqual(canceled["cancelReason"], "不想要了")
        self.assertTrue(canceled.get("canceledAt"))

    def test_mall_review_usage_heartbeat_and_product_layout(self):
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        store = body["stores"][0]
        product_name = "评价测试商品-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": product_name, "priceCents": 5000, "unit": "件",
            "category": "测试分类", "storeId": store["id"],
            "trackStock": True, "stockQuantity": 10, "stockAccountName": "评价测试号 A",
            "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        product_id = body["item"]["id"]
        username, token = self.make_user("mallreview")

        # 未完成订单不能评价
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": product_id, "quantity": 1, "contact": "wx-review",
        }, token=token)
        self.assertEqual(status, 200, body)
        order_id = body["id"]
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/review" % order_id,
            {"rating": 5, "content": "还没完成"}, token=token,
        )
        self.assertEqual(status, 409, body)

        # 完成订单后评价并回显到订单、商品统计
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % order_id, {}, token=token
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % order_id,
            {"action": "confirm_payment"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % order_id,
            {"action": "ship"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/receive" % order_id, {}, token=token
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "completed")

        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/review" % order_id,
            {"rating": 5, "content": "发货很快，服务很好"}, token=token,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["review"]["rating"], 5)
        self.assertEqual(body["item"]["review"]["content"], "发货很快，服务很好")
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/review" % order_id,
            {"rating": 4, "content": "重复评价"}, token=token,
        )
        self.assertEqual(status, 409, body)
        status, _headers, body = self.request(
            "GET", "/api/mall/orders/mine", token=token
        )
        self.assertEqual(status, 200, body)
        item = next(row for row in body["items"] if row["id"] == order_id)
        self.assertEqual(item["review"]["rating"], 5)
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        item = next(row for row in body["items"] if row["id"] == product_id)
        self.assertEqual(item["reviewCount"], 1)
        self.assertEqual(item["reviewAvg"], 5.0)

        # 使用时长心跳：匿名拒绝、范围校验、累计并在管理端可查
        status, _headers, _body = self.request(
            "POST", "/api/usage/heartbeat", {"seconds": 30}
        )
        self.assertEqual(status, 401)
        for seconds in (0, 301, "bad"):
            status, _headers, _body = self.request(
                "POST", "/api/usage/heartbeat", {"seconds": seconds}, token=token
            )
            self.assertEqual(status, 400, seconds)
        status, _headers, body = self.request(
            "POST", "/api/usage/heartbeat", {"seconds": 45}, token=token
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["usageSeconds"], 45)
        self.assertTrue(body["lastActiveAt"])
        status, _headers, body = self.request(
            "POST", "/api/usage/heartbeat", {"seconds": 30}, token=token
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["usageSeconds"], 75)
        status, _headers, body = self.request(
            "GET", "/api/admin/users?q=" + urllib.parse.quote(username), token=admin
        )
        self.assertEqual(status, 200, body)
        user_item = next(row for row in body["users"] if row["username"] == username)
        self.assertEqual(user_item["usageSeconds"], 75)
        self.assertTrue(user_item["lastActiveAt"])
        status, _headers, body = self.request("GET", "/api/admin/overview", token=admin)
        self.assertEqual(status, 200, body)
        self.assertGreaterEqual(body["totals"]["usageSeconds"], 75)

        # 商品排版：仅管理员可操作，确认顺序后商城立即生效
        names = []
        product_ids = []
        for _ in range(2):
            name = "排版测试商品-" + secrets.token_hex(4)
            status, _headers, body = self.request("POST", "/api/admin/mall-products", {
                "name": name, "priceCents": 1000, "unit": "件", "category": "排版测试",
                "storeId": store["id"], "active": True,
            }, token=admin)
            self.assertEqual(status, 200, body)
            names.append(name)
            product_ids.append(body["item"]["id"])
        first_id, second_id = product_ids
        status, _headers, _body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id]}, token=token,
        )
        self.assertEqual(status, 403)

        store_name = "排版店铺-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-stores", {
            "name": store_name, "grade": "recommended", "description": "排版测试",
            "sortOrder": 1, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        layout_store_id = body["item"]["id"]
        merchant_name = "layoutmerchant_" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/merchants", {
            "username": merchant_name, "password": "secret123", "storeId": layout_store_id,
        }, token=admin)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "merchant",
        })
        self.assertEqual(status, 200, body)
        merchant_token = body["token"]
        status, _headers, _body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id]}, token=merchant_token,
        )
        self.assertEqual(status, 403)

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id]}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["count"], 2)
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        self.assertEqual([row["id"] for row in body["items"][:2]], [second_id, first_id])

        # 展示数量：可限制前台只展示前 N 个商品，0 表示不限制。
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id], "displayLimit": 1}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["displayLimit"], 1)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["displayLimit"], 1)
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["displayLimit"], 1)
        self.assertEqual(len(body["items"]), 1)
        self.assertEqual(body["items"][0]["id"], second_id)
        # 首页只展示前 N 个，但点击店铺仍应返回该店全部已上架商品。
        layout_store = next(
            (row for row in body["stores"]
             if any(product["id"] == second_id for product in row["products"])),
            None,
        )
        self.assertIsNotNone(layout_store)
        store_product_ids = {product["id"] for product in layout_store["products"]}
        self.assertIn(second_id, store_product_ids)
        self.assertIn(first_id, store_product_ids)
        self.assertEqual(layout_store["productCount"], len(layout_store["products"]))
        # 下架商品不出现在首页或店铺详情中。
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("UPDATE mall_products SET active = 0 WHERE id = ?", (first_id,))
            conn.commit()
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        self.assertNotIn(first_id, [row["id"] for row in body["items"]])
        layout_store = next(
            (row for row in body["stores"]
             if any(product["id"] == second_id for product in row["products"])),
            None,
        )
        self.assertIsNotNone(layout_store)
        self.assertNotIn(first_id, {product["id"] for product in layout_store["products"]})
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id], "displayLimit": -1}, token=admin,
        )
        self.assertEqual(status, 400, body)
        # 恢复不限制，避免影响同一测试进程中的其它用例。
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-products/layout",
            {"order": [second_id, first_id], "displayLimit": 0}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["displayLimit"], 0)

    def test_high_value_order_limit_and_confirm_payment_stock_deduction(self):
        """20 元及以上订单同时只能有 1 笔未结束；确认收款前库存不变。"""
        admin = self.admin_login()
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        store = body["stores"][0]
        suffix = secrets.token_hex(4)
        high_name = "限单高价商品-" + suffix
        low_name = "限单低价商品-" + suffix
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": high_name, "priceCents": 2000, "unit": "件",
            "category": "限单测试", "storeId": store["id"],
            "trackStock": True, "stockQuantity": 5,
            "stockAccountName": "限单测试号-" + suffix, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        high_id = body["item"]["id"]
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": low_name, "priceCents": 1999, "unit": "件",
            "category": "限单测试", "storeId": store["id"],
            "trackStock": False, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        low_id = body["item"]["id"]

        _username, token = self.make_user("orderlimit")
        # 第一笔 20 元整订单（含 20 元）下单成功，但库存暂不变化。
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": high_id, "quantity": 1, "contact": "wx-limit-1",
        }, token=token)
        self.assertEqual(status, 200, body)
        first_id = body["id"]
        self.assertEqual(body["totalCents"], 2000)

        # 第二笔 20 元及以上订单被限制。
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": high_id, "quantity": 1, "contact": "wx-limit-2",
        }, token=token)
        self.assertEqual(status, 409, body)
        self.assertEqual(body.get("code"), "high_value_order_active")

        # 20 元以下订单不受限制。
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": low_id, "quantity": 1, "contact": "wx-limit-low",
        }, token=token)
        self.assertEqual(status, 200, body)

        # 用户点击“我已付款”和管理端查看都不扣库存。
        status, _headers, body = self.request(
            "POST", "/api/mall/orders/%d/payment-submitted" % first_id, {},
            token=token,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        high_item = next(row for row in body["items"] if row["id"] == high_id)
        self.assertEqual(high_item["stock"], 5)
        self.assertEqual(high_item["reservedUnits"], 0)

        # 管理端确认收款成功后才扣库存。
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % first_id,
            {"action": "confirm_payment"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "awaiting_ship")
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        high_item = next(row for row in body["items"] if row["id"] == high_id)
        self.assertEqual(high_item["stock"], 4)
        self.assertEqual(high_item["reservedUnits"], 1)

        # 订单尚未结束（等待发货）仍不能再下第二笔大额订单。
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": high_id, "quantity": 1, "contact": "wx-limit-3",
        }, token=token)
        self.assertEqual(status, 409, body)
        self.assertEqual(body.get("code"), "high_value_order_active")

        # 未发货前取消订单会回补库存；结束后可以再次下单。
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-orders/%d/action" % first_id,
            {"action": "cancel"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("GET", "/api/admin/mall-products", token=admin)
        high_item = next(row for row in body["items"] if row["id"] == high_id)
        self.assertEqual(high_item["stock"], 5)
        self.assertEqual(high_item["reservedUnits"], 0)
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": high_id, "quantity": 1, "contact": "wx-limit-4",
        }, token=token)
        self.assertEqual(status, 200, body)

    def test_admin_can_limit_ban_and_demote_store(self):
        admin = self.admin_login()
        store_a_name = "管控测试A-" + secrets.token_hex(4)
        store_b_name = "管控测试B-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-stores", {
            "name": store_a_name, "grade": "recommended", "description": "A",
            "sortOrder": 500, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        store_a = body["item"]["id"]
        status, _headers, body = self.request("POST", "/api/admin/mall-stores", {
            "name": store_b_name, "grade": "new", "description": "B",
            "sortOrder": 400, "active": True,
        }, token=admin)
        self.assertEqual(status, 200, body)
        store_b = body["item"]["id"]

        merchant_name = "modmerchant_" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/merchants", {
            "username": merchant_name, "password": "secret123", "storeId": store_a,
        }, token=admin)
        self.assertEqual(status, 200, body)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "merchant",
        })
        self.assertEqual(status, 200, body)
        merchant_token = body["token"]
        product_name = "管控测试商品-" + secrets.token_hex(4)
        status, _headers, body = self.request("POST", "/api/admin/mall-products", {
            "name": product_name, "priceCents": 3000, "unit": "件",
            "category": "测试分类", "active": True,
        }, token=merchant_token)
        self.assertEqual(status, 200, body)
        product_id = body["item"]["id"]
        _username, user_token = self.make_user("modstore")

        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertEqual(status, 200, body)
        store_ids = [row["id"] for row in body["stores"]]
        self.assertLess(store_ids.index(store_a), store_ids.index(store_b))
        self.assertTrue(any(row["id"] == product_id for row in body["items"]))

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "demote", "step": 200}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["recommendWeight"], -200)
        self.assertEqual(body["item"]["effectiveSortOrder"], 300)
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        store_ids = [row["id"] for row in body["stores"]]
        self.assertGreater(store_ids.index(store_a), store_ids.index(store_b))
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "reset_rank"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["recommendWeight"], 0)

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "limit", "reason": "测试限制下架"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "limited")
        self.assertEqual(body["item"]["statusReason"], "测试限制下架")
        self.assertFalse(body["item"]["catalogVisible"])
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertFalse(any(row["id"] == store_a for row in body["stores"]))
        self.assertFalse(any(row["id"] == product_id for row in body["items"]))
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": product_id, "quantity": 1, "contact": "wx-limit",
        }, token=user_token)
        self.assertEqual(status, 404, body)
        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "merchant",
        })
        self.assertEqual(status, 200, body)

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "restore"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "normal")
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertTrue(any(row["id"] == store_a for row in body["stores"]))

        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "ban", "reason": "测试封禁"}, token=admin,
        )
        self.assertEqual(status, 200, body)
        self.assertEqual(body["item"]["status"], "banned")
        status, _headers, body = self.request("POST", "/api/login", {
            "username": merchant_name, "password": "secret123", "portal": "merchant",
        })
        self.assertEqual(status, 403, body)
        status, _headers, body = self.request(
            "GET", "/api/admin/mall-products", token=merchant_token,
        )
        self.assertEqual(status, 403, body)
        status, _headers, body = self.request("GET", "/api/mall/catalog")
        self.assertFalse(any(row["id"] == product_id for row in body["items"]))
        status, _headers, body = self.request("POST", "/api/mall/orders", {
            "productId": product_id, "quantity": 1, "contact": "wx-ban",
        }, token=user_token)
        self.assertEqual(status, 404, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "demote"}, token=merchant_token,
        )
        self.assertEqual(status, 403, body)
        status, _headers, body = self.request(
            "POST", "/api/admin/mall-stores/%d/moderation" % store_a,
            {"action": "restore"}, token=admin,
        )
        self.assertEqual(status, 200, body)

    # ---------- CORS（安卓 WebView 跨域） ----------
    def test_keep_alive_reuses_connection_after_unread_post_body(self):
        """未读取请求体的接口不能让连接缓冲区污染下一个请求（认证提交 501 根因）。"""
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request(
                "POST", "/api/logout", body=b"{}",
                headers={"Content-Type": "application/json", "Accept": "application/json"},
            )
            first = conn.getresponse()
            first.read()
            self.assertEqual(first.status, 200)
            conn.request("GET", "/api/health", headers={"Accept": "application/json"})
            second = conn.getresponse()
            data = json.loads(second.read().decode("utf-8"))
            self.assertEqual(second.status, 200)
            self.assertTrue(data.get("ok"))
        finally:
            conn.close()

    def test_cors_preflight_and_headers(self):
        origin = "https://dadan.local"
        status, headers, _body = self.request(
            "OPTIONS", "/api/data",
            extra_headers={
                "Origin": origin,
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), origin)
        self.assertIn("PUT", headers.get("Access-Control-Allow-Methods", ""))
        self.assertIn("Authorization", headers.get("Access-Control-Allow-Headers", ""))
        status, headers, _body = self.request("GET", "/api/health", extra_headers={"Origin": origin})
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), origin)
        status, headers, _body = self.request("GET", "/api/health", extra_headers={"Origin": "https://evil.example"})
        self.assertEqual(status, 200)
        self.assertIsNone(headers.get("Access-Control-Allow-Origin"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
