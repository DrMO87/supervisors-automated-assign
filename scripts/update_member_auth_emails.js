const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// 1. Load environment variables from .env.local
const envPath = path.resolve(__dirname, '../.env.local');
const env = {};
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach(line => {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)$/);
    if (match) {
      let val = match[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      env[match[1]] = val;
    }
  });
}

const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL || 'https://chauqwnfzjskbucoppwb.supabase.co';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

console.log('====================================================');
console.log('   ESMS: Staff Members Authentication Email Updater');
console.log('====================================================\n');

if (!serviceRoleKey || serviceRoleKey.startsWith('sb_secret_')) {
  console.log('⚠️  Notice: The current SUPABASE_SERVICE_ROLE_KEY in .env.local is not a JWT key.');
  console.log('   Supabase GoTrue API requires the "service_role" secret JWT (starts with eyJ...).');
  console.log('   You can pass it directly when running this script:');
  console.log('   $env:SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOi..."; node scripts/update_member_auth_emails.js\n');
}

const supabase = createClient(supabaseUrl, serviceRoleKey || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

// Helper: Normalize Arabic string for fuzzy matching
function normalizeArabic(str) {
  if (!str) return '';
  return str
    .replace(/^د\s*[\/\-.]\s*/, '') // remove prefix like "د / " or "د."
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '') // strip tashkeel
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const hasArabic = (text) => /[\u0600-\u06FF]/.test(text || '');

async function run() {
  // 1. Fetch current staff list from database
  console.log('1. Fetching current staff list from database (public.staff)...');
  const { data: staffList, error: staffErr } = await supabase
    .from('staff')
    .select('id, name, email, job_title')
    .order('name');

  if (staffErr || !staffList) {
    console.error('❌ Failed to fetch staff table:', staffErr);
    process.exit(1);
  }
  console.log(`   Found ${staffList.length} staff records in current staff list.\n`);

  // Build lookups
  const staffById = new Map();
  const staffByNormName = new Map();
  const staffByExactName = new Map();

  staffList.forEach(s => {
    staffById.set(s.id, s);
    if (s.name) {
      staffByExactName.set(s.name.trim(), s);
      staffByNormName.set(normalizeArabic(s.name), s);
    }
  });

  // 2. Fetch all Auth users
  console.log('2. Fetching users from Supabase Auth...');
  const { data: userData, error: usersErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  
  if (usersErr || !userData) {
    console.error('❌ Could not list auth users:', usersErr ? usersErr.message : 'Unknown error');
    console.log('\n💡 Please check the service_role JWT key in your .env.local file or run the SQL script in Supabase SQL Editor.');
    process.exit(1);
  }

  const users = userData.users || [];
  console.log(`   Total users in Supabase Auth: ${users.length}\n`);

  let updatedCount = 0;
  let alreadyUpToDateCount = 0;
  let skippedNonArabicCount = 0;
  let unmatchedArabicCount = 0;

  console.log('3. Processing users in Authentication Menu...\n');

  for (const user of users) {
    const displayName = (user.user_metadata?.name || user.user_metadata?.display_name || '').trim();
    const staffIdMeta = user.user_metadata?.staff_id;

    // Filter: Check if user has Arabic display name
    const isArabic = hasArabic(displayName);

    if (!isArabic) {
      // Leave English or empty display name as they are
      skippedNonArabicCount++;
      // console.log(`   [SKIP] ${user.email} (Display: "${displayName || '<empty>'}")`);
      continue;
    }

    // Match to staff list
    let matchedStaff = null;

    if (staffIdMeta && staffById.has(staffIdMeta)) {
      matchedStaff = staffById.get(staffIdMeta);
    } else if (staffByExactName.has(displayName)) {
      matchedStaff = staffByExactName.get(displayName);
    } else {
      const norm = normalizeArabic(displayName);
      if (staffByNormName.has(norm)) {
        matchedStaff = staffByNormName.get(norm);
      }
    }

    if (!matchedStaff) {
      console.log(`   ⚠️  [UNMATCHED ARABIC MEMBER] "${displayName}" (${user.email}) - Not found in current staff list`);
      unmatchedArabicCount++;
      continue;
    }

    const currentAuthEmail = (user.email || '').toLowerCase().trim();
    const targetEmail = (matchedStaff.email || '').toLowerCase().trim();

    if (!targetEmail) {
      console.log(`   ⚠️  [NO EMAIL IN STAFF LIST] "${displayName}" has no email in staff list.`);
      continue;
    }

    if (currentAuthEmail === targetEmail) {
      alreadyUpToDateCount++;
      // console.log(`   ✓ [OK] "${displayName}" already matches: ${targetEmail}`);
      continue;
    }

    // Needs email update!
    console.log(`   🔄 Updating "${displayName}":`);
    console.log(`      From: ${currentAuthEmail}`);
    console.log(`      To:   ${targetEmail}`);

    const { error: updateErr } = await supabase.auth.admin.updateUserById(user.id, {
      email: targetEmail,
      email_confirm: true,
      user_metadata: {
        ...user.user_metadata,
        name: matchedStaff.name,
        staff_id: matchedStaff.id,
        role: 'staff'
      }
    });

    if (updateErr) {
      console.error(`      ❌ Error updating user: ${updateErr.message}`);
    } else {
      console.log(`      ✅ Successfully updated!`);
      updatedCount++;
    }
  }

  console.log('\n====================================================');
  console.log('                  EXECUTION SUMMARY                 ');
  console.log('====================================================');
  console.log(`Total Auth Users Evaluated:       ${users.length}`);
  console.log(`Skipped (English/Empty Name):     ${skippedNonArabicCount} (left as-is)`);
  console.log(`Already Matching Target Email:    ${alreadyUpToDateCount}`);
  console.log(`Successfully Updated Emails:      ${updatedCount}`);
  console.log(`Unmatched Arabic Users:           ${unmatchedArabicCount}`);
  console.log('====================================================\n');
}

run().catch(console.error);
