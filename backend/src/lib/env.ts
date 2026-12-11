/**
 * Loads the project's single .env file, in the repository root.
 * On Vercel there is no file: the variables come from the project settings.
 */
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
