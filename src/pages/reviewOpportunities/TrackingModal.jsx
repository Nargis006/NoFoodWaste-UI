import { useEffect, useMemo, useState, useRef } from 'react';
import { MapContainer, TileLayer, CircleMarker, Polyline, Popup } from 'react-leaflet';
import { Modal, Button } from '../../components/common';
import { driverTrackingService } from '../../services/api/driverTrackingService';
import config from '../../config';

const POLL_MS = 30000;

function PinLabel({ text, color }) {
  return (
    <div className="flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold text-white" style={{ backgroundColor: color }}>
      {text.charAt(0)}
    </div>
  );
}

function decodePolyline(encoded) {
  let index = 0;
  const coordinates = [];
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = null;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLat = (result & 1) ? ~(result >> 1) : (result >> 1);
    lat += deltaLat;

    result = 0;
    shift = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLng = (result & 1) ? ~(result >> 1) : (result >> 1);
    lng += deltaLng;

    coordinates.push([lat / 1e5, lng / 1e5]);
  }

  return coordinates;
}

async function fetchDirectionsPolyline(origin, destination) {
  const apiKey = config.googleMapsApiKey;
  if (!apiKey || !origin || !destination) return null;

  const url = new URL('https://maps.googleapis.com/maps/api/directions/json');
  url.searchParams.set('origin', `${origin[0]},${origin[1]}`);
  url.searchParams.set('destination', `${destination[0]},${destination[1]}`);
  url.searchParams.set('mode', 'driving');
  url.searchParams.set('key', apiKey);

  const response = await fetch(url.toString());
  const data = await response.json();
  const encoded = data?.routes?.[0]?.overview_polyline?.points;
  if (!encoded) return null;
  return decodePolyline(encoded);
}

function buildFallbackLine({ pickup, drop, current }) {
  if (pickup && drop) return [pickup, drop];
  if (pickup && current) return [pickup, current];
  if (current && drop) return [current, drop];
  return [];
}

export function TrackingModal({ isOpen, onClose, opportunity }) {
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [routeLine, setRouteLine] = useState([]);
  const prevMapCenterRef = useRef(null);

  const pickup = useMemo(() => {
    if (!tracking?.pickup_lat || !tracking?.pickup_lng) return null;
    return [tracking.pickup_lat, tracking.pickup_lng];
  }, [tracking?.pickup_lat, tracking?.pickup_lng]);

  const drop = useMemo(() => {
    if (!tracking?.drop_lat || !tracking?.drop_lng) return null;
    return [tracking.drop_lat, tracking.drop_lng];
  }, [tracking?.drop_lat, tracking?.drop_lng]);

  const current = useMemo(() => {
    if (!tracking?.location?.latitude || !tracking?.location?.longitude) return null;
    return [tracking.location.latitude, tracking.location.longitude];
  }, [tracking?.location?.latitude, tracking?.location?.longitude]);

  const mapCenter = useMemo(() => {
    const center = current || pickup || drop || [17.385, 78.4867];
    const centerKey = JSON.stringify(center);
    const prevKey = JSON.stringify(prevMapCenterRef.current);
    if (centerKey !== prevKey) {
      prevMapCenterRef.current = center;
    }
    return prevMapCenterRef.current;
  }, [current, pickup, drop]);

  const motionLine = useMemo(() => {
    if (!current || !drop) return [];
    return [current, drop];
  }, [current, drop]);

  useEffect(() => {
    if (!isOpen || !opportunity?.opportunity_id) return;

    let cancelled = false;

    const loadTracking = async () => {
      try {
        setError('');
        setLoading(true);
        const data = await driverTrackingService.getTrackingByOpportunity(opportunity.opportunity_id);
        if (!cancelled) setTracking(data);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load tracking details:', err);
          setError('Unable to load live tracking right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadTracking();
    const intervalId = setInterval(loadTracking, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [isOpen, opportunity?.opportunity_id]);

  useEffect(() => {
    let cancelled = false;

    const refreshLine = async () => {
      if (!pickup || !drop) {
        setRouteLine(buildFallbackLine({ pickup, drop, current }));
        return;
      }

      try {
        const directed = await fetchDirectionsPolyline(pickup, drop);
        if (!cancelled && directed?.length) {
          setRouteLine(directed);
          return;
        }
      } catch (err) {
        console.warn('Google Directions fetch failed, using straight line:', err);
      }

      if (!cancelled) {
        setRouteLine(buildFallbackLine({ pickup, drop, current }));
      }
    };

    refreshLine();
    return () => {
      cancelled = true;
    };
  }, [pickup, drop, current]);

  const updatedAtText = tracking?.location?.updated_at
    ? new Date(tracking.location.updated_at).toLocaleString()
    : 'Awaiting location update...';

  const hasLiveLocation = tracking?.location && tracking.location.latitude && tracking.location.longitude;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Live Tracking" size="xl">
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-600">Opportunity #{opportunity?.opportunity_id}</span>
          {hasLiveLocation && (
            <span className="text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700">
              Last update: {updatedAtText}
            </span>
          )}
          {!hasLiveLocation && tracking?.location && (
            <span className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-700">
              {updatedAtText}
            </span>
          )}
          {tracking?.location?.active ? (
            <span className="text-xs px-2 py-1 rounded-full bg-green-100 text-green-700 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-600 rounded-full animate-pulse"></span>
              Tracking Active
            </span>
          ) : (
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Tracking Ended</span>
          )}
        </div>

        {!hasLiveLocation && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
            <div className="font-semibold">Awaiting driver location...</div>
            <div className="text-xs mt-1">Driver will appear on map once they grant location permission and begin traveling.</div>
          </div>
        )}

        {loading ? (
          <div className="h-[420px] rounded-xl border border-gray-200 flex items-center justify-center text-gray-500">
            Loading map...
          </div>
        ) : error ? (
          <div className="h-[420px] rounded-xl border border-red-200 bg-red-50 flex items-center justify-center text-red-600">
            {error}
          </div>
        ) : (
          <div className="h-[420px] rounded-xl overflow-hidden border border-gray-200">
            <MapContainer center={mapCenter} zoom={13} scrollWheelZoom={true} className="h-full w-full" key={`map-${opportunity?.opportunity_id}`}>
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {routeLine.length > 1 && <Polyline positions={routeLine} color="#0ea5e9" weight={4} opacity={0.7} />}

              {motionLine.length === 2 && (
                <Polyline positions={motionLine} color="#dc2626" weight={3} opacity={0.9} dashArray="5, 5">
                  <Popup>Driver heading to drop point</Popup>
                </Polyline>
              )}

              {pickup && (
                <CircleMarker 
                  center={pickup} 
                  radius={12} 
                  pathOptions={{ 
                    color: '#2563eb', 
                    fillColor: '#2563eb', 
                    fillOpacity: 0.9,
                    weight: 3
                  }}
                >
                  <Popup>
                    <div className="text-sm font-semibold">Pickup Location</div>
                    <div className="text-xs text-gray-600">{tracking?.pickup_location}</div>
                  </Popup>
                </CircleMarker>
              )}

              {drop && (
                <CircleMarker 
                  center={drop} 
                  radius={12} 
                  pathOptions={{ 
                    color: '#16a34a', 
                    fillColor: '#16a34a', 
                    fillOpacity: 0.9,
                    weight: 3
                  }}
                >
                  <Popup>
                    <div className="text-sm font-semibold">Drop Location</div>
                    <div className="text-xs text-gray-600">{tracking?.drop_location}</div>
                  </Popup>
                </CircleMarker>
              )}

              {current && (
                <CircleMarker 
                  center={current} 
                  radius={14} 
                  pathOptions={{ 
                    color: '#dc2626', 
                    fillColor: '#dc2626', 
                    fillOpacity: 0.95,
                    weight: 3
                  }}
                >
                  <Popup>
                    <div className="text-sm font-semibold">Driver Current Location</div>
                    {tracking?.location?.accuracy ? <div className="text-xs text-gray-600">Accuracy: ±{Math.round(tracking.location.accuracy)}m</div> : ''}
                    <div className="text-xs text-gray-600">Updated: {new Date(tracking.location.updated_at).toLocaleTimeString()}</div>
                  </Popup>
                </CircleMarker>
              )}
            </MapContainer>
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}

export default TrackingModal;
