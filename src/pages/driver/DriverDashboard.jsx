import React, { useState, useMemo } from 'react';
import { DriverAssignmentsGrid } from './DriverAssignmentsGrid';
import { HeroBanner } from '../../components/common';
import { DASHBOARD_FILTERS } from './utils/dashboardConfig';
import { useDriverTasksContext } from '../../contexts/DriverTasksContext';

export const DriverDashboard = () => {
  const [activeFilter, setActiveFilter] = useState('all');
  const {
    assignments,
    locationPermission,
    requestLocationPermission,
    isLiveTrackingEnabled,
  } = useDriverTasksContext();

  const counts = useMemo(() => ({
    all:       assignments.length,
    assigned:  assignments.filter(a => a.status === 'assigned').length,
    inpickup:  assignments.filter(a => a.status === 'inpickup').length,
    delivered: assignments.filter(a => ['delivered', 'verified', 'completed'].includes(a.status)).length,
    rejected:  assignments.filter(a => a.status === 'rejected').length,
  }), [assignments]);

  return (
    <div className="space-y-6">
      <HeroBanner />

      {isLiveTrackingEnabled && locationPermission !== 'granted' && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm md:text-base font-semibold text-amber-900">Location access required for live tracking</h3>
            <p className="text-sm text-amber-800 mt-1">
              {locationPermission === 'denied'
                ? 'Location access is currently blocked. Allow it in your browser settings, then try again.'
                : locationPermission === 'unavailable'
                  ? 'Location is unavailable on this device right now. Turn on GPS/location services and try again.'
                  : 'Enable location access so your in-progress trips can be tracked and saved to the database.'}
            </p>
          </div>
          <button
            type="button"
            onClick={requestLocationPermission}
            className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition-colors"
          >
            Enable Location
          </button>
        </div>
      )}

      {/* Filter Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-4">
        {DASHBOARD_FILTERS.map((filter) => {
          const Icon = filter.icon;
          const isActive = activeFilter === filter.key;
          return (
            <button
              key={filter.key}
              onClick={() => setActiveFilter(filter.key)}
              className={`bg-white rounded-xl md:rounded-2xl shadow-md p-4 md:p-6 border text-left w-full transition-all ${
                isActive
                  ? 'border-primary-500 ring-2 ring-primary-200'
                  : 'border-gray-100 hover:shadow-lg hover:border-gray-200'
              }`}
            >
              <div className="flex items-center justify-between mb-3 md:mb-4">
                <div className={`w-10 h-10 md:w-12 md:h-12 ${filter.color} rounded-xl flex items-center justify-center`}>
                  <Icon className={`w-5 h-5 md:w-6 md:h-6 ${filter.iconColor}`} />
                </div>
                <span className="text-xl md:text-2xl font-bold text-gray-800">
                  {counts[filter.key] ?? 0}
                </span>
              </div>
              <p className="text-sm md:text-base font-medium text-gray-600">{filter.label}</p>
            </button>
          );
        })}
      </div>

      {/* Assignments Grid */}
      <div>
        <h2 className="text-lg md:text-xl font-semibold text-gray-900 mb-4">
          {DASHBOARD_FILTERS.find((f) => f.key === activeFilter)?.label ?? 'Your Assignments'}
        </h2>
        <DriverAssignmentsGrid
          statusFilter={DASHBOARD_FILTERS.find((f) => f.key === activeFilter)?.statuses}
        />
      </div>
    </div>
  );
};
