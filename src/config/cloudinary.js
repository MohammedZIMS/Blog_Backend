import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';

// Credentials live only on the backend — never exposed to the client.
cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
});

export default cloudinary;
