"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapData } from "./MigrationMap";

function point(place: {latitude: number; longitude: number}): L.LatLngTuple {
  return [place.latitude,place.longitude];
}

// Leaflet interprets strings as HTML, including tooltips. Keep imported text
// in text nodes, even for short fields like a surname or historical place name.
function paragraph(text: string, className = "") {
  const element = document.createElement("div");
  element.textContent = text;
  element.className = className;
  return element;
}

function popup({place,origins,residents,people}: MapData["usages"][number], zh: boolean) {
  const content = document.createElement("div");
  content.className = "space-y-1.5 text-sm text-[#213f35] wrap-anywhere";
  content.append(paragraph(place.name,"font-semibold text-base"));
  if (place.fullName) content.append(paragraph(place.fullName));
  if (place.historicalName) content.append(paragraph((zh ? "古称 " : "Formerly ") + place.historicalName));
  content.append(paragraph(zh ? `籍贯或祖籍 ${origins} 人 · 居住地 ${residents} 人` : `Origin ${origins} · Residence ${residents}`));
  const names = Array.from(people.values(), name => name || (zh ? "未知" : "Unknown"));
  content.append(paragraph(names.join(zh ? "、" : ", "), "max-h-28 overflow-auto text-[#586b61]"));
  return content;
}

export default function MigrationMapContent({ data, zh }: {data: MapData; zh: boolean}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {minZoom:1,maxZoom:16,scrollWheelZoom:false});
    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map);
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    // Lines first, so markers at the endpoints remain clickable.
    for (const {from,to,name,generation,sex} of data.routes) {
      const gender = sex?.toUpperCase();
      const line = L.polyline([point(from),point(to)], {
        color:gender === "FEMALE" ? "#a6442e" : gender === "MALE" ? "#295575" : "#6d6e65",
        weight:2.5, opacity:.75, dashArray:gender === "FEMALE" ? "5 5" : undefined,
      });
      const gen = generation == null ? "" : (zh ? `第${generation}世` : `Gen. ${generation}`);
      const label = [name || (zh ? "未知" : "Unknown"),gen,`${from.name} → ${to.name}`].filter(Boolean).join(" · ");
      line.bindTooltip(paragraph(label,"text-sm whitespace-normal max-w-48 wrap-anywhere"),{sticky:true}).addTo(layer);
    }
    for (const usage of data.usages) {
      L.circleMarker(point(usage.place), {
        radius: Math.min(19, 6 + Math.sqrt(usage.people.size) * 2),
        color:"#164739",fillColor:"#2f7361",fillOpacity:.72,weight:2,
      }).bindPopup(() => popup(usage,zh),{maxWidth:240}).addTo(layer);
    }
    map.fitBounds(data.usages.map(({place}) => point(place)), {padding:[36,36], maxZoom:10,animate:false});
    return () => { layer.remove(); };
  }, [data,zh]);

  return (
    <div ref={container} role="region" aria-label={zh ? "迁徙地图" : "Migration map"}
      className="w-full h-[clamp(320px,56vh,560px)] isolate rounded-lg border border-[#e5e4db] [&_.leaflet-tile-pane]:sepia-[.35]"/>
  );
}
