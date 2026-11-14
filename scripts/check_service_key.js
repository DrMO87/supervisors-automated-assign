// Verifies that SUPABASE_SERVICE_ROLE_KEY is a working server key.
// Run this BEFORE applying supabase/migrations/032_require_login_for_table_access.sql:
//   node scripts/check_service_key.js
// The key itself is never printed.
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const env = {};
const envPath = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)$/);
    if (!match) continue;
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[match[1]] = val;
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

function fail(message) {
  console.error(`FAIL: ${message}`);
  console.error('Do NOT run migration 032 until this passes.');
  process.exit(1);
}

async function main() {
  if (!url) fail('NEXT_PUBLIC_SUPABASE_URL is not set.');
  if (!key) fail('SUPABASE_SERVICE_ROLE_KEY is not set.');
  if (key.startsWith('sb_publishable_') || key === anonKey) {
    fail('SUPABASE_SERVICE_ROLE_KEY holds the publishable/anon key, not a server key.');
  }

  const kind = key.startsWith('sb_secret_') ? 'sb_secret_ key' : key.startsWith('eyJ') ? 'service_role JWT' : 'unknown format';
  console.log(`Key format: ${kind}`);

  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  // Only a real server key may call the auth admin API.
  const { error: adminErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (adminErr) fail(`Auth admin call was rejected: ${adminErr.message}`);
  console.log('OK: auth admin API accepts the key.');

  const { error: dataErr } = await supabase.from('staff').select('id').limit(1);
  if (dataErr) fail(`Table read was rejected: ${dataErr.message}`);
  console.log('OK: table read works.');

  console.log('\nPASS: the server key works. Migration 032 is safe to run.');
}

main().catch((err) => fail(err.message));
