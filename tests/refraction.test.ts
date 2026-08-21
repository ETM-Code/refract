import { describe, expect, test } from "bun:test";
import {
  buildFilterDefinitionKey,
  computeSharedLayerGeometry,
  computeSharedLayerLensGeometry,
  computeSampleGeometry,
  getSvgBackdropFilterSupport,
} from "../src/glass-kit/refraction";

describe("refraction helpers", () => {
  test("computeSampleGeometry aligns a target clone under the glass", () => {
    const geometry = computeSampleGeometry(
      { left: 160, top: 90, width: 220, height: 120 },
      { left: 40, top: 25, width: 900, height: 700 },
    );

    expect(geometry).toEqual({
      width: 900,
      height: 700,
      offsetX: 120,
      offsetY: 65,
    });
  });

  test("computeSharedLayerGeometry clips the target to the viewport", () => {
    const geometry = computeSharedLayerGeometry(
      { left: -40, top: 25, width: 900, height: 700 },
      { width: 800, height: 600 },
    );

    expect(geometry).toEqual({
      left: 0,
      top: 25,
      width: 800,
      height: 575,
      targetOffsetX: -40,
      targetOffsetY: 0,
      targetWidth: 900,
      targetHeight: 700,
    });
  });

  test("computeSharedLayerLensGeometry keeps filter and clip coordinates separate", () => {
    const layer = computeSharedLayerGeometry(
      { left: 0, top: 0, width: 800, height: 600 },
      { width: 800, height: 600 },
    );

    expect(layer).not.toBeNull();
    expect(
      computeSharedLayerLensGeometry(
        { left: -20, top: 100, width: 160, height: 90 },
        layer!,
        24,
      ),
    ).toEqual({
      x: -20,
      y: 100,
      width: 160,
      height: 90,
      clipX: 0,
      clipY: 100,
      clipWidth: 140,
      clipHeight: 90,
      radius: 24,
    });
  });

  test("buildFilterDefinitionKey changes when SVG filter inputs change", () => {
    const base = buildFilterDefinitionKey({
      mapUrl: "data:image/png;base64,a",
      colorMatrix: "1 0 0 0 0",
      displacementScale: 0.11,
      chromaAmount: 0.65,
      blurAmount: 0,
      specularStrength: 1.25,
    });

    expect(
      buildFilterDefinitionKey({
        mapUrl: "data:image/png;base64,b",
        colorMatrix: "1 0 0 0 0",
        displacementScale: 0.11,
        chromaAmount: 0.65,
        blurAmount: 0,
        specularStrength: 1.25,
      }),
    ).not.toBe(base);

    expect(
      buildFilterDefinitionKey({
        mapUrl: "data:image/png;base64,a",
        colorMatrix: "1 0 0 0 0",
        displacementScale: 0.11,
        chromaAmount: 0,
        blurAmount: 0,
        specularStrength: 1.25,
      }),
    ).not.toBe(base);
  });

  test("getSvgBackdropFilterSupport only enables the fast path for Chromium engines", () => {
    expect(
      getSvgBackdropFilterSupport({
        userAgent: "Mozilla/5.0 AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
      }),
    ).toBe(false);

    expect(
      getSvgBackdropFilterSupport({
        userAgent: "Mozilla/5.0 Gecko/20100101 Firefox/127.0",
      }),
    ).toBe(false);

    expect(
      getSvgBackdropFilterSupport({
        userAgent: "Mozilla/5.0 AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
      }),
    ).toBe(true);
  });
});
