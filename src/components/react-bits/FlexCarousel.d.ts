import type { ComponentType, CSSProperties } from "react";
export interface CarouselItem {
  src: string;
  alt: string;
  title: string;
  subtitle?: string;
}
export interface CarouselApi {
  next(): void;
  previous(): void;
  goTo(index: number): void;
  close(): void;
}
export interface FlexCarouselProps {
  items: CarouselItem[];
  preset?: "liquid" | "ribbon" | "vortex" | "arch";
  intro?: "rise" | "bloom" | "spin" | "deal" | "none";
  cardHeight?: number;
  gap?: number;
  radius?: number;
  fit?: "natural" | "portrait" | "square" | "landscape";
  lensWidth?: number;
  lensHeight?: number;
  tilt?: number;
  roundness?: number;
  bend?: number;
  reach?: number;
  curl?: "twist" | "rise" | "fall";
  dispersion?: number;
  liquid?: number;
  followCursor?: boolean;
  squeeze?: number;
  focusOnClick?: boolean;
  autoplay?: boolean;
  interval?: number;
  captions?: boolean;
  captureWheel?: boolean;
  onChange?: (index: number, item: CarouselItem) => void;
  onSelect?: (index: number, item: CarouselItem) => void;
  onReady?: (api: CarouselApi) => void;
  onReveal?: () => void;
  onError?: () => void;
  className?: string;
  style?: CSSProperties;
}
declare const FlexCarousel: ComponentType<FlexCarouselProps>;
export default FlexCarousel;
