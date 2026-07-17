import { serviceApi } from './apiClient';

export const driverTrackingService = {
  async pushLocation({ opportunity_id, latitude, longitude, accuracy }) {
    return serviceApi.post('/api/driver-tracking/location', {
      opportunity_id,
      latitude,
      longitude,
      accuracy,
    });
  },

  async stopTracking(opportunityId) {
    return serviceApi.post(`/api/driver-tracking/stop/${opportunityId}`);
  },

  async getTrackingByOpportunity(opportunityId) {
    return serviceApi.get(`/api/driver-tracking/opportunity/${opportunityId}`);
  },
};

export default driverTrackingService;
