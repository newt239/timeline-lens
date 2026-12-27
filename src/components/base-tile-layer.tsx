import { useEffect } from "react";

import { TileLayer, useMap } from "react-leaflet";

type Props = { maxNativeZoom?: number; zIndex?: number };

export const BaseTileLayer = ({ maxNativeZoom = 19, zIndex = 1 }: Props) => {
  const map = useMap();

  useEffect(() => {
    map.attributionControl.setPrefix(false);
  }, [map]);

  return (
    <TileLayer
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      maxNativeZoom={maxNativeZoom}
      maxZoom={19}
      zIndex={zIndex}
    />
  );
};
