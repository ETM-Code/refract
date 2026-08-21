export const REFRACTION_TARGET_ATTRIBUTE = "data-refraction-target";

export type RectLike = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SampleGeometry = {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
};

export type ViewportSize = {
  width: number;
  height: number;
};

export type SharedLayerGeometry = RectLike & {
  targetOffsetX: number;
  targetOffsetY: number;
  targetWidth: number;
  targetHeight: number;
};

export type SharedLayerLensGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  clipX: number;
  clipY: number;
  clipWidth: number;
  clipHeight: number;
  radius: number;
};

export type FilterDefinitionParts = {
  mapUrl: string;
  colorMatrix: string;
  displacementScale: number;
  chromaAmount: number;
  blurAmount: number;
  specularStrength: number;
};

type BrowserProbe = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: {
    brands?: Array<{ brand: string; version?: string }>;
  };
};

export function computeSampleGeometry(
  glassRect: RectLike,
  targetRect: RectLike,
): SampleGeometry {
  return {
    width: targetRect.width,
    height: targetRect.height,
    offsetX: glassRect.left - targetRect.left,
    offsetY: glassRect.top - targetRect.top,
  };
}

export function computeSharedLayerGeometry(
  targetRect: RectLike,
  viewport: ViewportSize,
): SharedLayerGeometry | null {
  const left = Math.max(0, targetRect.left);
  const top = Math.max(0, targetRect.top);
  const right = Math.min(viewport.width, targetRect.left + targetRect.width);
  const bottom = Math.min(viewport.height, targetRect.top + targetRect.height);
  const width = right - left;
  const height = bottom - top;

  if (width <= 0 || height <= 0) return null;

  return {
    left,
    top,
    width,
    height,
    targetOffsetX: targetRect.left - left,
    targetOffsetY: targetRect.top - top,
    targetWidth: targetRect.width,
    targetHeight: targetRect.height,
  };
}

export function computeSharedLayerLensGeometry(
  glassRect: RectLike,
  layer: SharedLayerGeometry,
  radius: number,
): SharedLayerLensGeometry | null {
  const x = glassRect.left - layer.left;
  const y = glassRect.top - layer.top;
  const right = x + glassRect.width;
  const bottom = y + glassRect.height;
  const clipX = Math.max(0, x);
  const clipY = Math.max(0, y);
  const clipRight = Math.min(layer.width, right);
  const clipBottom = Math.min(layer.height, bottom);
  const clipWidth = clipRight - clipX;
  const clipHeight = clipBottom - clipY;

  if (clipWidth <= 0 || clipHeight <= 0) return null;

  return {
    x,
    y,
    width: glassRect.width,
    height: glassRect.height,
    clipX,
    clipY,
    clipWidth,
    clipHeight,
    radius: Math.max(0, radius),
  };
}

export function buildFilterDefinitionKey(parts: FilterDefinitionParts) {
  return [
    parts.mapUrl,
    parts.colorMatrix,
    parts.displacementScale,
    parts.chromaAmount,
    parts.blurAmount,
    parts.specularStrength,
  ].join("|");
}

export function getSvgBackdropFilterSupport(probe?: BrowserProbe) {
  const runtimeProbe =
    probe ??
    (typeof navigator === "undefined"
      ? undefined
      : (navigator as BrowserProbe));
  if (!runtimeProbe) return false;

  const ua = runtimeProbe.userAgent ?? "";
  const isIOSWebKit =
    /iPad|iPhone|iPod/i.test(ua) ||
    (runtimeProbe.platform === "MacIntel" &&
      (runtimeProbe.maxTouchPoints ?? 0) > 1);
  if (isIOSWebKit) return false;

  const brands = runtimeProbe.userAgentData?.brands ?? [];
  if (
    brands.some(({ brand }) =>
      /Chromium|Google Chrome|Microsoft Edge|Opera/i.test(brand),
    )
  ) {
    return true;
  }

  if (/Firefox|FxiOS/i.test(ua)) return false;
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua)) return false;

  return /Chrome|Chromium|Edg|OPR/i.test(ua) && !/CriOS|EdgiOS|FxiOS/i.test(ua);
}

export function prepareRefractionTargetClone(clone: HTMLElement) {
  clone.setAttribute("aria-hidden", "true");
  clone.setAttribute("data-refraction-target-clone", "");
  clone.removeAttribute(REFRACTION_TARGET_ATTRIBUTE);
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  clone
    .querySelectorAll(`[${REFRACTION_TARGET_ATTRIBUTE}]`)
    .forEach((node) => node.removeAttribute(REFRACTION_TARGET_ATTRIBUTE));
}
