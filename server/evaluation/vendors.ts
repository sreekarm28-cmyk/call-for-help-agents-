import type { Express } from 'express';
import { z } from 'zod';
import type { searchProvidersAt } from '../providers/search-providers.js';

const requestSchema = z.object({
  serviceType: z.enum(['plumber', 'electrician', 'other']),
  customService: z.string().trim().min(2).max(80).optional(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  confirmApiUsage: z.literal(true),
}).strict();

export function registerVendorEvaluation(app: Express, search: typeof searchProvidersAt) {
  let busy = false;
  app.post('/api/vendors/search', async (req, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success || (parsed.data?.serviceType === 'other' && !parsed.data.customService)) {
      res.status(400).json({ error: 'Choose a service, enter valid pin coordinates, and confirm Google API usage.' });
      return;
    }
    if (busy) {
      res.status(409).json({ error: 'Another vendor search is still running.' });
      return;
    }
    busy = true;
    const { serviceType, customService, latitude, longitude } = parsed.data;
    try {
      // Same function and arguments as the first search made by the product worker.
      const result = await search(serviceType === 'other' ? customService! : serviceType,
        { latitude, longitude }, 5, serviceType === 'other', []);
      res.json(result);
    } catch (error) {
      console.error('vendor_evaluation_search_failed', error);
      res.status(502).json({ error: 'Vendor search failed. Check the evaluation terminal and Google API configuration.' });
    } finally {
      busy = false;
    }
  });
}
