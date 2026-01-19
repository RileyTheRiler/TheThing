import unittest
import os
import secrets
from server import app

class TestServerSecurity(unittest.TestCase):
    def setUp(self):
        app.testing = True
        self.client = app.test_client()

    def test_cors_restriction(self):
        """Test that CORS headers are not present for unauthorized origins."""
        # Unset debug mode if set, to test production behavior
        if 'FLASK_DEBUG' in os.environ:
             del os.environ['FLASK_DEBUG']

        response = self.client.post(
            '/api/command',
            json={'command': 'HELP'},
            headers={'Origin': 'http://evil-site.com'}
        )
        self.assertNotIn('Access-Control-Allow-Origin', response.headers)

    def test_cors_allowed_origin(self):
        """Test that CORS headers are present for allowed origins."""
        # Assuming 127.0.0.1:5000 is in the default allowed list
        response = self.client.post(
            '/api/command',
            json={'command': 'HELP'},
            headers={'Origin': 'http://127.0.0.1:5000'}
        )
        self.assertIn('Access-Control-Allow-Origin', response.headers)
        self.assertEqual(response.headers['Access-Control-Allow-Origin'], 'http://127.0.0.1:5000')

    def test_security_headers_missing_but_cors_secure(self):
        """
        Verify that even if we don't have full security headers (CSP etc),
        at least CORS is not wildcarded in production.
        """
        response = self.client.post(
            '/api/command',
            json={'command': 'HELP'},
            headers={'Origin': 'http://random-origin.com'}
        )
        # If this header exists, it must NOT be *
        if 'Access-Control-Allow-Origin' in response.headers:
             self.assertNotEqual(response.headers['Access-Control-Allow-Origin'], '*')

if __name__ == '__main__':
    unittest.main()
