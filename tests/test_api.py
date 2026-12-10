"""API endpoint tests for the Flask backend."""

import pytest

from backend.app import create_app


@pytest.fixture
def client():
    """Create a Flask test client."""
    app = create_app({"TESTING": True})
    return app.test_client()


def test_health_endpoint(client):
    """Verify GET /api/health returns 200 OK with expected status payload."""
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.get_json() == {
        "status": "ok",
        "service": "dns-lookup-analyzer",
    }


@pytest.mark.skip(reason="POST /api/lookup is not implemented yet.")
def test_lookup_endpoint_placeholder(client):
    """Placeholder test for POST /api/lookup."""
    pass
