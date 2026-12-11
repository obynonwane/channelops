import { Hono } from 'hono';
import { getDb } from '../database.js';
import { getPublicPricing } from '../services/pricing.js';

export const pricingRoute = new Hono();

pricingRoute.get('/', async (c) => c.json(await getPublicPricing(getDb())));
