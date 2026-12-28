# Plan2Depth architecture

## Extraction and validation

FastAPI accepts an uploaded PDF or image. It validates the format and byte count, bounds image pixels and PDF pages, and renders the requested page into an RGB PNG. Gemini receives that image and a prompt with a simplified output schema. Pydantic validates the response against the full constraints, including coordinate ranges, IDs, units, measurement provenance, and supported-layout status. Invalid results, timeouts, and temporary provider errors use bounded retries. Successful results are stored as atomically written JSON by model and rendered page digest, with a small in-memory cache for recent results. Concurrent identical requests share one extraction task.

The browser validates the result again and offers plan review before generation. Review reports duplicate or zero-length walls, invalid polygons, omitted measurements, misplaced openings, opening overlaps, and approximate room overlap. The 2D editor preserves the source drawing while projecting adjustable room polygons, centerlines, and opening intervals over it.

## Coordinates and calibration

Image space uses normalized `[u, v]` coordinates from the top-left of the rendered page. World space uses metres and a Y-up frame. For rendered aspect ratio `a = width / height` and calibrated image width `S` in metres:

```text
x = (u - 0.5) × S
z = (v - 0.5) × S / a
```

For a selected image-space segment with actual length `L`, the image width is `S = L / hypot(Δu, Δv / a)`. A reliable horizontal or vertical plan dimension can suggest `S` by dividing by its traced image span. Project scale is explicit and can be recalibrated. Recorded dimensions remain separate from dimensions measured from the resulting mesh. Wall height resolves in order from a manual override to an explicit legible interior height to 2.7432 m.

## Building meshes

Walls follow centerlines, with thickness applied perpendicular to each segment. Near-identical segments and overlapping collinear segments of the same kind share a physical wall. Opening intervals are remapped to the surviving line, including when the source line is reversed. Each wall is split at opening boundaries. In any horizontal section, the renderer subtracts the union of opening height intervals and emits solid boxes for the remaining material. The same intervals generate frames, glass, and collision barriers. Long wall surfaces are split where adjacent room polygons change so the two wall faces can carry independent room finishes. Room polygons become triangulated floor surfaces with shallow extruded slabs.

The dollhouse cuts selected wall heights for visibility. Top view flattens walls and orients the orbit camera directly above the plan. Full-height geometry is generated for orbit, walkthrough, and GLB regardless of the current view.

## Walkthrough and furniture

A spawn search samples valid room interiors and rejects points within walls or furniture. Keyboard movement uses camera-relative vectors and velocity smoothing, with a capped frame step. Each axis is checked against the remaining solid wall sections around the avatar and rotated furniture footprints. The fixed camera height is 1.65 m. A mouse lock is available where supported, with drag-to-look as a fallback.

Each original furniture model is a list of local boxes and cylinders with material colours and nominal dimensions. A placed object stores a world-space X/Z position, yaw, and uniform scale. Floor placement uses the projected click or drop point. Transform handles update the object and commit the completed transformation into project history. Furniture warnings sample its rotated footprint against room boundaries and walls.

## Project storage and exports

Versioned, validated JSON configurations live in LocalStorage with an index for reopening projects. An initial snapshot supports reset. Original uploads and rendered previews live in IndexedDB keyed by source ID. JSON exports contain editable geometry, calibration, finishes, lighting, and furniture placements. JSON import creates a separate local project. Undo and redo keep a bounded in-memory history. Restoring a project starts from its saved interpretation without contacting Gemini.

For GLB the application mounts a full-height export group using the same Building component. The exporter traverses only that group. Material textures are created from a seeded canvas function and embedded in the GLB. PNG comes from the active WebGL canvas.
