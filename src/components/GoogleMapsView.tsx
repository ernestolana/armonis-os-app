import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Loader2, Navigation } from 'lucide-react';
import type { MapEmbedMode } from '../../shared/types';

interface GoogleMapsViewProps {
  apiKey: string;
  destination: string;
  defaultHomeAddress: string;
  mode: MapEmbedMode;
  userLocation: { latitude: number; longitude: number } | null;
  onModeChange: (mode: MapEmbedMode) => void;
}

interface ResolvedPlace {
  id: string;
  name: string;
  address: string;
  location: google.maps.LatLngLiteral;
  googleMapsURI?: string;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

const DEFAULT_FALLBACK_CENTER: google.maps.LatLngLiteral = {
  lat: -1.2417,
  lng: -78.6197,
};

const MAP_REQUEST_TIMEOUT_MS = 4500;

function withMapTimeout<T>(promise: Promise<T>, timeoutMs = MAP_REQUEST_TIMEOUT_MS, label = 'Google Maps request'): Promise<T> {
  let timerId: number | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timerId = window.setTimeout(() => {
        reject(new Error(`${label} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    }),
  ]).finally(() => {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  });
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|OverQuota|QuotaExceeded/i.test(text);
}

function formatDistance(meters: number): string {
  if (!meters || meters <= 0) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(millis: number): string {
  if (!millis || millis <= 0) return '';
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} min`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

function toLatLngLiteral(
  loc: google.maps.LatLng | google.maps.LatLngLiteral | null | undefined
): google.maps.LatLngLiteral | null {
  if (!loc) return null;
  if (typeof (loc as google.maps.LatLng).lat === 'function') {
    const ll = loc as google.maps.LatLng;
    return { lat: ll.lat(), lng: ll.lng() };
  }
  const lit = loc as google.maps.LatLngLiteral;
  if (typeof lit.lat === 'number' && typeof lit.lng === 'number') {
    return { lat: lit.lat, lng: lit.lng };
  }
  return null;
}

interface InnerMapControllerProps {
  destination: string;
  defaultHomeAddress: string;
  mode: MapEmbedMode;
  travelMode: 'DRIVING' | 'WALKING';
  userLat: number | null;
  userLng: number | null;
  onStatusUpdate: (state: {
    loading: boolean;
    error: string | null;
    routeSummary: RouteSummary | null;
    selectedPlace: ResolvedPlace | null;
    useIframeFallback?: boolean;
  }) => void;
}

function InnerMapController({
  destination,
  defaultHomeAddress,
  mode,
  travelMode,
  userLat,
  userLng,
  onStatusUpdate,
}: InnerMapControllerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');
  const coreLib = useMapsLibrary('core');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const waypointMarkersRef = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<unknown> } | null>(null);
  const onStatusUpdateRef = useRef(onStatusUpdate);
  onStatusUpdateRef.current = onStatusUpdate;

  const [places, setPlaces] = useState<ResolvedPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  const originKey =
    userLat !== null && userLng !== null
      ? `${userLat},${userLng}`
      : destination === defaultHomeAddress
        ? 'Parque Montalvo, Ambato, Ecuador'
        : defaultHomeAddress;
  const destinationKey = destination.trim() || defaultHomeAddress;

  // Clear all imperative overlays on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      waypointMarkersRef.current.forEach((m) => {
        m.map = null;
      });
      waypointMarkersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!map) return;

    const needsRoutes = mode === 'directions';
    if (needsRoutes && !routesLib) return;
    if (!needsRoutes && !placesLib) return;

    const requestKey = `${mode}|${travelMode}|${originKey}|${destinationKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      if (needsRoutes) {
        polylinesRef.current.forEach((p) => {
          if (p.getMap() !== map) p.setMap(map);
        });
        waypointMarkersRef.current.forEach((m) => {
          if (m.map !== map) m.map = map;
        });
      }
      return;
    }

    let cancelled = false;

    const clearImperativeOverlays = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      waypointMarkersRef.current.forEach((m) => {
        m.map = null;
      });
      waypointMarkersRef.current = [];
    };

    const runPlaceLookup = async (query: string, maxCount: number): Promise<ResolvedPlace[]> => {
      if (!placesLib) return [];
      const biasCenter =
        userLat !== null && userLng !== null ? { lat: userLat, lng: userLng } : undefined;
      const searchReq: google.maps.places.SearchByTextRequest = {
        textQuery: query,
        fields: ['displayName', 'formattedAddress', 'location', 'viewport', 'googleMapsURI'],
        maxResultCount: maxCount,
        ...(biasCenter ? { locationBias: biasCenter } : {}),
      };
      const response = await withMapTimeout(
        placesLib.Place.searchByText(searchReq),
        MAP_REQUEST_TIMEOUT_MS,
        'Google Places search'
      );
      const found = response.places ?? [];
      const mapped: ResolvedPlace[] = [];
      found.forEach((p, idx) => {
        const loc = toLatLngLiteral(p.location);
        if (!loc) return;
        mapped.push({
          id: p.id || `place-${idx}-${loc.lat.toFixed(4)}`,
          name: p.displayName || query,
          address: p.formattedAddress || query,
          location: loc,
          googleMapsURI: p.googleMapsURI || undefined,
        });
      });

      if (!cancelled && mapped.length > 0) {
        if (mapped.length === 1) {
          const vp = found[0]?.viewport;
          if (vp) {
            map.fitBounds(vp);
          } else {
            map.setCenter(mapped[0].location);
            map.setZoom(15);
          }
        } else if (coreLib?.LatLngBounds) {
          const bounds = new coreLib.LatLngBounds();
          mapped.forEach((m) => bounds.extend(m.location));
          map.fitBounds(bounds, 44);
        } else {
          map.setCenter(mapped[0].location);
          map.setZoom(13);
        }
      }
      return mapped;
    };

    const execute = async () => {
      clearImperativeOverlays();
      setPlaces([]);
      setSelectedPlaceId(null);
      onStatusUpdateRef.current({
        loading: true,
        error: null,
        routeSummary: null,
        selectedPlace: null,
      });

      if (needsRoutes && routesLib) {
        const originParam: string | google.maps.LatLngLiteral =
          userLat !== null && userLng !== null ? { lat: userLat, lng: userLng } : originKey;

        const routeRequest: google.maps.routes.ComputeRoutesRequest = {
          origin: originParam,
          destination: destinationKey,
          travelMode,
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
        };

        const { routes } = await withMapTimeout(
          routesLib.Route.computeRoutes(routeRequest),
          MAP_REQUEST_TIMEOUT_MS,
          'Google Routes computation'
        );
        if (cancelled) return;

        if (!routes || routes.length === 0) {
          // Graceful fallback: locate destination pin via Places API (New), else switch to zero-key iframe
          const fallbackPlaces = await runPlaceLookup(destinationKey, 1);
          if (cancelled) return;
          setPlaces(fallbackPlaces);
          setSelectedPlaceId(fallbackPlaces[0]?.id ?? null);
          onStatusUpdateRef.current({
            loading: false,
            error: null,
            routeSummary: null,
            selectedPlace: fallbackPlaces[0] ?? null,
            useIframeFallback: fallbackPlaces.length === 0,
          });
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#38bdf8',
            strokeWeight: 5,
            strokeOpacity: 0.92,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        try {
          const markers = await primaryRoute.createWaypointAdvancedMarkers();
          if (!cancelled && Array.isArray(markers)) {
            markers.forEach((marker) => {
              marker.map = map;
            });
            waypointMarkersRef.current = markers;
          }
        } catch {
          // Marker rendering is optional if map style/library isn't ready; polyline still shows route
        }

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 44);
        }

        const summary: RouteSummary = {
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        };
        onStatusUpdateRef.current({
          loading: false,
          error: null,
          routeSummary: summary,
          selectedPlace: null,
        });
        return;
      }

      // Place or Search mode via Places API (New)
      const maxCount = mode === 'search' ? 6 : 1;
      const foundPlaces = await runPlaceLookup(destinationKey, maxCount);
      if (cancelled) return;

      setPlaces(foundPlaces);
      const primary = foundPlaces[0] ?? null;
      setSelectedPlaceId(primary?.id ?? null);
      onStatusUpdateRef.current({
        loading: false,
        error: null,
        routeSummary: null,
        selectedPlace: primary,
        useIframeFallback: !primary,
      });
    };

    const activePromise =
      inFlightRef.current?.key === requestKey ? inFlightRef.current.promise : execute();
    inFlightRef.current = { key: requestKey, promise: activePromise };

    activePromise
      .then(() => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
      })
      .catch(async (err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        // If Routes API failed (e.g. destination needs geocoding), try locating via Places API (New)
        if (needsRoutes && placesLib) {
          try {
            const fallbackPlaces = await runPlaceLookup(destinationKey, 1);
            if (!cancelled && fallbackPlaces.length > 0) {
              setPlaces(fallbackPlaces);
              setSelectedPlaceId(fallbackPlaces[0].id);
              onStatusUpdateRef.current({
                loading: false,
                error: null,
                routeSummary: null,
                selectedPlace: fallbackPlaces[0],
              });
              return;
            }
          } catch {
            // Fall through to clean error state
          }
        }

        onStatusUpdateRef.current({
          loading: false,
          error: null,
          routeSummary: null,
          selectedPlace: null,
          useIframeFallback: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, placesLib, coreLib, mode, travelMode, originKey, destinationKey, userLat, userLng]);

  if (mode === 'directions' && places.length === 0) {
    return null;
  }

  return (
    <>
      {places.map((place, index) => {
        const isSelected = place.id === selectedPlaceId;
        return (
          <AdvancedMarker
            key={place.id}
            position={place.location}
            title={place.name}
            onClick={() => {
              setSelectedPlaceId(place.id);
              map?.panTo(place.location);
              onStatusUpdateRef.current({
                loading: false,
                error: null,
                routeSummary: null,
                selectedPlace: place,
              });
            }}
          >
            <Pin
              background={isSelected || index === 0 ? '#38bdf8' : '#0f172a'}
              borderColor={isSelected || index === 0 ? '#e0f2fe' : '#38bdf8'}
              glyphColor={isSelected || index === 0 ? '#0b0e18' : '#e0f2fe'}
            />
          </AdvancedMarker>
        );
      })}
    </>
  );
}

function MapSurfaceContent({
  destination,
  defaultHomeAddress,
  mode,
  userLocation,
  onModeChange,
}: Omit<GoogleMapsViewProps, 'apiKey'>) {
  const apiStatus = useApiLoadingStatus();
  const [travelMode, setTravelMode] = useState<'DRIVING' | 'WALKING'>('DRIVING');
  const [mapState, setMapState] = useState<{
    loading: boolean;
    error: string | null;
    routeSummary: RouteSummary | null;
    selectedPlace: ResolvedPlace | null;
    useIframeFallback?: boolean;
  }>({
    loading: true,
    error: null,
    routeSummary: null,
    selectedPlace: null,
    useIframeFallback: false,
  });

  const destinationKey = destination.trim() || defaultHomeAddress;
  const iframeFallbackUrl = `https://maps.google.com/maps?q=${encodeURIComponent(destinationKey)}&t=&z=14&ie=UTF8&iwloc=&output=embed`;

  // Reset iframe fallback when destination/mode/travelMode changes so fresh queries attempt interactive SDK first
  useEffect(() => {
    setMapState({
      loading: true,
      error: null,
      routeSummary: null,
      selectedPlace: null,
      useIframeFallback: false,
    });
  }, [destinationKey, mode, travelMode]);

  // Hard 4.5s guard in case Maps JS SDK libraries themselves fail to initialize so loading never gets stuck
  useEffect(() => {
    if (!mapState.loading || mapState.useIframeFallback) return;
    const guardTimer = window.setTimeout(() => {
      setMapState((prev) =>
        prev.loading ? { ...prev, loading: false, error: null, useIframeFallback: true } : prev
      );
    }, MAP_REQUEST_TIMEOUT_MS);
    return () => window.clearTimeout(guardTimer);
  }, [mapState.loading, mapState.useIframeFallback]);

  const initialCenter: google.maps.LatLngLiteral = userLocation
    ? { lat: userLocation.latitude, lng: userLocation.longitude }
    : DEFAULT_FALLBACK_CENTER;

  const externalMapsUrl =
    mode === 'directions'
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationKey)}`
      : mapState.selectedPlace?.googleMapsURI ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinationKey)}`;

  const distanceText = mapState.routeSummary ? formatDistance(mapState.routeSummary.distanceMeters) : '';
  const durationText = mapState.routeSummary ? formatDuration(mapState.routeSummary.durationMillis) : '';
  const showIframeFallback =
    Boolean(mapState.useIframeFallback) ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="my-2 sm:my-3 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Unboxed Mode & Travel Selector */}
      <div className="flex items-center justify-between py-2 gap-2 shrink-0">
        <span className="text-[10px] uppercase tracking-widest text-white/35 truncate">
          Google Maps
        </span>
        <div className="flex items-center gap-4 shrink-0">
          {mode === 'directions' && !showIframeFallback && (
            <button
              type="button"
              onClick={() => setTravelMode((m) => (m === 'DRIVING' ? 'WALKING' : 'DRIVING'))}
              className="text-xs font-light text-white/60 hover:text-white transition"
            >
              {travelMode === 'DRIVING' ? 'Drive' : 'Walk'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onModeChange('place')}
            className={`text-xs font-light transition ${
              mode === 'place' || mode === 'search'
                ? 'text-white underline underline-offset-4'
                : 'text-white/40 hover:text-white/85'
            }`}
          >
            {mode === 'search' ? 'Search' : 'Place'}
          </button>
          <button
            type="button"
            onClick={() => onModeChange('directions')}
            className={`text-xs font-light transition ${
              mode === 'directions'
                ? 'text-white underline underline-offset-4'
                : 'text-white/40 hover:text-white/85'
            }`}
          >
            Directions
          </button>
        </div>
      </div>

      {/* Interactive Maps JavaScript API Canvas with 4.5s Automatic Zero-Key Iframe Fallback */}
      <div className="relative flex-1 min-h-[150px] w-full bg-[#0d111d]">
        {showIframeFallback ? (
          <iframe
            title="Google Maps Preview"
            className="w-full h-full border-0"
            loading="lazy"
            src={iframeFallbackUrl}
          />
        ) : (
          <GoogleMap
            defaultCenter={initialCenter}
            defaultZoom={14}
            mapId="DEMO_MAP_ID"
            colorScheme="DARK"
            gestureHandling="greedy"
            disableDefaultUI
            zoomControl
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <InnerMapController
              destination={destination}
              defaultHomeAddress={defaultHomeAddress}
              mode={mode}
              travelMode={travelMode}
              userLat={userLocation?.latitude ?? null}
              userLng={userLocation?.longitude ?? null}
              onStatusUpdate={setMapState}
            />
          </GoogleMap>
        )}

        {/* Boundaryless Top Gradient Route / Loading Readout */}
        {!showIframeFallback && mapState.loading && (
          <div
            data-force-dark="true"
            className="pointer-events-none absolute top-0 left-0 right-0 px-3 py-2.5 bg-gradient-to-b from-[#0b0e18]/85 to-transparent text-[11px] font-light text-white/85 flex items-center gap-2"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
            <span>{mode === 'directions' ? 'Computing route...' : 'Locating...'}</span>
          </div>
        )}

        {!showIframeFallback && !mapState.loading && (durationText || distanceText) && mode === 'directions' && (
          <div
            data-force-dark="true"
            className="pointer-events-none absolute top-0 left-0 right-0 px-3 py-2.5 bg-gradient-to-b from-[#0b0e18]/88 to-transparent text-xs font-light text-white flex items-center gap-2"
          >
            <Navigation className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="font-normal text-sky-200">{durationText}</span>
            {distanceText && <span className="text-white/60">· {distanceText}</span>}
          </div>
        )}

        {!showIframeFallback && !mapState.loading && mapState.error && (
          <div
            data-force-dark="true"
            className="absolute bottom-0 left-0 right-0 px-3 py-2.5 bg-gradient-to-t from-[#0b0e18]/92 via-[#0b0e18]/75 to-transparent text-xs font-light text-amber-200/90 flex items-center justify-between gap-3"
          >
            <span className="leading-snug">{mapState.error}</span>
            <a
              href={externalMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-white underline underline-offset-4"
            >
              Open Maps
            </a>
          </div>
        )}
      </div>

      {/* Footer Info + Native Maps Handoff */}
      <div className="pt-2.5 pb-1 text-xs font-light text-white/75 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-white/95 truncate">
            {mapState.selectedPlace?.name || destination}
          </div>
          {mapState.selectedPlace?.address &&
            mapState.selectedPlace.address !== mapState.selectedPlace.name && (
              <div className="text-[11px] text-white/42 truncate mt-0.5">
                {mapState.selectedPlace.address}
              </div>
            )}
        </div>
        <a
          href={externalMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sky-200/85 hover:text-white shrink-0 transition"
        >
          <span>
            {mode === 'directions' && durationText
              ? `${durationText} · Maps`
              : mode === 'directions'
                ? 'Open route'
                : 'Open Maps'}
          </span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}

export function GoogleMapsView(props: GoogleMapsViewProps) {
  return (
    <APIProvider apiKey={props.apiKey} language="en">
      <MapSurfaceContent
        destination={props.destination}
        defaultHomeAddress={props.defaultHomeAddress}
        mode={props.mode}
        userLocation={props.userLocation}
        onModeChange={props.onModeChange}
      />
    </APIProvider>
  );
}
