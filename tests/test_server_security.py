import os
import sys
import unittest
import pytest

# Ensure src is in path so server can import its dependencies
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src')))

try:
    from server import app
except ImportError:
    # If server import fails (e.g. dependencies missing in environment), skip
    app = None

@pytest.mark.skipif(app is None, reason="Server application could not be imported")
class TestServerSecurity(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.allowed_origin = "http://127.0.0.1:5000"
        self.blocked_origin = "http://evil.com"

    def test_cors_headers_allowed_origin(self):
        """Test that requests from allowed origins get the correct CORS headers."""
        response = self.client.get('/', headers={'Origin': self.allowed_origin})
        self.assertEqual(response.headers.get('Access-Control-Allow-Origin'), self.allowed_origin)

    def test_cors_headers_blocked_origin(self):
        """Test that requests from blocked origins do NOT get CORS headers."""
        response = self.client.get('/', headers={'Origin': self.blocked_origin})
        self.assertIsNone(response.headers.get('Access-Control-Allow-Origin'),
                         "Should not return Access-Control-Allow-Origin for blocked origin")

    def test_cors_wildcard_not_present(self):
        """Ensure strict CORS is enabled (no wildcard '*')."""
        response = self.client.get('/', headers={'Origin': self.blocked_origin})
        allow_origin = response.headers.get('Access-Control-Allow-Origin')
        self.assertNotEqual(allow_origin, "*", "Wildcard CORS origin should not be used")

if __name__ == '__main__':
    unittest.main()
