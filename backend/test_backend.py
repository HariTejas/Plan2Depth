from io import BytesIO

import httpx
import pymupdf
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from backend import gemini
from backend.main import API
from backend.models import Extraction

CLIENT = TestClient(API)


def extracted_plan():
    return {
        "supported": True,
        "reason": "",
        "plan": {
            "rooms": [{"id": "room", "name": "Living", "type": "living",
                       "boundary": [[0, 0], [1, 0], [1, 1], [0, 1]], "width": None, "depth": None}],
            "walls": [{"id": "wall", "a": [0, 0], "b": [1, 0], "kind": "exterior", "thickness": None}],
            "openings": [],
            "buildingWidth": None,
            "buildingDepth": None,
            "wallHeight": {"value": 9, "unit": "ft", "source": "extracted"},
            "warnings": [],
        },
    }


def png_upload():
    data = BytesIO()
    Image.new("RGB", (50, 40), (221, 224, 215)).save(data, format="PNG")
    return {"file": ("plan.png", data.getvalue(), "image/png")}


def test_validation_accepts_typed_data_and_rejects_invalid_measurements_and_ids():
    raw = extracted_plan()
    assert Extraction.model_validate(raw).plan.wallHeight.unit == "ft"
    raw["plan"]["wallHeight"]["value"] = "9"
    with pytest.raises(ValidationError):
        Extraction.model_validate(raw)
    raw = extracted_plan()
    raw["plan"]["walls"][0]["id"] = "room"
    with pytest.raises(ValidationError, match="unique"):
        Extraction.model_validate(raw)


def test_unsupported_and_uncertain_data_are_explicit():
    assert not Extraction.model_validate({"supported": False, "reason": "Curved walls", "plan": None}).supported
    raw = extracted_plan()
    raw["plan"]["openings"].append({"id": "door", "wallId": "missing", "kind": "door",
                                   "start": .2, "end": .3, "height": None, "sill": None})
    assert "missing walls" in Extraction.model_validate(raw).plan.warnings[0]
    with pytest.raises(ValidationError):
        Extraction.model_validate({"supported": True, "reason": "", "plan": None})


def test_preview_renders_images_and_selected_pdf_pages():
    result = CLIENT.post("/api/preview", files=png_upload())
    assert result.status_code == 200
    assert result.json()["width"] == 50
    with pymupdf.open() as doc:
        doc.new_page(width=600, height=400)
        doc.new_page(width=300, height=600)
        pdf = doc.tobytes()
    files = {"file": ("plan.pdf", pdf, "application/pdf")}
    result = CLIENT.post("/api/preview", files=files, data={"page": 2})
    assert result.status_code == 200
    assert (result.json()["pages"], result.json()["width"], result.json()["height"]) == (2, 900, 1800)
    assert CLIENT.post("/api/preview", files=files, data={"page": 3}).status_code == 422


def test_upload_rejects_mismatched_content_and_oversize(monkeypatch):
    files = {"file": ("plan.jpeg", b"plain text", "image/jpeg")}
    assert CLIENT.post("/api/preview", files=files).status_code == 422
    monkeypatch.setattr("backend.main.MAX_UPLOAD", 10)
    assert CLIENT.post("/api/preview", files=png_upload()).status_code == 413


def test_mocked_gemini_retries_validates_and_caches(monkeypatch, tmp_path):
    monkeypatch.setattr(gemini, "CACHE_DIRECTORY", tmp_path)
    monkeypatch.setenv("GEMINI_API_KEY", "mock-only")
    monkeypatch.setenv("AI_MAX_RETRIES", "1")
    gemini.cache.clear()
    attempts = []

    def handler(request):
        import json
        payload = json.loads(request.content)
        attempts.append(request.url)
        assert request.headers["x-goog-api-key"] == "mock-only"
        assert payload["contents"][0]["parts"][1]["inlineData"]["mimeType"] == "image/png"
        assert "responseJsonSchema" in payload["generationConfig"]
        if len(attempts) == 1:
            return httpx.Response(429)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(extracted_plan())}]}}]})

    client_type = httpx.AsyncClient
    monkeypatch.setattr(gemini.httpx, "AsyncClient", lambda **kwargs: client_type(transport=httpx.MockTransport(handler), **kwargs))
    with TestClient(API) as client:
        for reused in [False, True]:
            response = client.post("/api/extract", files=png_upload())
            assert response.status_code == 200
            assert response.json()["plan"]["wallHeight"]["value"] == 9
            assert response.json()["reused"] is reused
    gemini.cache.clear()
    monkeypatch.delenv("GEMINI_API_KEY")
    with TestClient(API) as client:
        assert client.post("/api/preview", files=png_upload()).json()["savedAnalysis"] is True
        response = client.post("/api/extract", files=png_upload())
        assert response.status_code == 200
        assert response.json()["reused"] is True
    assert len(attempts) == 2
    gemini.cache.clear()


def test_missing_key_has_an_actionable_error(monkeypatch, tmp_path):
    monkeypatch.setattr(gemini, "CACHE_DIRECTORY", tmp_path)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    response = CLIENT.post("/api/extract", files=png_upload())
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]
