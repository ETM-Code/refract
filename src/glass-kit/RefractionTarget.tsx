import {
  createContext,
  type CSSProperties,
  type ComponentPropsWithoutRef,
  Fragment,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  computeSharedLayerGeometry,
  computeSharedLayerLensGeometry,
  getSvgBackdropFilterSupport,
  prepareRefractionTargetClone,
  REFRACTION_TARGET_ATTRIBUTE,
  type SharedLayerGeometry,
  type SharedLayerLensGeometry,
} from "./refraction";
import { useVersionedFilterId } from "./useVersionedFilterId";

export type SharedRefractionLens = {
  id: string;
  element: HTMLElement;
  baseWidth: number;
  baseHeight: number;
  borderRadius: number;
  mapUrl: string;
  displacementScale: number;
  matrixScaleX: number;
  matrixScaleY: number;
  chromaAmount: number;
  blurAmount: number;
  specularStrength: number;
  definitionKey: string;
};

type MeasuredSharedRefractionLens = SharedRefractionLens & {
  geometry: SharedLayerLensGeometry;
};

type SharedLayerSnapshot = {
  layer: SharedLayerGeometry;
  lenses: MeasuredSharedRefractionLens[];
  version: number;
};

type RefractionContextValue = {
  target: HTMLElement | null;
  version: number;
  sharedLayerEnabled: boolean;
  registerTarget: (target: HTMLElement) => () => void;
  bumpVersion: () => void;
  upsertSharedLens: (lens: SharedRefractionLens) => void;
  unregisterSharedLens: (id: string) => void;
};

const RefractionContext = createContext<RefractionContextValue | null>(null);

export function RefractionProvider({ children }: PropsWithChildren) {
  const activeTarget = useRef<HTMLElement | null>(null);
  const sharedLenses = useRef(new Map<string, SharedRefractionLens>());
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [version, setVersion] = useState(0);
  const [lensVersion, setLensVersion] = useState(0);
  const [sharedLayerEnabled] = useState(() => !getSvgBackdropFilterSupport());

  const bumpVersion = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  const registerTarget = useCallback((nextTarget: HTMLElement) => {
    activeTarget.current = nextTarget;
    setTarget(nextTarget);
    setVersion((current) => current + 1);

    return () => {
      if (activeTarget.current !== nextTarget) return;
      activeTarget.current = null;
      setTarget(null);
      setVersion((current) => current + 1);
    };
  }, []);

  const upsertSharedLens = useCallback((lens: SharedRefractionLens) => {
    sharedLenses.current.set(lens.id, lens);
    setLensVersion((current) => current + 1);
  }, []);

  const unregisterSharedLens = useCallback((id: string) => {
    if (!sharedLenses.current.delete(id)) return;
    setLensVersion((current) => current + 1);
  }, []);

  const value = useMemo(
    () => ({
      target,
      version,
      sharedLayerEnabled,
      registerTarget,
      bumpVersion,
      upsertSharedLens,
      unregisterSharedLens,
    }),
    [
      bumpVersion,
      registerTarget,
      sharedLayerEnabled,
      target,
      unregisterSharedLens,
      upsertSharedLens,
      version,
    ],
  );

  return (
    <RefractionContext.Provider value={value}>
      {children}
      {sharedLayerEnabled && (
        <SharedRefractionLayer
          lenses={sharedLenses}
          lensVersion={lensVersion}
          target={target}
          targetVersion={version}
        />
      )}
    </RefractionContext.Provider>
  );
}

function rectNumber(value: number) {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

function lensRadiusForRect(lens: SharedRefractionLens, rect: DOMRect) {
  const scaleX = lens.baseWidth > 0 ? rect.width / lens.baseWidth : 1;
  const scaleY = lens.baseHeight > 0 ? rect.height / lens.baseHeight : 1;
  const scale = Math.min(scaleX, scaleY);
  return lens.borderRadius * (Number.isFinite(scale) && scale > 0 ? scale : 1);
}

function serializeSnapshot(
  layer: SharedLayerGeometry,
  lenses: MeasuredSharedRefractionLens[],
  targetVersion: number,
) {
  return [
    targetVersion,
    rectNumber(layer.left),
    rectNumber(layer.top),
    rectNumber(layer.width),
    rectNumber(layer.height),
    rectNumber(layer.targetOffsetX),
    rectNumber(layer.targetOffsetY),
    rectNumber(layer.targetWidth),
    rectNumber(layer.targetHeight),
    ...lenses.map(({ id, definitionKey, geometry }) =>
      [
        id,
        definitionKey,
        rectNumber(geometry.x),
        rectNumber(geometry.y),
        rectNumber(geometry.width),
        rectNumber(geometry.height),
        rectNumber(geometry.clipX),
        rectNumber(geometry.clipY),
        rectNumber(geometry.clipWidth),
        rectNumber(geometry.clipHeight),
        rectNumber(geometry.radius),
      ].join(","),
    ),
  ].join("|");
}

function colorMatrixForLens(
  lens: SharedRefractionLens,
  maxDisplacementScale: number,
  chromaMultiplier: number,
  includeSpecular: boolean,
) {
  const baseScale =
    maxDisplacementScale > 0
      ? (lens.displacementScale * chromaMultiplier) / maxDisplacementScale
      : 0;
  const scaleX = lens.matrixScaleX * baseScale;
  const scaleY = lens.matrixScaleY * baseScale;
  const specularScale = includeSpecular ? lens.specularStrength : 1;

  return `${scaleX} 0 0 0 ${0.5 * (1 - scaleX)}
          0 ${scaleY} 0 0 ${0.5 * (1 - scaleY)}
          0 0 ${specularScale} 0 ${0.5 * (1 - specularScale)}
          0 0 0 1 0`;
}

function SharedMapChain({
  lenses,
  maxDisplacementScale,
  result,
  chromaMultiplier,
  includeSpecular = false,
}: {
  lenses: MeasuredSharedRefractionLens[];
  maxDisplacementScale: number;
  result: string;
  chromaMultiplier: (lens: SharedRefractionLens) => number;
  includeSpecular?: boolean;
}) {
  let previous = `${result}-bg`;

  return (
    <>
      <feFlood
        floodColor="rgb(128,128,128)"
        floodOpacity="1"
        result={previous}
      />
      {lenses.map((lens, index) => {
        const raw = `${result}-raw-${index}`;
        const scaled = `${result}-scaled-${index}`;
        const next = index === lenses.length - 1 ? result : `${result}-${index}`;
        const { geometry } = lens;
        const matrix = colorMatrixForLens(
          lens,
          maxDisplacementScale,
          chromaMultiplier(lens),
          includeSpecular,
        );
        const node = (
          <Fragment key={`${result}-${lens.id}`}>
            <feImage
              href={lens.mapUrl}
              preserveAspectRatio="none"
              result={raw}
              x={geometry.x}
              y={geometry.y}
              width={geometry.width}
              height={geometry.height}
            />
            <feColorMatrix
              in={raw}
              type="matrix"
              values={matrix}
              result={scaled}
            />
            <feComposite
              in={scaled}
              in2={previous}
              operator="over"
              result={next}
            />
          </Fragment>
        );
        previous = next;
        return node;
      })}
    </>
  );
}

function SharedRefractionLayer({
  lenses,
  lensVersion,
  target,
  targetVersion,
}: {
  lenses: React.MutableRefObject<Map<string, SharedRefractionLens>>;
  lensVersion: number;
  target: HTMLElement | null;
  targetVersion: number;
}) {
  const uid = useId().replace(/:/g, "");
  const cloneHostRef = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const idleFrames = useRef(0);
  const lastSignature = useRef("");
  const snapshotVersion = useRef(0);
  const [snapshot, setSnapshot] = useState<SharedLayerSnapshot | null>(null);

  const measure = useCallback(() => {
    if (!target || typeof window === "undefined") {
      lastSignature.current = "";
      setSnapshot(null);
      return false;
    }

    const layer = computeSharedLayerGeometry(target.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });

    if (!layer) {
      lastSignature.current = "";
      setSnapshot(null);
      return false;
    }

    const measured: MeasuredSharedRefractionLens[] = [];
    for (const lens of lenses.current.values()) {
      if (!lens.mapUrl) continue;

      const rect = lens.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const geometry = computeSharedLayerLensGeometry(
        rect,
        layer,
        lensRadiusForRect(lens, rect),
      );
      if (!geometry) continue;

      measured.push({ ...lens, geometry });
    }

    measured.sort((a, b) => a.id.localeCompare(b.id));

    const signature = serializeSnapshot(layer, measured, targetVersion);
    if (signature === lastSignature.current) return false;

    lastSignature.current = signature;
    snapshotVersion.current += 1;
    setSnapshot({
      layer,
      lenses: measured,
      version: snapshotVersion.current,
    });
    return true;
  }, [lenses, target, targetVersion]);

  const startMeasureLoop = useCallback(() => {
    if (typeof window === "undefined" || frame.current) return;

    idleFrames.current = 0;
    const tick = () => {
      const changed = measure();
      idleFrames.current = changed ? 0 : idleFrames.current + 1;

      if (idleFrames.current < 8) {
        frame.current = window.requestAnimationFrame(tick);
        return;
      }

      frame.current = 0;
    };

    frame.current = window.requestAnimationFrame(tick);
  }, [measure]);

  useLayoutEffect(() => {
    measure();
    startMeasureLoop();
  }, [lensVersion, measure, startMeasureLoop, targetVersion]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const schedule = () => startMeasureLoop();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("pointerdown", schedule, true);
    window.addEventListener("pointermove", schedule, true);
    window.addEventListener("wheel", schedule, true);
    window.addEventListener("transitionrun", schedule, true);
    window.addEventListener("animationstart", schedule, true);

    return () => {
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("pointerdown", schedule, true);
      window.removeEventListener("pointermove", schedule, true);
      window.removeEventListener("wheel", schedule, true);
      window.removeEventListener("transitionrun", schedule, true);
      window.removeEventListener("animationstart", schedule, true);
      if (frame.current) {
        window.cancelAnimationFrame(frame.current);
        frame.current = 0;
      }
    };
  }, [startMeasureLoop]);

  useLayoutEffect(() => {
    const host = cloneHostRef.current;
    if (!host || !target) return;

    const clone = target.cloneNode(true) as HTMLElement;
    prepareRefractionTargetClone(clone);
    host.replaceChildren(clone);

    return () => {
      if (
        host.firstElementChild?.hasAttribute("data-refraction-target-clone")
      ) {
        host.replaceChildren();
      }
    };
  }, [snapshot?.lenses.length, target, targetVersion]);

  const lensesWithMaps = snapshot?.lenses.filter((lens) => lens.mapUrl) ?? [];
  const hasLenses = lensesWithMaps.length > 0;
  const maxDisplacementScale = hasLenses
    ? Math.max(...lensesWithMaps.map((lens) => lens.displacementScale), 0)
    : 0;
  const maxBlurAmount = hasLenses
    ? Math.max(...lensesWithMaps.map((lens) => lens.blurAmount), 0)
    : 0;
  const hasChroma = lensesWithMaps.some((lens) => lens.chromaAmount > 0);

  const filterDefinitionKey = snapshot
    ? [
        targetVersion,
        snapshot.version,
        maxDisplacementScale,
        maxBlurAmount,
        hasChroma,
        ...lensesWithMaps.map((lens) => lens.definitionKey),
      ].join("|")
    : "empty";
  const filterId = useVersionedFilterId(`shared-${uid}`, filterDefinitionKey);
  const clipId = `${filterId}-clip`;

  if (!snapshot || !hasLenses) return null;

  const { layer } = snapshot;
  const sourceGraphic = maxBlurAmount > 0 ? "blurred" : "SourceGraphic";
  const style = {
    left: layer.left,
    top: layer.top,
    width: layer.width,
    height: layer.height,
    filter: `url(#${filterId})`,
    clipPath: `url(#${clipId})`,
    WebkitClipPath: `url(#${clipId})`,
  } satisfies CSSProperties;

  return (
    <>
      <svg
        aria-hidden="true"
        className="gk-refraction-layer__defs"
        focusable="false"
        width="0"
        height="0"
      >
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            {lensesWithMaps.map(({ id, geometry }) => (
              <rect
                key={id}
                x={geometry.clipX / layer.width}
                y={geometry.clipY / layer.height}
                width={geometry.clipWidth / layer.width}
                height={geometry.clipHeight / layer.height}
                rx={geometry.radius / layer.width}
                ry={geometry.radius / layer.height}
              />
            ))}
          </clipPath>
          <filter
            id={filterId}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
            x="0"
            y="0"
            width={layer.width}
            height={layer.height}
          >
            {maxBlurAmount > 0 && (
              <feGaussianBlur
                in="SourceGraphic"
                stdDeviation={maxBlurAmount}
                result="blurred"
              />
            )}
            {hasChroma ? (
              <>
                <SharedMapChain
                  lenses={lensesWithMaps}
                  maxDisplacementScale={maxDisplacementScale}
                  result="mapR"
                  chromaMultiplier={(lens) => 1 + 0.2 * lens.chromaAmount}
                />
                <SharedMapChain
                  lenses={lensesWithMaps}
                  maxDisplacementScale={maxDisplacementScale}
                  result="mapG"
                  chromaMultiplier={(lens) => 1 + 0.1 * lens.chromaAmount}
                />
                <SharedMapChain
                  lenses={lensesWithMaps}
                  maxDisplacementScale={maxDisplacementScale}
                  result="mapB"
                  chromaMultiplier={() => 1}
                  includeSpecular
                />
                <feDisplacementMap
                  in={sourceGraphic}
                  in2="mapR"
                  scale={maxDisplacementScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
                <feColorMatrix
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="dispR"
                />
                <feDisplacementMap
                  in={sourceGraphic}
                  in2="mapG"
                  scale={maxDisplacementScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
                <feColorMatrix
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="dispG"
                />
                <feDisplacementMap
                  in={sourceGraphic}
                  in2="mapB"
                  scale={maxDisplacementScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
                <feColorMatrix
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="dispB"
                />
                <feComposite
                  in="dispR"
                  in2="dispG"
                  operator="arithmetic"
                  k1="0"
                  k2="1"
                  k3="1"
                  k4="0"
                />
                <feComposite
                  in2="dispB"
                  operator="arithmetic"
                  k1="0"
                  k2="1"
                  k3="1"
                  k4="0"
                  result="lensResult"
                />
              </>
            ) : (
              <>
                <SharedMapChain
                  lenses={lensesWithMaps}
                  maxDisplacementScale={maxDisplacementScale}
                  result="mapB"
                  chromaMultiplier={() => 1}
                  includeSpecular
                />
                <feDisplacementMap
                  in={sourceGraphic}
                  in2="mapB"
                  scale={maxDisplacementScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="lensResult"
                />
              </>
            )}
            <feColorMatrix
              in="mapB"
              type="matrix"
              values={`0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 ${-128 / 255}`}
              result="specMask"
            />
            <feComposite
              in="specMask"
              in2="lensResult"
              operator="arithmetic"
              k1="0"
              k2="1"
              k3="1"
              k4="0"
              result="lensResult"
            />
          </filter>
        </defs>
      </svg>
      <div className="gk-refraction-layer" style={style}>
        <div
          ref={cloneHostRef}
          className="gk-refraction-layer__content"
          style={{
            left: layer.targetOffsetX,
            top: layer.targetOffsetY,
            width: layer.targetWidth,
            height: layer.targetHeight,
          }}
        />
      </div>
    </>
  );
}

export function RefractionTarget({
  children,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const context = useContext(RefractionContext);
  const registerTarget = context?.registerTarget;
  const bumpVersion = context?.bumpVersion;

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !registerTarget) return;
    return registerTarget(node);
  }, [registerTarget]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !bumpVersion) return;

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(bumpVersion);
    resizeObserver?.observe(node);

    const mutationObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(bumpVersion);
    mutationObserver?.observe(node, {
      attributes: true,
      childList: true,
      subtree: true,
    });

    window.addEventListener("load", bumpVersion, true);

    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("load", bumpVersion, true);
    };
  }, [bumpVersion]);

  return (
    <div {...props} ref={ref} data-refraction-target="">
      {children}
    </div>
  );
}

export function useRefractionTarget() {
  const context = useContext(RefractionContext);
  const [fallback, setFallback] = useState<{
    target: HTMLElement | null;
    version: number;
  }>({ target: null, version: 0 });

  useLayoutEffect(() => {
    if (context || typeof document === "undefined") return;

    const findTarget = () => {
      const nextTarget = document.querySelector<HTMLElement>(
        `[${REFRACTION_TARGET_ATTRIBUTE}]`,
      );
      setFallback((current) =>
        current.target === nextTarget
          ? current
          : { target: nextTarget, version: current.version + 1 },
      );
    };

    findTarget();

    const mutationObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(findTarget);
    mutationObserver?.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    return () => mutationObserver?.disconnect();
  }, [context]);

  return context
    ? { target: context.target, version: context.version }
    : fallback;
}

export function useSharedRefractionLens(lens: SharedRefractionLens | null) {
  const context = useContext(RefractionContext);
  const id = lens?.id;
  const target = context?.target;
  const sharedLayerEnabled = context?.sharedLayerEnabled ?? false;
  const unregisterSharedLens = context?.unregisterSharedLens;
  const upsertSharedLens = context?.upsertSharedLens;

  useLayoutEffect(() => {
    if (!unregisterSharedLens || !id) return;
    return () => unregisterSharedLens(id);
  }, [id, unregisterSharedLens]);

  useLayoutEffect(() => {
    if (!upsertSharedLens || !lens) return;
    upsertSharedLens(lens);
  }, [lens, upsertSharedLens]);

  return Boolean(sharedLayerEnabled && target && lens);
}
