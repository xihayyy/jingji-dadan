#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""鲸记·打单 账号同步服务端到端测试（临时目录 + 真实进程）。"""
import http.client
import base64
import json
import os
import secrets
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVER = os.path.join(ROOT, "server", "server.py")


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.www = os.path.join(cls.tmp.name, "www")
        os.makedirs(cls.www)
        with open(os.path.join(cls.www, "index.html"), "w", encoding="utf-8") as handle:
            handle.write("<!doctype html><title>鲸记·打单</title><h1>鲸记·打单</h1>")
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
        cls.db_path = os.path.join(cls.tmp.name, "ledger.db")
        cls.admin_username = "admin_test"
        cls.admin_password = "admin-secret-123"
        with open(os.path.join(cls.tmp.name, "admin_setup.txt"), "w", encoding="utf-8") as handle:
            json.dump({
                "username": cls.admin_username,
                "password": cls.admin_password,
            }, handle)
        cls.port = free_port()
        env = dict(os.environ)
        env.update({
            "DATA_DIR": cls.tmp.name,
            "WWW_DIR": cls.www,
            "DB_PATH": cls.db_path,
            "HOST": "127.0.0.1",
            "PORT": str(cls.port),
        })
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
        self.assertEqual(body.get("guestTrialDays"), 3)
        badges = {item["key"]: item for item in body.get("badges", [])}
        self.assertIn("user", badges)
        self.assertEqual(badges["user"].get("minScore"), 0)
        status, _headers, body = self.request("GET", "/api/version")
        self.assertEqual(status, 200, body)
        self.assertTrue(body.get("ok"))

    def test_binary_uploads_are_restored(self):
        status, headers, body = self.request("GET", "/icon-192.png")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "image/png")
        self.assertEqual(body, self.binary_payload)
        status, _headers, body = self.request("GET", "/downloads/test-release.apk")
        self.assertEqual(status, 200)
        self.assertEqual(body, self.binary_payload)

    def test_static_index_and_headers(self):
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("鲸记·打单", body.decode("utf-8"))
        self.assertEqual(headers.get("Content-Type"), "text/html; charset=utf-8")
        self.assertEqual(headers.get("Cache-Control"), "no-cache")
        status, headers, _body = self.request("HEAD", "/")
        self.assertEqual(status, 200)
        self.assertTrue(int(headers.get("Content-Length", "0")) > 0)

    def test_static_blocks_private_files(self):
        for path in ("/server.py", "/ledger.db", "/../server.py", "/%2e%2e/server.py", "/missing.js"):
            status, _headers, _body = self.request("GET", path)
            self.assertEqual(status, 404, path)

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
        _username, token = self.make_user("Sync")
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
        _name_a, token_a = self.make_user("Isola")
        _name_b, token_b = self.make_user("Isolb")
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

    def test_save_requires_token(self):
        status, _headers, _body = self.request("PUT", "/api/data", {
            "data": {"users": [], "coupons": [], "prices": [], "records": []}
        })
        self.assertEqual(status, 401)

    # ---------- 数据压缩与个人资料 ----------
    def test_saved_data_is_compressed_and_returns_original(self):
        _username, token = self.make_user("Zip")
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
        self.assertEqual(body["items"][0]["status"], "pending")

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

    def test_admin_mall_endpoints_require_admin(self):
        for path in ("/api/admin/mall-applications", "/api/admin/mall-orders"):
            status, _headers, _body = self.request("GET", path)
            self.assertIn(status, (401, 403), path)
            _name, token = self.make_user("mallperm")
            status, _headers, _body = self.request("GET", path, token=token)
            self.assertEqual(status, 403, path)

    # ---------- 管理员 ----------
    def admin_login(self):
        status, _headers, body = self.request("POST", "/api/login", {
            "username": self.admin_username,
            "password": self.admin_password,
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body.get("role"), "admin")
        return body["token"]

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
        username, user_token = self.make_user("Manage")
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
        admin_id = next(u["id"] for u in body["users"] if u["username"] == self.admin_username)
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
        self.assertEqual(body["guestTrialDays"], 3)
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
        if body["mailConfigured"]:
            self.assertEqual(body["emailCounts"].get("queued"), 1)
        else:
            self.assertEqual(body["emailCounts"].get("unconfigured"), 1)

        status, _headers, body = self.request("GET", "/api/messages", token=user_token)
        self.assertEqual(status, 200, body)
        message = next((item for item in body["items"] if item["title"] == "测试福利"), None)
        self.assertIsNotNone(message)
        self.assertEqual(message["kind"], "welfare")
        self.assertEqual(message["vipDays"], 7)
        self.assertIn(message["emailStatus"], ("unconfigured", "queued", "sent"))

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
        self.assertEqual(logged["emailTo"], email)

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

    # ---------- CORS（安卓 WebView 跨域） ----------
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
