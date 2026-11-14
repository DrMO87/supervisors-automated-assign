// The initial password is supplied at run time so it is never stored in the repo:
//   $env:ACCOUNT_DEFAULT_PASSWORD="..."; node <this script>
const ACCOUNT_DEFAULT_PASSWORD = process.env.ACCOUNT_DEFAULT_PASSWORD;
if (!ACCOUNT_DEFAULT_PASSWORD || ACCOUNT_DEFAULT_PASSWORD.length < 10) {
  console.error('Set ACCOUNT_DEFAULT_PASSWORD (at least 10 characters) before running this script.');
  process.exit(1);
}
require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function createAdmin() {
  const email = 'admin@horus.edu.eg';
  const password = ACCOUNT_DEFAULT_PASSWORD;
  
  console.log(`Creating account for ${email}...`);
  
  const { data, error } = await supabase.auth.admin.createUser({
    email: email,
    password: password,
    email_confirm: true,
    app_metadata: { role: 'admin_reports' },
    user_metadata: {
      role: 'admin_reports',
      name: 'Reports Administrator'
    }
  });

  if (error) {
    console.error('Error creating admin account:', error.message);
  } else {
    console.log('Success! UID:', data.user.id);
  }
}

createAdmin().catch(console.error);
