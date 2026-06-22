from __future__ import annotations

import base64
import json
import os
from unittest.mock import MagicMock, patch
from urllib.parse import urlparse

import pytest

from engine.routes import (
    handle_github_login,
    handle_github_callback,
    handle_github_logout,
)


class TestGithubOAuth:
    @patch.dict(os.environ, {}, clear=True)
    def test_github_login_missing_client_id(self):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        mock_control_plane.get_secrets.return_value = {"items": {}}

        handle_github_login(mock_handler, mock_control_plane)

        mock_handler.send_error.assert_called_once_with(
            500, "GITHUB_CLIENT_ID is not configured in environment or secrets."
        )

    @patch.dict(os.environ, {"GITHUB_CLIENT_ID": "mock-client-id"})
    def test_github_login_success(self):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()

        handle_github_login(mock_handler, mock_control_plane)

        # Should send a 302 Redirect
        mock_handler.send_response.assert_called_once_with(302)
        
        # Check that headers were sent
        headers = {}
        for call in mock_handler.send_header.call_args_list:
            headers[call[0][0]] = call[0][1]
            
        assert "Location" in headers
        assert "Set-Cookie" in headers
        
        parsed_url = urlparse(headers["Location"])
        assert parsed_url.netloc == "github.com"
        assert parsed_url.path == "/login/oauth/authorize"
        assert "client_id=mock-client-id" in parsed_url.query
        assert "scope=read%3Auser+user%3Aemail" in parsed_url.query
        assert "state=" in parsed_url.query
        
        assert "github_oauth_state=" in headers["Set-Cookie"]
        assert "HttpOnly" in headers["Set-Cookie"]
        mock_handler.end_headers.assert_called_once()

    def test_github_logout(self):
        mock_handler = MagicMock()

        handle_github_logout(mock_handler)

        mock_handler.send_response.assert_called_once_with(302)
        
        headers = {}
        for call in mock_handler.send_header.call_args_list:
            headers[call[0][0]] = call[0][1]
            
        assert headers["Location"] == "/"
        assert "github_user=" in headers["Set-Cookie"]
        assert "Max-Age=0" in headers["Set-Cookie"]

    def test_github_callback_csrf_fail(self):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        
        # Scenario: State cookie is missing or mismatch
        mock_handler.headers = {"Cookie": "github_oauth_state=expected-state-value"}
        parsed_url = urlparse("http://localhost:8080/auth/github/callback?code=123&state=mismatched-state")
        
        handle_github_callback(mock_handler, mock_control_plane, parsed_url)
        
        mock_handler.send_error.assert_called_once_with(
            400, "CSRF verification failed: State mismatch or expired. Please try logging in again."
        )

    @patch.dict(os.environ, {
        "GITHUB_CLIENT_ID": "mock-client-id",
        "GITHUB_CLIENT_SECRET": "mock-client-secret"
    })
    @patch("engine.routes.urllib.request.urlopen")
    def test_github_callback_success(self, mock_urlopen):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        
        # 1. Mock github token exchange response
        mock_token_resp = MagicMock()
        mock_token_resp.__enter__.return_value = mock_token_resp
        mock_token_resp.read.return_value = json.dumps({
            "access_token": "mock-access-token"
        }).encode("utf-8")
        
        # 2. Mock github user API response
        mock_user_resp = MagicMock()
        mock_user_resp.__enter__.return_value = mock_user_resp
        mock_user_resp.read.return_value = json.dumps({
            "login": "octocat",
            "name": "The Octocat",
            "avatar_url": "https://github.com/images/error/octocat_happy.gif"
        }).encode("utf-8")
        
        mock_urlopen.side_effect = [mock_token_resp, mock_user_resp]
        
        # Setup request/cookie headers
        mock_handler.headers = {"Cookie": "github_oauth_state=valid-state-value"}
        parsed_url = urlparse("http://localhost:8080/auth/github/callback?code=authcode123&state=valid-state-value")
        
        handle_github_callback(mock_handler, mock_control_plane, parsed_url)
        
        # Verify redirects and set-cookie
        mock_handler.send_response.assert_called_once_with(302)
        
        headers = {}
        for call in mock_handler.send_header.call_args_list:
            headers.setdefault(call[0][0], []).append(call[0][1])
            
        assert headers["Location"][0] == "/"
        
        # Check Set-Cookie headers
        set_cookies = headers["Set-Cookie"]
        # One to delete oauth state state, one to set user profile
        assert any("github_oauth_state=; Path=/; HttpOnly; Max-Age=0" in c for c in set_cookies)
        
        user_cookie = [c for c in set_cookies if "github_user=" in c][0]
        cookie_val = user_cookie.split("github_user=")[1].split(";")[0]
        
        decoded_user = json.loads(base64.b64decode(cookie_val).decode("utf-8"))
        assert decoded_user["login"] == "octocat"
        assert decoded_user["name"] == "The Octocat"
        assert decoded_user["avatar"] == "https://github.com/images/error/octocat_happy.gif"
