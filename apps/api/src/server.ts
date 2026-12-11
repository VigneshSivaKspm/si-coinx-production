import app from './index';
import { PricingService } from './lib/pricingService';

// Local development and ordinary servers. On Vercel, api/server.js uses the app directly.
const PORT = process.env.PORT || 5000;

// Scheduled price check worker
setInterval(async () => {
  try {
    await PricingService.processScheduledPriceChanges();
  } catch (err) {
    console.error('Error during scheduled price processing:', err);
  }
}, 15000);

app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`  SI Coin API Server running on port ${PORT}`);
  console.log(`  API Root:    http://localhost:${PORT}/api/v1`);
  console.log(`  Swagger UI:  http://localhost:${PORT}/api/docs`);
  console.log(`=======================================================`);
});
