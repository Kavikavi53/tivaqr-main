import { useEffect, useRef } from "react";
import QRCodeStyling, { type Options } from "qr-code-styling";

export type QrConfig = {
  data: string;
  size: number;
  margin: number;
  fgColor: string;
  fgColor2: string;
  useGradient: boolean;
  gradientType: "linear" | "radial";
  gradientRotation: number;
  bgColor: string;
  bgColor2: string;
  useBgGradient: boolean;
  bgTransparent: boolean;
  dotType: "square" | "dots" | "rounded" | "extra-rounded" | "classy" | "classy-rounded";
  cornerSquareType: "square" | "dot" | "extra-rounded";
  cornerDotType: "square" | "dot";
  eyeColor: string;
  errorCorrection: "L" | "M" | "Q" | "H";
  logo?: string;
  logoSize: number;
  hideBgDots: boolean;
};

export function buildOptions(cfg: QrConfig): Options {
  const bg = cfg.bgTransparent
    ? { color: "rgba(0,0,0,0)" }
    : cfg.useBgGradient
      ? {
          gradient: {
            type: "linear" as const,
            rotation: (cfg.gradientRotation * Math.PI) / 180,
            colorStops: [
              { offset: 0, color: cfg.bgColor },
              { offset: 1, color: cfg.bgColor2 },
            ],
          },
        }
      : { color: cfg.bgColor };

  return {
    width: cfg.size,
    height: cfg.size,
    data: cfg.data || " ",
    margin: cfg.margin,
    qrOptions: { errorCorrectionLevel: cfg.errorCorrection },
    image: cfg.logo,
    imageOptions: {
      crossOrigin: "anonymous",
      margin: 4,
      imageSize: cfg.logoSize,
      hideBackgroundDots: cfg.hideBgDots,
    },
    backgroundOptions: bg,
    dotsOptions: cfg.useGradient
      ? {
          type: cfg.dotType,
          gradient: {
            type: cfg.gradientType,
            rotation: (cfg.gradientRotation * Math.PI) / 180,
            colorStops: [
              { offset: 0, color: cfg.fgColor },
              { offset: 1, color: cfg.fgColor2 },
            ],
          },
        }
      : { type: cfg.dotType, color: cfg.fgColor },
    cornersSquareOptions: { type: cfg.cornerSquareType, color: cfg.eyeColor },
    cornersDotOptions: { type: cfg.cornerDotType, color: cfg.eyeColor },
  };
}

export default function QrPreview({
  config,
  instanceRef,
}: {
  config: QrConfig;
  instanceRef: React.MutableRefObject<QRCodeStyling | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    if (!instanceRef.current) {
      instanceRef.current = new QRCodeStyling(buildOptions(config));
      instanceRef.current.append(ref.current);
    } else {
      instanceRef.current.update(buildOptions(config));
    }
  }, [config, instanceRef]);

  return (
    <div className="flex items-center justify-center p-6 rounded-2xl glass neon-border">
      <div ref={ref} className="rounded-xl overflow-hidden max-w-full [&>canvas]:max-w-full [&>canvas]:h-auto [&>svg]:max-w-full [&>svg]:h-auto" />
    </div>
  );
}
