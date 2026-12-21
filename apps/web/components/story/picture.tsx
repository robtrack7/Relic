import Image from "next/image";
import type { CSSProperties } from "react";

/** Relic's own pictures can be resized by the server. Anything else is drawn as it comes. */
const RESIZABLE = /^\/(world|desk)\/[\w.-]+$/;

/**
 * World art at the size it is shown. The originals run to several megabytes, and
 * decoding one while something moves is enough to make the movement stutter.
 */
export function Picture({ src, width, height = width, alt = "", className, style }: { src: string; width: number; height?: number; alt?: string; className?: string; style?: CSSProperties }) {
  return <Image src={src} alt={alt} width={width} height={height} className={className} style={style} unoptimized={!RESIZABLE.test(src)} loading="eager" decoding="async" draggable={false} />;
}
