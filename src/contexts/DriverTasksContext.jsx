import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../auth/AuthContext';
import { serviceApi } from '../services/api/apiClient';
import { toDriverAssignment } from '../pages/driver/utils/assignmentMapper';
import { useFeatureFlags } from './FeatureFlagsContext';
import { driverTrackingService } from '../services/api/driverTrackingService';

const DriverTasksContext = createContext(null);

/**
 * Provides driver assignment data to all driver pages.
 * The API call is made once when the driver layout mounts,
 * so navigating between Dashboard and Tasks reuses cached data.
 */
export function DriverTasksProvider({ children }) {
  const { user } = useAuth();
  const { isLiveTrackingEnabled } = useFeatureFlags();
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [locationPermission, setLocationPermission] = useState('unknown');
  const attemptedAutoPromptRef = useRef(false);

  const syncLocationPermission = useCallback(async () => {
    if (!navigator.geolocation) {
      setLocationPermission('unavailable');
      return 'unavailable';
    }

    if (!navigator.permissions?.query) {
      return 'unknown';
    }

    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      const nextState = status.state || 'unknown';
      setLocationPermission(nextState);
      status.onchange = () => {
        setLocationPermission(status.state || 'unknown');
      };
      return nextState;
    } catch (err) {
      console.error('Failed to read geolocation permission state:', err);
      return 'unknown';
    }
  }, []);

  const requestLocationPermission = useCallback(() => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        setLocationPermission('unavailable');
        resolve(false);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        () => {
          setLocationPermission('granted');
          resolve(true);
        },
        (geoError) => {
          if (geoError?.code === geoError.PERMISSION_DENIED) {
            setLocationPermission('denied');
          } else if (geoError?.code === geoError.POSITION_UNAVAILABLE) {
            setLocationPermission('unavailable');
          } else {
            setLocationPermission('prompt');
          }
          resolve(false);
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        }
      );
    });
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await serviceApi.get(`/api/opportunities/driver/${user.id}`);
        if (!cancelled) setAssignments(data.map(toDriverAssignment));
      } catch (err) {
        console.error('Failed to fetch driver tasks:', err);
        if (!cancelled) setError('Failed to load tasks. Please try again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const handleStatusUpdate = useCallback((assignmentId, newStatus, additionalData = {}) => {
    setAssignments((prev) =>
      prev.map((a) =>
        a.id === assignmentId
          ? {
              ...a,
              status: newStatus,
              ...additionalData,
              timeline: [
                ...(a.timeline || []),
                { status: newStatus, timestamp: new Date().toISOString() },
              ],
            }
          : a
      )
    );
  }, []);

  useEffect(() => {
    if (!isLiveTrackingEnabled || !user?.id) {
      attemptedAutoPromptRef.current = false;
      return;
    }

    let cancelled = false;

    (async () => {
      const state = await syncLocationPermission();
      if (cancelled) return;

      if (!attemptedAutoPromptRef.current && (state === 'prompt' || state === 'unknown')) {
        attemptedAutoPromptRef.current = true;
        await requestLocationPermission();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLiveTrackingEnabled, user?.id, requestLocationPermission, syncLocationPermission]);

  useEffect(() => {
    if (!isLiveTrackingEnabled || locationPermission !== 'granted') {
      return;
    }

    const inProgress = assignments.filter((a) => a.status === 'inpickup');
    if (inProgress.length === 0) {
      return;
    }

    let cancelled = false;

    const publishCurrentLocation = () => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          if (cancelled) return;
          const payload = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };
          await Promise.all(
            inProgress.map((assignment) =>
              driverTrackingService.pushLocation({
                opportunity_id: assignment.id,
                ...payload,
              }).catch((err) => {
                console.error('Failed to publish live location:', err);
              })
            )
          );
        },
        () => {
          setLocationPermission('denied');
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 5000,
        }
      );
    };

    publishCurrentLocation();
    const intervalId = setInterval(publishCurrentLocation, 30000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [assignments, isLiveTrackingEnabled, locationPermission]);

  return (
    <DriverTasksContext.Provider
      value={{
        assignments,
        loading,
        error,
        handleStatusUpdate,
        locationPermission,
        requestLocationPermission,
        isLiveTrackingEnabled,
      }}
    >
      {children}
    </DriverTasksContext.Provider>
  );
}

export function useDriverTasksContext() {
  const ctx = useContext(DriverTasksContext);
  if (!ctx) throw new Error('useDriverTasksContext must be used within DriverTasksProvider');
  return ctx;
}
