import { TileLayer } from "react-leaflet";

type Props = { maxNativeZoom?: number; zIndex?: number };

export const BaseTileLayer = ({ maxNativeZoom = 19, zIndex = 1 }: Props) => (
  <TileLayer
    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    maxNativeZoom={maxNativeZoom}
    maxZoom={19}
    zIndex={zIndex}
  />
);
