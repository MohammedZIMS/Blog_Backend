/**
 * Promotes an existing user to the "admin" role.
 * Usage: npm run create-admin -- user@example.com
 */
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { ROLES } from '../src/utils/constants.js';

const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error('Usage: npm run create-admin -- <email>');
  process.exit(1);
}

try {
  await connectDB();
  const user = await User.findOneAndUpdate({ email }, { role: ROLES.ADMIN }, { new: true });
  if (!user) {
    console.error(`❌ No user found with email ${email}. Register first, then run this script.`);
    process.exitCode = 1;
  } else {
    console.log(`✅ ${user.name} <${user.email}> is now an admin.`);
  }
} catch (error) {
  console.error('❌ Failed:', error.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
