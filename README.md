# Plan2Depth

Plan2Depth is a local web studio for turning a single-floor residential drawing into an editable 3D model. A reviewer can correct the interpretation, calibrate its scale, and test finishes, lighting, and furniture.

## Features

- Preview PDF, PNG, and JPEG uploads, select a PDF page, and zoom or pan the drawing.
- Extract room polygons, walls, opening positions, and measurement provenance with Gemini. Review and correct the geometry before opening the studio.
- Calibrate against two points. Manually override ceiling height or use the recorded value. The fallback is precisely **9 ft (2.7432 m)**.
- Generate walls, floors, door and window cutouts, frames, and glass. Switch between dollhouse, orbit, top view, and a first-person walkthrough.
- Change room wall colours, override a wall finish, apply five procedural floor materials, and adjust day, night, and room lighting.
- Place and transform 12 original procedural furniture models. Undo or redo edits, save and reopen locally, and export JSON, GLB, or PNG.
- Open the bundled 2BHK demo immediately without a backend or API key.

## Stack and structure

React, TypeScript, Vite, Three.js, React Three Fiber, Drei, Zod, and modular CSS on the frontend. FastAPI, Pydantic, PyMuPDF, Pillow, and HTTPX on the backend.

| Path | Role |
| --- | --- |
| `src/domain/` | Project schema, measurements, validation, demo, furniture catalog, browser storage |
| `src/scene/` | Scene generation, procedural materials, camera navigation, collision, export |
| `src/ui/` | Home, upload, review, studio, and inspector |
| `public/courtyard-plan.svg` | Original bundled demo drawing |
| `backend/` | Upload limits, rendering, Gemini adapter, server validation, tests |
| `e2e/` | Chromium workflow tests |

```mermaid
flowchart LR
    File[PDF or image] --> API[FastAPI upload]
    API --> Page[Validated PNG page]
    Page --> Browser[Plan preview]
    Page --> Gemini[Gemini interpretation]
    Gemini --> Schema[Pydantic schema and success cache]
    Schema --> Review[Geometry review and calibration]
    Demo[Bundled demo plan] --> Studio[React and Three.js studio]
    Review --> Studio
    Studio --> Local[LocalStorage and IndexedDB]
    Studio --> Export[JSON, GLB and PNG]
```

## Windows setup

Use Node.js 22.12+ and Python 3.12+. Run from the project root in PowerShell.

```powershell
npm ci
python -m venv .venv
& .venv/Scripts/python.exe -m pip install -r backend/requirements.txt
```

In one terminal start the backend.

```powershell
& .venv/Scripts/python.exe -m uvicorn backend.main:API --host 127.0.0.1 --port 8000
```

In a second terminal start the frontend.

```powershell
npm run dev
```

Open [the local studio](http://127.0.0.1:5173). Vite proxies `/api` to port 8000. The backend exposes [health](http://127.0.0.1:8000/api/health) and [OpenAPI documentation](http://127.0.0.1:8000/docs).

On macOS or Linux, use `.venv/bin/python` in place of `.venv/Scripts/python.exe`. A production frontend build is available via `npm run build`. The preview server supports the same local proxy. For a separate deployment, set `VITE_API_BASE` at build time and allow the frontend origin with `CORS_ORIGINS`.

## Gemini configuration

1. Create a key in [Google AI Studio](https://aistudio.google.com/api-keys).
2. Run `Copy-Item .env.example .env` in PowerShell, then add the key as `GEMINI_API_KEY` in the project-root `.env`.
3. Set `GEMINI_MODEL` to an image-capable model available to your project. The example uses `gemini-3.6-flash`. [Google model documentation](https://aistudio.google.com/docs/models/gemini-3.6-flash)
4. Restart FastAPI, upload a plan, and select **Analyze floor plan**.

The selected page is rasterized and sent to Gemini for extraction. The key stays in the backend. Successful analyses are automatically saved in the local `.analysis-cache/` directory by rendered page and model. Uploading the same rendered page again shows **Use saved analysis**, which works across backend restarts and without a Gemini key. Failed analyses are eligible for retry. Open a project from **Recent projects** to continue with its saved geometry and edits. `AI_TIMEOUT_SECONDS` applies to each request attempt. `AI_MAX_RETRIES` controls retries after the first attempt. `MAX_UPLOAD_SIZE_MB` defaults to 20.

## Demo and editor

Select **Try demo**. Edit a room from the room list or select its floor in 3D. To furnish it, select an item in the Furniture tab and click a floor, or drag an item onto the viewport. Use the transform handles or the Object inspector to move and rotate, and the size slider to resize. During a walkthrough, use **W/A/S/D** to move, click to capture the mouse or hold and drag to look, and press **Esc** to leave. The demo uses the same project schema, renderer, tools, storage, and exporters as an uploaded drawing. **Reset demo** restores the bundled state.

## Tests

```powershell
npm test
npm run build
& .venv/Scripts/python.exe -m pytest -q backend
```

Start FastAPI before browser tests. Playwright starts Vite if needed. Install its Chromium binary, or use an existing Edge installation on Windows.

```powershell
npx playwright install chromium
npm run test:e2e
```

```powershell
$env:ARCHITWIN_BROWSER_CHANNEL = 'msedge'
npm run test:e2e
```

The backend tests use HTTPX mock transport for Gemini and exercise real image and PDF rendering. The browser upload test uses the real preview endpoint and mocks extraction success and failure. These tests do not require live API credentials.

## Limitations and asset provenance

- The extraction workflow supports one residential storey per page and straight walls. Review Gemini output for spatial accuracy. Multi-storey, curved, highly annotated, or low-resolution plans may be rejected or need corrections.
- Wall centerlines, room polygons, and openings are editable. Room dimension notes display separately from computed footprint dimensions. Changing a footprint requires editing its vertices or calibrating the whole plan.
- Collision uses approximate wall and furniture bounds and a fixed eye height. Placement warnings check walls and room boundaries. Finishes and lighting are illustrative.
- The original upload and its rendered preview stay in browser IndexedDB. Project JSON carries geometry and editor settings. On another device it opens with a generated plan overlay unless the browser also has the original source.
- GLB contains full-height building meshes, embedded floor textures, furniture, materials, and transforms. Editor controls, cameras, viewport lights, and grid are excluded. PNG captures the current 3D canvas.
- The 12 furniture models, procedural flooring, and demo plan were made for this project. They use original source and procedural geometry and do not bundle external asset packs.

See [ARCHITECTURE.md](ARCHITECTURE.md) for implementation details.
