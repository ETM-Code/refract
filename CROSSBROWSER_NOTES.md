# Cross-Browser Refraction Notes

The kit now uses separate refraction paths by engine:

- Chromium-family browsers keep the native fast path: each `Glass` owns its SVG displacement filter and applies it through `backdrop-filter: url(#...)`. No shared CSS `filter` is placed on an ancestor of these elements.
- Safari, Firefox, iOS WebKit, and other non-Chromium engines use a shared regular-filter fallback. `RefractionProvider` renders one fixed, viewport-clipped clone of the registered `RefractionTarget`, applies a single `filter: url(#shared-id)` to that clone layer, and clips the layer to the union of visible lens rectangles through an SVG `clipPath`.
- Each non-Chromium `Glass` registers its element, displacement map, radius, scale, chroma, blur, and specular settings with the provider. The shared SVG filter places each lens map into user-space filter coordinates with `feImage x/y/width/height`, so the one filtered layer can produce separate lens windows without cloning the full target per glass.
- The shared filter ID is versioned with the same fresh-ID pattern as the local `Glass` filters. Layout, lens definition, and target updates rename the shared filter so WebKit does not reuse a stale cached filter result.
- The demo wraps the photo collage backdrop with `RefractionTarget`, so dragged and scrolled panels can refract the same backdrop in both Chromium and non-Chromium engines.

Feature detection deliberately gates the native `backdrop-filter: url(#...)` path to Chromium-family engines. `CSS.supports("backdrop-filter", "url(#x)")` is not used because Safari and Firefox can parse the value while still failing to apply SVG filter references to backdrop sampling.

Alignment behavior:

- The shared layer is sized to the target's visible viewport intersection, not the full off-screen scene.
- A single provider-level measurement loop updates on scroll, resize, pointer movement, transitions, and animations. It idles after several unchanged animation frames instead of running one perpetual rAF per glass.
- The automatic Safari/Firefox path no longer renders `.gk-glass__sample` target clones. The `sample` prop still works as a manual escape hatch and still uses the local regular `filter: url(#...)` path supplied by the caller.
