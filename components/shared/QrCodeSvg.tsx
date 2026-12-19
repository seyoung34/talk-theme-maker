"use client";

import { useMemo } from "react";
import { encodeQrMatrix, qrMatrixToSvgPath } from "@/lib/shared/qrCode";

export function QrCodeSvg({
  value,
  size = 96,
  quietZone = 2,
  label = "마이페이지 내보내기 이력 QR 코드",
  className,
}: {
  value: string;
  size?: number;
  quietZone?: number;
  label?: string;
  className?: string;
}) {
  const { viewBoxSize, pathData } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    return {
      viewBoxSize: matrix.size + quietZone * 2,
      pathData: qrMatrixToSvgPath(matrix, quietZone),
    };
  }, [quietZone, value]);

  return (
    <svg
      role="img"
      aria-label={label}
      data-qr-value={value}
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      shapeRendering="crispEdges"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#ffffff" />
      <path d={pathData} fill="#111111" />
    </svg>
  );
}
